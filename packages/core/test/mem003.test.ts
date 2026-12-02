import { describe, expect, it } from "vitest";
import { scan } from "../src/index.js";
import { mem003, normalizeTitle } from "../src/rules/mem003.js";

function run(content: string) {
  return scan({ files: [{ path: "CLAUDE.md", content }], existingPaths: [] }, [mem003]);
}

/** Catégories manquantes, lues dans les messages. */
function missing(content: string) {
  return run(content).map((finding) => /^No section about (\w+)/.exec(finding.message)?.[1]);
}

describe("MEM003: minimal structure", () => {
  it("normalizes case, accents and punctuation", () => {
    expect(normalizeTitle("  Vérification & Tests!  ")).toBe("verification tests");
    expect(normalizeTitle("DÉVELOPPEMENT")).toBe("developpement");
  });

  it("accepts the three sections in English", () => {
    expect(run("## Commands\n- a\n## Architecture\n- b\n## Testing\n- c\n")).toEqual([]);
  });

  it("accepts the three sections in French, with accents", () => {
    expect(run("## Commandes\n## Conception\n## Vérification\n")).toEqual([]);
  });

  it("reports each missing category at line 1, in a fixed order", () => {
    expect(run("# Projet\n\nSome text.\n")).toEqual([
      {
        file: "CLAUDE.md",
        line: 1,
        column: 1,
        ruleId: "MEM003",
        severity: "error",
        message: "No section about commands: expected a heading such as 'Commands' or 'Commandes'.",
      },
      {
        file: "CLAUDE.md",
        line: 1,
        column: 1,
        ruleId: "MEM003",
        severity: "error",
        message: "No section about architecture: expected a heading such as 'Architecture' or 'Design'.",
      },
      {
        file: "CLAUDE.md",
        line: 1,
        column: 1,
        ruleId: "MEM003",
        severity: "error",
        message: "No section about verification: expected a heading such as 'Testing' or 'Vérification'.",
      },
    ]);
  });

  it("reports the three categories for a file without headings", () => {
    expect(missing("")).toEqual(["commands", "architecture", "verification"]);
  });

  it("lets one heading cover several categories", () => {
    expect(missing("## Build & test\n## Architecture\n")).toEqual([]);
  });

  it("matches whole words only", () => {
    expect(missing("## Testament\n## Restructuration\n## Commands\n")).toEqual(["architecture", "verification"]);
  });

  it("ignores case and accents", () => {
    expect(missing("## VÉRIFICATION\n## architecture\n## Scripts\n")).toEqual([]);
    expect(missing("## Verification\n## Structure\n## Développement\n")).toEqual([]);
  });

  it("accepts headings of any level", () => {
    expect(missing("###### Tests\n# Architecture\n### Build\n")).toEqual([]);
  });

  it("ignores headings inside code blocks", () => {
    expect(missing("```\n## Commands\n```\n\n## Architecture\n## Tests\n")).toEqual(["commands"]);
  });

  it("handles CRLF line endings", () => {
    expect(missing("## Commands\r\n## Architecture\r\n## Tests\r\n")).toEqual([]);
  });
});
