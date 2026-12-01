import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXIT_OK, run } from "../packages/cli/src/main.js";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

describe("dogfooding (gate 5)", () => {
  it("scans its own repository, which has no CLAUDE.md, and passes even under --fail-on warn", async () => {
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
    expect(stderr).toContain("no CLAUDE.md found");
    expect(report.files).toEqual([]);
    expect(report.findings).toEqual([]);
    expect(code).toBe(EXIT_OK);
  });
});
