import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_OK, EXIT_THRESHOLD, EXIT_USAGE } from "../src/main.js";
import { createRepo, lines, runCli } from "./helpers.js";

describe("claudoscope scan (gate 2)", () => {
  it("healthy repository: exit 0", async () => {
    const root = createRepo({ "CLAUDE.md": "# Project\n\nSee @README.md\n", "README.md": "# Readme\n" });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stderr).toBe("");
    expect(result.stdout).toMatchSnapshot();
  });

  it("201-line CLAUDE.md: CMD001, exit 0 by default and 1 under --fail-on warn", async () => {
    const root = createRepo({ "CLAUDE.md": lines(201) });

    const byDefault = await runCli(root, "scan");
    expect(byDefault.code).toBe(EXIT_OK);
    expect(byDefault.stdout).toMatchSnapshot("text");

    const strict = await runCli(root, "scan", "--fail-on", "warn");
    expect(strict.code).toBe(EXIT_THRESHOLD);

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.stdout).toMatchSnapshot("json");
  });

  it("broken import: CMD002 and exit 1", async () => {
    const root = createRepo({ "CLAUDE.md": "# Project\n\n- git workflow @docs/git-instructions.md\n" });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_THRESHOLD);
    expect(text.stdout).toMatchSnapshot("text");

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.code).toBe(EXIT_THRESHOLD);
    expect(json.stdout).toMatchSnapshot("json");
  });

  it("broken import inside code: no finding", async () => {
    const root = createRepo({
      "CLAUDE.md": "Literal `@docs/missing.md`.\n\n```md\n@docs/missing.md\n```\n",
    });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stdout).toBe("0 problems (0 errors, 0 warnings) in 1 file\n");
  });

  it("./CLAUDE.md and ./.claude/CLAUDE.md: both are scanned", async () => {
    const root = createRepo({
      "CLAUDE.md": lines(201),
      ".claude/CLAUDE.md": "# Shared\n\n@../missing.md\n",
    });
    const result = await runCli(root, "scan", "--format", "json");
    expect(result.code).toBe(EXIT_THRESHOLD);
    const report = JSON.parse(result.stdout) as { files: string[] };
    expect(report.files).toEqual([".claude/CLAUDE.md", "CLAUDE.md"]);
    expect(result.stdout).toMatchSnapshot();
  });

  it("checks the exact case of import targets on every platform", async () => {
    const root = createRepo({ "CLAUDE.md": "@readme.md\n", "README.md": "# Readme\n" });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(result.stdout).toContain("CMD002");
  });

  it("accepts a path argument", async () => {
    const root = createRepo({ "CLAUDE.md": "@missing.md\n" });
    const result = await runCli(tmpdir(), "scan", root);
    expect(result.code).toBe(EXIT_THRESHOLD);
  });

  it("no CLAUDE.md: exit 0 with a message on stderr", async () => {
    const root = createRepo({ "README.md": "# Readme\n" });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stderr).toBe("claudoscope: no CLAUDE.md found in .\n");
    expect(result.stdout).toBe("0 problems (0 errors, 0 warnings) in 0 files\n");
  });

  it("missing path: exit 2", async () => {
    const result = await runCli(tmpdir(), "scan", join("does", "not", "exist"));
    expect(result.code).toBe(EXIT_USAGE);
    expect(result.stderr).toContain("path not found");
  });

  it("copied file tree: CMD003 (gate 4)", async () => {
    const root = createRepo({
      "CLAUDE.md": "# Layout\n\n```\nsrc/\n├── core/\n├── cli/\n└── index.ts\n```\n",
    });
    const result = await runCli(root, "scan", "--fail-on", "warn");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(result.stdout).toMatchSnapshot();
  });

  it("clear-text secret: SEC001, and the report never contains the value (gate 4)", async () => {
    const secret = ["gh", "p_", "Ef3g".repeat(10)].join("");
    const root = createRepo({ "CLAUDE.md": `# Setup\n\nexport GITHUB_TOKEN=${secret}\n` });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_THRESHOLD);
    expect(text.stdout).not.toContain(secret);
    expect(text.stdout).toMatchSnapshot("text");

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.stdout).not.toContain(secret);
    expect(json.stdout).toMatchSnapshot("json");
  });

  it("is deterministic: two runs give byte-identical output", async () => {
    const root = createRepo({
      "CLAUDE.md": `${lines(205)}@a.md @b.md\n`,
      ".claude/CLAUDE.md": "@../c.md\n",
    });
    const first = await runCli(root, "scan", "--format", "json");
    const second = await runCli(root, "scan", "--format", "json");
    expect(second.stdout).toBe(first.stdout);
  });
});
