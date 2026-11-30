import { describe, expect, it } from "vitest";
import { formatJson, formatText, reachesThreshold, type Finding } from "../src/index.js";

const warn: Finding = {
  file: "CLAUDE.md",
  line: 201,
  column: 1,
  ruleId: "CMD001",
  severity: "warn",
  message: "File has 201 lines (limit: 200).",
};
const error: Finding = {
  file: ".claude/CLAUDE.md",
  line: 3,
  column: 1,
  ruleId: "CMD002",
  severity: "error",
  message: "Import '@x.md' targets '.claude/x.md', which does not exist.",
};

describe("report", () => {
  it("sorts text output by file, line, column, rule", () => {
    const text = formatText({ files: ["CLAUDE.md", ".claude/CLAUDE.md"], findings: [warn, error] });
    expect(text).toBe(
      [
        ".claude/CLAUDE.md:3:1  error  CMD002  Import '@x.md' targets '.claude/x.md', which does not exist.",
        "CLAUDE.md:201:1  warn   CMD001  File has 201 lines (limit: 200).",
        "",
        "2 problems (1 error, 1 warning) in 2 files",
        "",
      ].join("\n"),
    );
  });

  it("prints a summary when there is nothing to report", () => {
    expect(formatText({ files: ["CLAUDE.md"], findings: [] })).toBe("0 problems (0 errors, 0 warnings) in 1 file\n");
  });

  it("emits versioned JSON", () => {
    const json: unknown = JSON.parse(formatJson({ files: ["CLAUDE.md"], findings: [warn] }));
    expect(json).toEqual({
      schemaVersion: 1,
      files: ["CLAUDE.md"],
      findings: [warn],
      summary: { errors: 0, warnings: 1 },
    });
  });

  it("applies the --fail-on threshold", () => {
    expect(reachesThreshold([warn], "error")).toBe(false);
    expect(reachesThreshold([warn], "warn")).toBe(true);
    expect(reachesThreshold([error], "error")).toBe(true);
    expect(reachesThreshold([], "warn")).toBe(false);
  });
});
