// Runs the Vale prose rules (styles/StorylineAudio, scoped in .vale.ini to episodes/ and drafts/) over manuscripts.
// With no arguments it lints episodes/ and drafts/ at the repo root, whichever exist. With arguments it lints
// those paths (files or folders). Run with `npm run lint:prose` or `npm run lint:prose -- path/to/file.md`.
// An editorial lint, not a gate: if Vale is not installed this prints how to get it and exits 0, and if neither
// manuscript folder exists it prints a one-line note and exits 0. Otherwise it exits with Vale's own exit code
// (non-zero when Vale reports an error-level alert).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const probe = spawnSync("vale", ["--version"], { encoding: "utf8" });
if (probe.error || probe.status !== 0) {
  console.log("Vale is not installed (or not on PATH), so the prose rules were not run. Install it from https://vale.sh/docs/install, then run this again.");
  process.exit(0);
}

const args = process.argv.slice(2);
let targets;
if (args.length > 0) {
  targets = args;
} else {
  targets = ["episodes", "drafts"].filter((dir) => fs.existsSync(path.join(root, dir)));
  if (targets.length === 0) {
    console.log("No manuscript folders (episodes/ or drafts/) were found, so there was nothing to lint.");
    process.exit(0);
  }
}

const run = spawnSync("vale", targets, { cwd: root, stdio: "inherit" });
process.exit(run.status ?? 1);
