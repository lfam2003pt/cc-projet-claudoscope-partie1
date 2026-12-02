import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_OK, EXIT_THRESHOLD, EXIT_USAGE } from "../src/main.js";
import { createRepo, lines, linesWithStructure, runCli, withStructure } from "./helpers.js";

/*
 * Les fixtures qui ne testent pas MEM003 reçoivent `withStructure` : les trois sections qu'elle
 * attend, ajoutées en fin de fichier. Les diagnostics des autres règles gardent leur position,
 * et leurs snapshots ne changent pas.
 */

describe("claudoscope scan (gate 2)", () => {
  it("healthy repository: exit 0", async () => {
    const root = createRepo({ "CLAUDE.md": withStructure("# Project\n\nSee @README.md\n"), "README.md": "# Readme\n" });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stderr).toBe("");
    expect(result.stdout).toMatchSnapshot();
  });

  it("201-line CLAUDE.md: CMD001, exit 0 by default and 1 under --fail-on warn", async () => {
    const root = createRepo({ "CLAUDE.md": linesWithStructure(201) });

    const byDefault = await runCli(root, "scan");
    expect(byDefault.code).toBe(EXIT_OK);
    expect(byDefault.stdout).toMatchSnapshot("text");

    const strict = await runCli(root, "scan", "--fail-on", "warn");
    expect(strict.code).toBe(EXIT_THRESHOLD);

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.stdout).toMatchSnapshot("json");
  });

  it("broken import: CMD002 and exit 1", async () => {
    const root = createRepo({ "CLAUDE.md": withStructure("# Project\n\n- git workflow @docs/git-instructions.md\n") });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_THRESHOLD);
    expect(text.stdout).toMatchSnapshot("text");

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.code).toBe(EXIT_THRESHOLD);
    expect(json.stdout).toMatchSnapshot("json");
  });

  it("broken import inside code: no finding", async () => {
    const root = createRepo({
      "CLAUDE.md": withStructure("Literal `@docs/missing.md`.\n\n```md\n@docs/missing.md\n```\n"),
    });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stdout).toBe("0 problems (0 errors, 0 warnings) in 1 file\n");
  });

  it("./CLAUDE.md and ./.claude/CLAUDE.md: both are scanned", async () => {
    const root = createRepo({
      "CLAUDE.md": linesWithStructure(201),
      ".claude/CLAUDE.md": withStructure("# Shared\n\n@../missing.md\n"),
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
      "CLAUDE.md": withStructure("# Layout\n\n```\nsrc/\n├── core/\n├── cli/\n└── index.ts\n```\n"),
    });
    const result = await runCli(root, "scan", "--fail-on", "warn");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(result.stdout).toMatchSnapshot();
  });

  it("clear-text secret: SEC001, and the report never contains the value (gate 4)", async () => {
    const secret = ["gh", "p_", "Ef3g".repeat(10)].join("");
    const root = createRepo({ "CLAUDE.md": withStructure(`# Setup\n\nexport GITHUB_TOKEN=${secret}\n`) });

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

interface JsonReport {
  readonly files: string[];
  readonly findings: { readonly file: string; readonly line: number; readonly column: number; readonly ruleId: string }[];
}

const parse = (stdout: string) => JSON.parse(stdout) as JsonReport;

describe("reading (phase 1)", () => {
  it("accepts a file argument", async () => {
    const root = createRepo({ "CLAUDE.md": withStructure("# Project\n") });
    const result = await runCli(root, "scan", "CLAUDE.md", "--format", "json");
    expect(result.code).toBe(EXIT_OK);
    expect(parse(result.stdout).files).toEqual(["CLAUDE.md"]);
  });

  it("lints a file whatever its name, resolving its imports from its own directory", async () => {
    const root = createRepo({
      "docs/agent.md": withStructure("@guide.md\n@missing.md\n"),
      "docs/guide.md": "# Guide\n",
    });
    const result = await runCli(root, "scan", "docs/agent.md");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(result.stdout).toBe(
      "docs/agent.md:2:1  error  CMD002  Import '@missing.md' targets 'docs/missing.md', which does not exist.\n\n1 problem (1 error, 0 warnings) in 1 file\n",
    );
  });

  it("scans several directories, with paths relative to the working directory", async () => {
    const root = createRepo({
      "a/CLAUDE.md": withStructure("@x.md\n"),
      "b/CLAUDE.md": withStructure("# B\n"),
      "b/.claude/CLAUDE.md": withStructure("@../x.md\n"),
      "b/x.md": "",
    });
    const result = await runCli(root, "scan", "a", "b", "--format", "json");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(parse(result.stdout).files).toEqual(["a/CLAUDE.md", "b/.claude/CLAUDE.md", "b/CLAUDE.md"]);
    expect(result.stdout).toMatchSnapshot();
  });

  it("scans a file reached twice only once", async () => {
    const root = createRepo({ "CLAUDE.md": withStructure("@missing.md\n") });
    const result = await runCli(root, "scan", ".", "CLAUDE.md", "./CLAUDE.md", "--format", "json");
    const report = parse(result.stdout);
    expect(report.files).toEqual(["CLAUDE.md"]);
    expect(report.findings).toHaveLength(1);
  });

  it("validates every path before reading: no partial report", async () => {
    const root = createRepo({ "CLAUDE.md": "@missing.md\n" });
    const result = await runCli(root, "scan", "CLAUDE.md", "missing.md");
    expect(result.code).toBe(EXIT_USAGE);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("path not found: missing.md");
  });

  it("reports each directory without CLAUDE.md on stderr", async () => {
    const root = createRepo({ "a/CLAUDE.md": withStructure("# A\n"), "b/README.md": "# B\n" });
    const result = await runCli(root, "scan", "a", "b");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stderr).toBe("claudoscope: no CLAUDE.md found in b\n");
    expect(result.stdout).toBe("0 problems (0 errors, 0 warnings) in 1 file\n");
  });

  it("shows paths outside the working directory with '..'", async () => {
    const root = createRepo({
      "CLAUDE.md": withStructure("@README.md\n@missing.md\n"),
      "README.md": "# Readme\n",
      "sub/notes.txt": "",
    });
    const result = await runCli(join(root, "sub"), "scan", "../CLAUDE.md");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(result.stdout).toContain("../CLAUDE.md:2:1  error  CMD002  Import '@missing.md' targets '../missing.md'");
    expect(result.stdout).toContain("1 problem");
  });

  // Sous Linux, `DOCS` n'existe pas : le cas n'a de sens que sur un système insensible à la casse.
  it.runIf(process.platform === "win32")(
    "does not check the case of the path typed as an argument, only the import",
    async () => {
      const root = createRepo({ "docs/CLAUDE.md": withStructure("@guide.md\n@Guide.md\n"), "docs/guide.md": "# Guide\n" });
      const result = await runCli(root, "scan", "DOCS/CLAUDE.md", "--format", "json");
      expect(parse(result.stdout).findings).toMatchObject([{ ruleId: "CMD002", line: 2 }]);
    },
  );

  it("reads CRLF files through the CLI", async () => {
    const content = `${Array.from({ length: 201 }, (_, index) => `line ${index + 1}`).join("\r\n")}\r\nsee @missing.md\r\n`;
    const root = createRepo({ "CLAUDE.md": withStructure(content) });
    const result = await runCli(root, "scan", "--format", "json");
    const found = parse(result.stdout).findings.map(({ ruleId, line, column }) => [ruleId, line, column]);
    expect(found).toEqual([
      ["CMD001", 201, 1],
      ["CMD002", 202, 5],
    ]);
  });

  it("strips the UTF-8 BOM before analysis", async () => {
    // Sans retrait du BOM, l'import serait signalé en colonne 2.
    const root = createRepo({ "CLAUDE.md": withStructure("﻿@missing.md\n") });
    const result = await runCli(root, "scan", "--format", "json");
    expect(parse(result.stdout).findings).toMatchObject([{ ruleId: "CMD002", line: 1, column: 1 }]);
  });

  it("reads .claude/CLAUDE.md alone", async () => {
    const root = createRepo({ ".claude/CLAUDE.md": "# Shared\n" });
    const result = await runCli(root, "scan", "--format", "json");
    expect(result.stderr).toBe("");
    expect(parse(result.stdout).files).toEqual([".claude/CLAUDE.md"]);
  });

  it("ignores a directory named CLAUDE.md", async () => {
    const root = createRepo({ "CLAUDE.md/notes.md": "# Notes\n" });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stderr).toBe("claudoscope: no CLAUDE.md found in .\n");
    expect(result.stdout).toBe("0 problems (0 errors, 0 warnings) in 0 files\n");
  });
});

describe("MEM rules (phase 4)", () => {
  it("file over 4 MiB: MEM001, exit 0 by default and 1 under --fail-on warn", async () => {
    // Un seul paragraphe d'une ligne : la taille dépasse 4 Mio sans déclencher CMD001.
    const fixture = (size: number) => withStructure(`# Project\n\n${"x".repeat(size)}\n`);
    const content = fixture(4 * 1024 * 1024 + 1 - fixture(0).length);
    const root = createRepo({ "CLAUDE.md": content });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_OK);
    expect(text.stdout).toMatchSnapshot("text");

    const strict = await runCli(root, "scan", "--fail-on", "warn");
    expect(strict.code).toBe(EXIT_THRESHOLD);

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.stdout).toMatchSnapshot("json");
  }, 60_000);

  it("empty sections: MEM002, one line per finding, without raw control characters", async () => {
    // Caractère d'échappement assemblé à l'exécution : aucun caractère de contrôle brut dans le dépôt.
    const escape = String.fromCharCode(27);
    const root = createRepo({
      "CLAUDE.md": withStructure(`# Project\n\n## Setup\n\nFirst line\nsecond line\n---\n\n## Bad ${escape}[31mred\n`),
    });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_OK);
    expect(text.stdout).not.toContain(escape);
    expect(text.stdout).toMatchSnapshot("text");

    const strict = await runCli(root, "scan", "--fail-on", "warn");
    expect(strict.code).toBe(EXIT_THRESHOLD);

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.stdout).toMatchSnapshot("json");
  });

  it("missing verification section: MEM003 and exit 1 by default", async () => {
    const root = createRepo({ "CLAUDE.md": "# Project\n\n## Commands\n\n- pnpm build\n\n## Architecture\n\n- core and cli\n" });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_THRESHOLD);
    expect(text.stdout).toContain("'Vérification'");
    expect(text.stdout).toMatchSnapshot("text");

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.code).toBe(EXIT_THRESHOLD);
    expect(json.stdout).toMatchSnapshot("json");
  });
});
