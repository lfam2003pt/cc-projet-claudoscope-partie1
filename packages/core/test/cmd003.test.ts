import { describe, expect, it } from "vitest";
import { scan } from "../src/index.js";

function cmd003(content: string) {
  return scan({ files: [{ path: "CLAUDE.md", content }], existingPaths: [] }).filter(
    (finding) => finding.ruleId === "CMD003",
  );
}

const TREE = ["claudoscope/", "├── packages/", "│   ├── core/", "│   └── cli/", "└── README.md"].join("\n");

describe("CMD003: copied file tree", () => {
  it("reports a tree inside a code block, at its first branch line", () => {
    const content = ["# Layout", "", "```", TREE, "```", ""].join("\n");
    expect(cmd003(content)).toEqual([
      {
        file: "CLAUDE.md",
        line: 5,
        column: 1,
        ruleId: "CMD003",
        severity: "warn",
        message: "Copied file tree (4 entries): Claude can read the repository layout itself.",
      },
    ]);
  });

  it("reports a tree outside code blocks too", () => {
    expect(cmd003(`${TREE}\n`)).toHaveLength(1);
  });

  it("ignores a tree with fewer than 3 branches", () => {
    expect(cmd003("src/\n├── a.ts\n└── b.ts\n")).toEqual([]);
  });

  it("reports each separate tree", () => {
    expect(cmd003(`${TREE}\n\n${TREE}\n`)).toHaveLength(2);
  });

  it("ignores ordinary lists", () => {
    expect(cmd003("- packages/core\n- packages/cli\n- README.md\n")).toEqual([]);
  });

  it("handles CRLF line endings", () => {
    expect(cmd003(`${TREE.replaceAll("\n", "\r\n")}\r\n`)).toMatchObject([{ line: 2 }]);
  });
});
