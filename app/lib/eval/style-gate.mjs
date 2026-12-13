import { execFileSync } from "node:child_process";

/**
 * Runs Vale (--output=JSON) and stylometric_distance.py against an episode file.
 * Keeps surface prose linting in Vale and structural/word-count checks in JS.
 */
export function runAudioStyleGate(episodePath, run = execFileSync) {
  const report = {
    vale: { errors: [], warnings: [], suggestions: [] },
    stylometry: null,
    wordCount: 0,
    gateStatus: "PASS",
  };

  // 1. Run Vale in JSON mode
  try {
    const rawVale = run("vale", ["--output=JSON", episodePath], {
      encoding: "utf-8",
    });
    parseValeJson(rawVale, report);
  } catch (err) {
    // Vale exits non-zero when errors/warnings are found; stdout still holds valid JSON
    if (err.stdout) {
      try {
        parseValeJson(err.stdout, report);
      } catch (parseErr) {
        report.vale.errors.push({ rule: "ValeRuntime", message: parseErr.message });
      }
    } else {
      report.vale.errors.push({ rule: "ValeRuntime", message: err.message });
    }
  }

  // 2. Run Stylometric Distance (default JSON output)
  try {
    const rawStylo = run(
      "python3",
      ["scripts/stylometric_distance.py", episodePath],
      { encoding: "utf-8" }
    );
    report.stylometry = JSON.parse(rawStylo);
    report.wordCount = report.stylometry.word_count ?? 0;
  } catch (err) {
    report.stylometry = { status: "ERROR", reason: err.message };
  }

  // 3. Determine Combined Gate Status (Vale errors block; warnings + stylometry advise)
  if (report.vale.errors.length > 0) {
    report.gateStatus = "BLOCK";
  } else if (
    report.vale.warnings.length > 0 ||
    report.stylometry?.status === "WARNING" ||
    report.stylometry?.status === "STRONG WARNING"
  ) {
    report.gateStatus = "REVIEW";
  }

  return report;
}

export function parseValeJson(rawOutput, report) {
  if (!rawOutput.trim()) return;
  const parsed = JSON.parse(rawOutput);
  for (const issues of Object.values(parsed)) {
    for (const issue of issues) {
      const entry = {
        rule: issue.Check,
        line: issue.Line,
        message: issue.Message,
        match: issue.Match,
      };
      if (issue.Severity === "error") report.vale.errors.push(entry);
      else if (issue.Severity === "warning") report.vale.warnings.push(entry);
      else report.vale.suggestions.push(entry);
    }
  }
}