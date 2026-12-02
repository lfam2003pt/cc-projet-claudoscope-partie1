import { describe, expect, it } from "vitest";
import { scan } from "../src/index.js";
import { mem002 } from "../src/rules/mem002.js";

function run(content: string) {
  return scan({ files: [{ path: "CLAUDE.md", content }], existingPaths: [] }, [mem002]);
}

/** Diagnostics réduits à leur ligne et au texte cité entre apostrophes. */
function sections(content: string) {
  return run(content).map((finding) => [finding.line, /^Section '(.*)' is empty/.exec(finding.message)?.[1]]);
}

/** Faux secret, assemblé à l'exécution. */
const fakeToken = ["gh", "p_", "Ef3g".repeat(10)].join("");

describe("MEM002: empty section", () => {
  it("counts the content of subsections for the parent section", () => {
    expect(sections("## A\n### B\ntext\n")).toEqual([]);
    expect(sections("# A\n### C\ntext\n## B\n")).toEqual([[4, "B"]]);
  });

  it("reports a section that only holds an empty subsection, and the subsection", () => {
    expect(sections("## A\n### B\n## C\ntext\n")).toEqual([
      [1, "A"],
      [2, "B"],
    ]);
  });

  it("accepts a title directly followed by subsections with content", () => {
    expect(sections("# Projet\n## Commandes\n- pnpm test\n")).toEqual([]);
  });

  it("reports a heading on the last line", () => {
    expect(sections("# A\n\ntext\n\n## Last\n")).toEqual([[5, "Last"]]);
  });

  it("counts a quote as content, even when it contains a heading", () => {
    expect(sections("## A\n> # Quote\n")).toEqual([]);
  });

  it("ignores a file without headings", () => {
    expect(run("")).toEqual([]);
    expect(run("Only text.\n")).toEqual([]);
  });

  it("does not count an HTML comment, a thematic break or a link definition as content", () => {
    expect(sections("## A\n<!-- note -->\n## B\ntext\n")).toEqual([[1, "A"]]);
    expect(sections("## A\n\n---\n\n## B\ntext\n")).toEqual([[1, "A"]]);
    expect(sections("## A\n\n[docs]: https://example.com\n\n## B\ntext\n")).toEqual([[1, "A"]]);
  });

  it("counts a code block or an HTML block as content", () => {
    expect(sections("## A\n```\npnpm test\n```\n")).toEqual([]);
    expect(sections("## A\n<details>\nmore\n</details>\n")).toEqual([]);
  });

  it("ignores the fake heading of a frontmatter", () => {
    expect(sections("---\ntitle: x\n---\n# Title\n")).toEqual([[4, "Title"]]);
  });

  it("quotes the heading, or says it is untitled", () => {
    expect(run("## Setup\n")).toEqual([
      {
        file: "CLAUDE.md",
        line: 1,
        column: 1,
        ruleId: "MEM002",
        severity: "warn",
        message: "Section 'Setup' is empty: add instructions under it or remove the heading.",
      },
    ]);
    expect(sections("#\n")).toEqual([[1, "(untitled)"]]);
  });

  it("never copies a secret found in a heading (invariant 7)", () => {
    const [finding] = run(`## Token ${fakeToken}\n`);
    expect(finding?.message).toContain("(redacted)");
    expect(finding?.message).not.toContain(fakeToken);
    // Les expressions globales de SECRET_FORMATS restent utilisables d'un appel à l'autre.
    expect(run(`## Token ${fakeToken}\n`)[0]?.message).toContain("(redacted)");
  });

  it("quotes a multi-line setext heading on one line", () => {
    const [finding] = run("First line\nsecond line\n===\n");
    expect(finding?.message).toBe(
      "Section 'First line second line' is empty: add instructions under it or remove the heading.",
    );
  });

  it("shows control characters of a heading in a visible form", () => {
    const escape = String.fromCharCode(27);
    expect(sections(`## Bad ${escape}[31mred\n`)).toEqual([[1, "Bad \\x1B[31mred"]]);
  });

  it("gives positions with CRLF line endings", () => {
    expect(run("# A\r\ntext\r\n\r\n## B\r\n")).toMatchObject([{ line: 4, column: 1 }]);
  });
});
