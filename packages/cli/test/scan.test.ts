import { Buffer } from "node:buffer";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_OK, EXIT_THRESHOLD, EXIT_USAGE } from "../src/main.js";
import { createRepo, lines, linesWithStructure, runCli, sizedFile, withStructure } from "./helpers.js";

/** Seuil de MEM001, issu de la doc : 4 Mio. */
const MAX_BYTES = 4 * 1024 * 1024;

/** Délai des cas qui analysent un fichier de 4 Mio. */
const LARGE_FILE_TIMEOUT = 60_000;

/** Sortie exacte d'un scan sans diagnostic sur un seul fichier. */
const NO_PROBLEM = "0 problems (0 errors, 0 warnings) in 1 file\n";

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
  readonly findings: {
    readonly file: string;
    readonly line: number;
    readonly column: number;
    readonly ruleId: string;
    readonly message: string;
  }[];
}

const parse = (stdout: string) => JSON.parse(stdout) as JsonReport;

/** Diagnostics du rapport JSON réduits à leur règle et leur position. */
const positions = (stdout: string) => parse(stdout).findings.map(({ ruleId, line, column }) => [ruleId, line, column]);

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
    const root = createRepo({ "CLAUDE.md": sizedFile(MAX_BYTES + 1) });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_OK);
    expect(text.stdout).toMatchSnapshot("text");

    const strict = await runCli(root, "scan", "--fail-on", "warn");
    expect(strict.code).toBe(EXIT_THRESHOLD);

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.stdout).toMatchSnapshot("json");
  }, LARGE_FILE_TIMEOUT);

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

describe("MEM rules: healthy fixtures (phase 5)", () => {
  it(
    "MEM001: exactly 4 MiB is accepted",
    async () => {
      const root = createRepo({ "CLAUDE.md": sizedFile(MAX_BYTES) });
      const result = await runCli(root, "scan", "--fail-on", "warn");
      expect(result.code).toBe(EXIT_OK);
      expect(result.stdout).toBe(NO_PROBLEM);
    },
    LARGE_FILE_TIMEOUT,
  );

  it("MEM002: nested sections that all hold content", async () => {
    const content = [
      "---",
      "title: x",
      "---",
      "# Project",
      "",
      "Intro.",
      "",
      "## Commands",
      "",
      "### Build",
      "",
      "- pnpm build",
      "",
      "## Architecture",
      "",
      "```text",
      "core and cli",
      "```",
      "",
      "## Testing",
      "",
      "<details>",
      "pnpm verify",
      "</details>",
      "",
      "> ## Not a section",
      "",
      "- ## Not a section either",
      "",
    ].join("\n");
    const root = createRepo({ "CLAUDE.md": content });
    const result = await runCli(root, "scan", "--fail-on", "warn");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stdout).toBe(NO_PROBLEM);
  });

  it("MEM003: the three sections in French, with accents", async () => {
    const root = createRepo({
      "CLAUDE.md": "# Projet\n\n## Commandes\n\n- pnpm build\n\n## Conception\n\n- cœur et CLI\n\n## Vérification\n\n- pnpm verify\n",
    });
    const result = await runCli(root, "scan", "--fail-on", "warn");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stdout).toBe(NO_PROBLEM);
  });
});

describe("MEM rules: CRLF (phase 5)", () => {
  it(
    "MEM001: each CRLF line ending counts as two bytes on disk",
    async () => {
      const content = sizedFile(MAX_BYTES + 1, "\r\n");
      // En LF, le même contenu passerait sous la limite.
      expect(content.replaceAll("\r\n", "\n").length).toBeLessThan(MAX_BYTES);
      const root = createRepo({ "CLAUDE.md": content });
      const result = await runCli(root, "scan", "--format", "json");
      expect(positions(result.stdout)).toEqual([["MEM001", 1, 1]]);
      expect(parse(result.stdout).findings[0]?.message).toContain("4194305 bytes");
    },
    LARGE_FILE_TIMEOUT,
  );

  it("MEM002: reports an empty section at its line", async () => {
    const root = createRepo({
      "CLAUDE.md": withStructure("# Project\r\n\r\nIntro.\r\n\r\n## Empty\r\n\r\n## Notes\r\n\r\ntext\r\n"),
    });
    const result = await runCli(root, "scan", "--format", "json");
    expect(positions(result.stdout)).toEqual([["MEM002", 5, 1]]);
  });

  it("MEM003: recognizes the headings, and reports a missing one at 1:1", async () => {
    const healthy = createRepo({ "CLAUDE.md": withStructure("# Project\r\n\r\ntext\r\n") });
    expect(positions((await runCli(healthy, "scan", "--format", "json")).stdout)).toEqual([]);

    const faulty = createRepo({
      "CLAUDE.md": "# Project\r\n\r\n## Commands\r\n\r\n- a\r\n\r\n## Architecture\r\n\r\n- b\r\n",
    });
    const result = await runCli(faulty, "scan", "--format", "json");
    expect(positions(result.stdout)).toEqual([["MEM003", 1, 1]]);
    expect(parse(result.stdout).findings[0]?.message).toContain("verification");
  });
});

describe("MEM rules: edge cases (phase 5)", () => {
  it("secret in a heading: MEM002 quotes '(redacted)' and the report never contains the value", async () => {
    const secret = ["gh", "p_", "Ef3g".repeat(10)].join("");
    const root = createRepo({ "CLAUDE.md": withStructure(`# Project\n\nIntro.\n\n## Token ${secret}\n`) });

    const text = await runCli(root, "scan");
    expect(text.code).toBe(EXIT_THRESHOLD);
    expect(text.stdout).not.toContain(secret);
    expect(text.stdout).toContain("Section '(redacted)' is empty");
    expect(text.stdout).toMatchSnapshot("text");

    const json = await runCli(root, "scan", "--format", "json");
    expect(json.stdout).not.toContain(secret);
    expect(positions(json.stdout)).toEqual([
      ["MEM002", 5, 1],
      ["SEC001", 5, 10],
    ]);
    expect(json.stdout).toMatchSnapshot("json");
  });

  it("frontmatter followed by an empty heading: only the real heading is reported", async () => {
    const root = createRepo({ "CLAUDE.md": withStructure("---\ntitle: x\n---\n## Empty\n") });
    const result = await runCli(root, "scan", "--format", "json");
    expect(positions(result.stdout)).toEqual([["MEM002", 4, 1]]);
  });

  it("headings in a quote or a code block do not count for MEM003", async () => {
    const root = createRepo({
      "CLAUDE.md": "# Project\n\n## Architecture\n\n- core\n\n> ## Tests\n\n```\n## Commands\n```\n",
    });
    const result = await runCli(root, "scan", "--format", "json");
    expect(parse(result.stdout).findings.map(({ ruleId, message }) => [ruleId, /about (\w+)/.exec(message)?.[1]])).toEqual([
      ["MEM003", "commands"],
      ["MEM003", "verification"],
    ]);
  });

  it("bidirectional control in an import path: shown as \\u202E, never raw", async () => {
    // Caractère assemblé à l'exécution : aucun contrôle bidirectionnel brut dans le dépôt.
    const override = String.fromCharCode(0x202e);
    const root = createRepo({ "CLAUDE.md": withStructure(`See @docs/${override}evil.md\n`) });
    const result = await runCli(root, "scan");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(result.stdout).not.toContain(override);
    expect(result.stdout).toContain("Import '@docs/\\u202Eevil.md' targets 'docs/\\u202Eevil.md'");
  });
});

describe("MEM rules: known limits (phase 5)", () => {
  it("MEM003 judges each file alone: sections split between the two files are reported on each", async () => {
    // Limite assumée (design doc, 3.6) : lever cette limite demande de changer l'interface `Rule`.
    const root = createRepo({
      "CLAUDE.md": "# Project\n\n## Commands\n\n- a\n\n## Architecture\n\n- b\n",
      ".claude/CLAUDE.md": "# Shared\n\n## Testing\n\n- pnpm verify\n",
    });
    const result = await runCli(root, "scan", "--format", "json");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(parse(result.stdout).findings.map(({ file, ruleId, message }) => [file, ruleId, /about (\w+)/.exec(message)?.[1]])).toEqual([
      [".claude/CLAUDE.md", "MEM003", "commands"],
      [".claude/CLAUDE.md", "MEM003", "architecture"],
      ["CLAUDE.md", "MEM003", "verification"],
    ]);
  });

  it("MEM003 does not follow imports: a CLAUDE.md that only imports its sections is reported", async () => {
    // Limite assumée (design doc, 3.6) : le core ne lit pas les fichiers importés.
    const root = createRepo({ "CLAUDE.md": "@docs/agent.md\n", "docs/agent.md": withStructure("# Agent\n") });
    const result = await runCli(root, "scan", "--format", "json");
    expect(result.code).toBe(EXIT_THRESHOLD);
    expect(positions(result.stdout)).toEqual([
      ["MEM003", 1, 1],
      ["MEM003", 1, 1],
      ["MEM003", 1, 1],
    ]);
  });

  it(
    "MEM001 measures the content without its BOM: a BOM alone does not cross the limit",
    async () => {
      // Limite assumée (design doc, 3.6) : le CLI retire le BOM avant l'analyse.
      const content = `\uFEFF${sizedFile(MAX_BYTES)}`;
      expect(Buffer.byteLength(content, "utf8")).toBe(MAX_BYTES + 3);
      const root = createRepo({ "CLAUDE.md": content });
      const result = await runCli(root, "scan", "--format", "json", "--fail-on", "warn");
      expect(result.code).toBe(EXIT_OK);
      expect(positions(result.stdout)).toEqual([]);
    },
    LARGE_FILE_TIMEOUT,
  );
});
