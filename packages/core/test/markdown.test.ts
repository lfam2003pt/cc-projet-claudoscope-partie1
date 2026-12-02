import { describe, expect, it } from "vitest";
import { parseFile } from "../src/index.js";

const parse = (content: string) => parseFile({ path: "CLAUDE.md", content });

/** Titres réduits à leur niveau et leur texte. */
const titles = (content: string) => parse(content).headings.map(({ depth, text }) => [depth, text]);

describe("parseFile: headings (phase 2)", () => {
  it("reads ATX headings of every level", () => {
    expect(titles("# 1\n## 2\n### 3\n#### 4\n##### 5\n###### 6\n")).toEqual([
      [1, "1"],
      [2, "2"],
      [3, "3"],
      [4, "4"],
      [5, "5"],
      [6, "6"],
    ]);
  });

  it("reads setext headings like ATX headings", () => {
    expect(titles("Title\n===\n\nSub\n---\n")).toEqual([
      [1, "Title"],
      [2, "Sub"],
    ]);
  });

  it("drops the closing sequence", () => {
    expect(titles("## Sub ##\n")).toEqual([[2, "Sub"]]);
  });

  it("keeps the raw text of formatted headings", () => {
    expect(titles("## The `scan` *command*, [docs](https://example.com) <br> ![logo](x.png)\n")).toEqual([
      [2, "The scan command, docs  "],
    ]);
  });

  it("keeps an empty heading", () => {
    expect(titles("#\n")).toEqual([[1, ""]]);
  });

  it("ignores headings in code blocks and HTML comments", () => {
    expect(titles("```\n# not a heading\n```\n\n<!-- # not a heading -->\n")).toEqual([]);
  });

  it("keeps only top-level headings, not those in quotes or lists", () => {
    expect(titles("> # Quote\n\n- # Item\n\n# Top\n")).toEqual([[1, "Top"]]);
  });

  it("returns no heading for an empty file", () => {
    expect(parse("").headings).toEqual([]);
  });

  it("gives positions for consecutive headings, the last one without a final newline", () => {
    expect(parse("# A\n## B\n### C").headings).toEqual([
      { depth: 1, text: "A", offset: 0, line: 1, column: 1 },
      { depth: 2, text: "B", offset: 4, line: 2, column: 1 },
      { depth: 3, text: "C", offset: 9, line: 3, column: 1 },
    ]);
  });

  it("gives positions with CRLF line endings", () => {
    expect(parse("# A\r\n\r\n## B\r\n").headings[1]).toMatchObject({ text: "B", line: 3, column: 1 });
  });
});

describe("parseFile: frontmatter", () => {
  it("ignores the fake heading the parser sees in a frontmatter", () => {
    expect(parse("---\npaths: x\n---\n# Title\n").headings).toEqual([
      { depth: 1, text: "Title", offset: 17, line: 4, column: 1 },
    ]);
  });

  it("recognizes a frontmatter with CRLF line endings", () => {
    expect(titles("---\r\npaths: x\r\n---\r\n# Title\r\n")).toEqual([[1, "Title"]]);
  });

  it("recognizes a frontmatter after a BOM", () => {
    expect(titles("﻿---\npaths: x\n---\n# Title\n")).toEqual([[1, "Title"]]);
  });

  it("is not a frontmatter without a closing line", () => {
    expect(titles("---\n# Title\n")).toEqual([[1, "Title"]]);
  });

  it("is not a frontmatter when the first line is not '---'", () => {
    expect(titles("# A\n\n---\n\n## B\n")).toEqual([
      [1, "A"],
      [2, "B"],
    ]);
  });

  it("takes a leading thematic break closed by another one for a frontmatter (accepted risk)", () => {
    expect(titles("---\n# A\n---\n# B\n")).toEqual([[1, "B"]]);
  });
});

describe("parseFile: BOM", () => {
  it("keeps heading offsets relative to the content received", () => {
    expect(parse("﻿# Title\n\n## Next\n").headings).toEqual([
      { depth: 1, text: "Title", offset: 1, line: 1, column: 2 },
      { depth: 2, text: "Next", offset: 10, line: 3, column: 1 },
    ]);
  });

  it("keeps literal ranges relative to the content received", () => {
    expect(parse("﻿`x`").literalRanges).toEqual([{ start: 1, end: 4 }]);
    expect(parse("`x`").literalRanges).toEqual([{ start: 0, end: 3 }]);
  });
});

describe("parseFile: blocks (phase 3)", () => {
  const kinds = (content: string) => parse(content).blocks.map((block) => block.kind);

  it("lists top-level blocks other than headings, in order, with their offsets", () => {
    expect(parse("# T\n\ntext\n\n- item\n").blocks).toEqual([
      { kind: "paragraph", offset: 5 },
      { kind: "list", offset: 11 },
    ]);
  });

  it("gives each kind of block", () => {
    const content = [
      "para",
      "",
      "```",
      "code",
      "```",
      "",
      "> quote",
      "",
      "<details>x</details>",
      "",
      "<!-- note -->",
      "",
      "***",
      "",
      "[docs]: https://example.com",
      "",
    ].join("\n");
    expect(kinds(content)).toEqual(["paragraph", "code", "blockquote", "html", "comment", "thematicBreak", "definition"]);
  });

  it("does not list blocks nested in a quote or a list", () => {
    expect(kinds("> # Quote\n> text\n\n- a\n  - b\n")).toEqual(["blockquote", "list"]);
  });

  it("excludes the frontmatter", () => {
    expect(kinds("---\npaths: x\nmore: y\n---\n# T\ntext\n")).toEqual(["paragraph"]);
  });

  it("keeps block offsets relative to the content received after a BOM", () => {
    expect(parse("﻿# T\n\ntext\n").blocks).toEqual([{ kind: "paragraph", offset: 6 }]);
  });
});
