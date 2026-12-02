import { describe, expect, it } from "vitest";
import { collectImportTargets, scan, type SourceFile } from "../src/index.js";

function cmd002(files: SourceFile[], existingPaths: string[] = []) {
  return scan({ files, existingPaths }).filter((finding) => finding.ruleId === "CMD002");
}

const root = (content: string): SourceFile => ({ path: "CLAUDE.md", content });

describe("CMD002: relative import to a missing file", () => {
  it("reports a missing target at the position of the @", () => {
    expect(cmd002([root("# Project\n\nSee @docs/missing.md for details.\n")])).toEqual([
      {
        file: "CLAUDE.md",
        line: 3,
        column: 5,
        ruleId: "CMD002",
        severity: "error",
        message: "Import '@docs/missing.md' targets 'docs/missing.md', which does not exist.",
      },
    ]);
  });

  it("accepts a target that exists", () => {
    expect(cmd002([root("See @README.md\n")], ["README.md"])).toEqual([]);
  });

  it("resolves relative to the importing file", () => {
    const file: SourceFile = { path: ".claude/CLAUDE.md", content: "@../README.md\n@rules.md\n" };
    expect(collectImportTargets([file])).toEqual([".claude/rules.md", "README.md"]);
    expect(cmd002([file], ["README.md", ".claude/rules.md"])).toEqual([]);
  });

  it("ignores imports in fenced code blocks and code spans", () => {
    const content = ["Use `@docs/missing.md` literally.", "", "```", "@docs/missing.md", "```", ""].join("\n");
    expect(cmd002([root(content)])).toEqual([]);
  });

  it("ignores imports in HTML comments", () => {
    expect(cmd002([root("<!-- @docs/missing.md -->\n")])).toEqual([]);
  });

  it("ignores e-mail addresses, quoted paths, absolute and home imports", () => {
    const content = "Mail dev@example.com\n@\"quoted.md\"\n@/etc/rules.md\n@~/.claude/mine.md\n";
    expect(cmd002([root(content)])).toEqual([]);
  });

  it("keeps escaped spaces in the path", () => {
    const content = "@Design\\ Docs/api.md\n";
    expect(collectImportTargets([root(content)])).toEqual(["Design Docs/api.md"]);
    expect(cmd002([root(content)], ["Design Docs/api.md"])).toEqual([]);
  });

  it("ignores prose tokens that do not look like files (scoped packages, mentions, decorators, versions)", () => {
    const content = [
      "Install @types/node and @anthropic-ai/sdk.",
      "Ask @team or @luis for a review.",
      "Classes use @Injectable and @Component().",
      "Pin @scope/pkg@1.2.3 in the lockfile.",
      "",
    ].join("\n");
    expect(cmd002([root(content)])).toEqual([]);
    expect(collectImportTargets([root(content)])).toEqual([]);
  });

  it("still reports explicit relative paths without an extension", () => {
    expect(cmd002([root("@./docs/guide\n@../shared/rules\n")]).map((finding) => finding.message)).toEqual([
      "Import '@./docs/guide' targets 'docs/guide', which does not exist.",
      "Import '@../shared/rules' targets '../shared/rules', which does not exist.",
    ]);
  });

  it("reports trailing punctuation as part of the path, with a hint", () => {
    const [finding] = cmd002([root("See @README.md.\n")], ["README.md"]);
    expect(finding?.message).toBe(
      "Import '@README.md.' targets 'README.md.', which does not exist (the trailing '.' is part of the path).",
    );
  });

  it("shows control characters of the path in a visible form", () => {
    const escape = String.fromCharCode(27);
    const [finding] = cmd002([root(`@docs/${escape}[31mred.md\n`)]);
    expect(finding?.message).toBe("Import '@docs/\\x1B[31mred.md' targets 'docs/\\x1B[31mred.md', which does not exist.");
  });

  it("reports columns correctly with CRLF line endings", () => {
    const [finding] = cmd002([root("first\r\nsecond @missing.md\r\n")]);
    expect(finding).toMatchObject({ line: 2, column: 8 });
  });
});
