import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXIT_OK, run } from "../packages/cli/src/main.js";
import { MEM_RULES, scan } from "../packages/core/src/index.js";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

describe("dogfooding (gate 5)", () => {
  it("scans its own repository and its CLAUDE.md passes, even under --fail-on warn", async () => {
    let stdout = "";
    let stderr = "";
    const code = await run(["scan", repoRoot, "--format", "json", "--fail-on", "warn"], {
      cwd: repoRoot,
      stdout: (text) => {
        stdout += text;
      },
      stderr: (text) => {
        stderr += text;
      },
    });

    const report = JSON.parse(stdout) as { files: string[]; findings: unknown[] };
    expect(stderr).toBe("");
    expect(report.files).toEqual(["CLAUDE.md"]);
    expect(report.findings).toEqual([]);
    expect(code).toBe(EXIT_OK);
  });

  it("the MEM rules, not yet active, would only miss a verification section (phase 5)", () => {
    const content = readFileSync(new URL("../CLAUDE.md", import.meta.url), "utf8");
    const findings = scan({ files: [{ path: "CLAUDE.md", content }], existingPaths: [] }, MEM_RULES);
    expect(findings.map((finding) => [finding.ruleId, finding.message])).toEqual([
      ["MEM003", "No section about verification: expected a heading such as 'Testing' or 'Vérification'."],
    ]);
  });
});
