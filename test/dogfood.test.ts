import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXIT_OK, run } from "../packages/cli/src/main.js";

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
});
