// An advisory lock file shared by every connector process that saves the same series (docs/decisions/0008,
// docs/operations/recovery.md). Several assistant windows can each run a connector on one series.json: each change
// reads the file, works out the new series and writes it back, and without a lock two of them doing that at once lose
// one change (both read version 7, both write version 8). With it, one waits for the other.
//
// The rule:
// - The lock is a file, series.lock beside series.json, created with O_EXCL (flag "wx"): only one process can create
//   it. It holds the owner's pid, the time and a random token.
// - Held around the whole read, change and write, and released in a finally (the file removed, only if it still holds
//   this process's token).
// - A lock file older than STALE_MS (10 s, by its modification time) is stale: its process died while holding it, or
//   hung. It is moved aside under a unique name, checked to be the stale one (a fresh lock taken meanwhile by another
//   process is put back), and removed; then the lock is taken as usual.
// - A process that waits more than WAIT_MS (5 s) gives up with LockBusy, and nothing is saved.
// - Taking it again in the same process while it is held (a save inside a change) does not wait: it is counted.
// - A folder where no file can be created (read-only, or creation denied: the lock file and a probe file under another
//   name are both refused) can't hold a lock file; the work then runs without one, and logs it once. Nothing can be
//   saved there either (each save creates a new file first), so no change can be lost to another process. A permission
//   error on the lock file alone (the probe is created) counts as held, and the wait goes on.
//
// - A lock moved aside (series.lock.<pid>-<hex>.stale) or a probe file (series.lock.<pid>-<hex>.probe) is removed by
//   the process that made it. One left behind (the process stopped between the two steps) and older than STALE_MS is
//   removed when a connector starts (sweepLeftovers), and logged.
//
// The waiting is synchronous (Atomics.wait in short steps): the connector's actions are synchronous, and a wait is rare
// and bounded by WAIT_MS.
//
// retryBusy is for the steps of a save that Windows can refuse for a moment while another program has the file open
// without letting it be replaced (an antivirus scan, a backup or sync tool, an editor; reviewer's two-connector run: 1
// of 107 saves): renaming the new file over series.json, and copying it to series.bak.

import { closeSync, linkSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";

export const STALE_MS = 10_000;
export const WAIT_MS = 5_000;
const STEP_MS = 25;

export class LockBusy extends Error {}

const NO_FILES = new Set(["EACCES", "EPERM", "EROFS"]);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// The errors another program holding a file open gives on Windows. RETRY_TRIES tries, the pauses between them doubling
// from 20 ms to at most 200 ms (about 1.5 s in all).
export const BUSY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
export const RETRY_TRIES = 10;
const retryPause = (i) => Math.min(200, 20 * 2 ** i);
// fn() until it does not throw one of BUSY_CODES, at most tries times; the last error is thrown. onRetry(e, i) is told
// of each retried failure. Any other error is thrown at once.
export function retryBusy(fn, { tries = RETRY_TRIES, onRetry = () => {} } = {}) {
  for (let i = 0; ; i++) {
    try { return fn(); } catch (e) {
      if (!(e && BUSY_CODES.has(e.code)) || i >= tries - 1) throw e;
      onRetry(e, i);
      pause(retryPause(i));
    }
  }
}

// A moved-aside lock or a probe file left by a process that stopped between making it and removing it, older than
// staleMs: removed. Returns the names removed (and logs them, once, in one line).
export function sweepLeftovers(path, { staleMs = STALE_MS, log = () => {}, now = Date.now } = {}) {
  const dir = dirname(path);
  const base = `${basename(path)}.`;
  const left = /^\d+-[0-9a-f]+\.(stale|probe)$/;
  let names;
  try { names = readdirSync(dir); } catch { return []; }
  const removed = [];
  for (const n of names) {
    if (!n.startsWith(base) || !left.test(n.slice(base.length))) continue;
    try {
      if (now() - statSync(join(dir, n)).mtimeMs <= staleMs) continue;
      rmSync(join(dir, n), { force: true });
      removed.push(n);
    } catch { /* gone already, or can't be removed: left for the next start */ }
  }
  if (removed.length) log(`removed ${removed.length} file${removed.length === 1 ? "" : "s"} older than ${Math.round(staleMs / 1000)} s left beside the lock by a connector that stopped mid-step: ${removed.join(", ")}`);
  return removed;
}

// path: the lock file. opts: staleMs, waitMs, log (one line), now (for tests).
export function createLock(path, { staleMs = STALE_MS, waitMs = WAIT_MS, log = () => {}, now = Date.now } = {}) {
  let depth = 0;
  let token = null;
  let unlocked = false; // the last take ran without a lock file (the folder takes none)
  let lastNoFiles = null;

  // A permission error on the lock file alone does not mean the folder takes no files: on some volumes (a network
  // share, FAT, a virus scanner holding the file) a lock file being removed refuses a new one for a moment. A probe file
  // under another name tells the two apart: if it can't be created either, no save can land in this folder.
  function folderTakesNoFiles() {
    const probe = `${path}.${process.pid}-${randomBytes(4).toString("hex")}.probe`;
    try { closeSync(openSync(probe, "wx")); } catch (e) { return !!(e && NO_FILES.has(e.code)); } finally { rmSync(probe, { force: true }); }
    return false;
  }

  function take() {
    const mine = `${process.pid} ${new Date(now()).toISOString()} ${randomBytes(6).toString("hex")}`;
    let fd;
    try { fd = openSync(path, "wx"); } catch (e) {
      if (e && e.code === "EEXIST") return "held";
      if (e && NO_FILES.has(e.code)) return folderTakesNoFiles() ? "nofiles" : "denied";
      throw e;
    }
    try { writeSync(fd, mine); } finally { closeSync(fd); }
    token = mine;
    return "taken";
  }

  // A stale lock file moved aside and removed. true when the lock file is gone (so try again at once).
  function reclaim() {
    let st;
    try { st = statSync(path); } catch (e) { return !!(e && e.code === "ENOENT"); }
    if (now() - st.mtimeMs <= staleMs) return false;
    const aside = `${path}.${process.pid}-${randomBytes(4).toString("hex")}.stale`;
    try { renameSync(path, aside); } catch { return false; } // another process moved it first
    let was = "";
    try {
      const st2 = statSync(aside);
      was = readFileSync(aside, "utf8");
      if (now() - st2.mtimeMs <= staleMs) {
        // Not the stale one: another process reclaimed it and took a fresh lock between the two looks. Put it back.
        try { linkSync(aside, path); } catch { /* a third process holds a new one; the moved one is lost to its owner, who removes nothing (token check) */ }
        return false;
      }
    } catch { /* unreadable aside: still remove it below */ } finally { rmSync(aside, { force: true }); }
    log(`a lock file older than ${Math.round(staleMs / 1000)} s was left by a connector that stopped while saving (${was.trim() || "no owner recorded"}); it was removed`);
    return true;
  }

  function release() {
    const mine = token;
    token = null;
    if (!mine) return;
    try { if (readFileSync(path, "utf8") === mine) rmSync(path, { force: true }); } catch { /* gone already */ }
  }

  // Run fn with the lock held. Throws LockBusy after waitMs; anything fn throws passes through, and the lock is released.
  function withLock(fn) {
    if (depth > 0) { depth++; try { return fn(); } finally { depth--; } }
    const until = now() + waitMs;
    for (;;) {
      const r = take();
      if (r === "taken") { unlocked = false; break; }
      if (r === "nofiles") {
        if (lastNoFiles !== path) { lastNoFiles = path; log(`no lock file can be created beside the series (${path}); saving runs without one, and nothing can be saved in that folder until it is writable`); }
        unlocked = true;
        break;
      }
      if (now() >= until) throw new LockBusy("Another assistant is saving; try again.");
      if (r === "held" && reclaim()) continue; // a stale lock was removed: take it at once
      pause(STEP_MS);
    }
    depth = 1;
    try { return fn(); } finally { depth = 0; if (!unlocked) release(); }
  }

  return { withLock, held: () => depth > 0 };
}
