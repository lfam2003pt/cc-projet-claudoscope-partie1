import { describe, expect, it } from "vitest";
import { scan } from "../src/index.js";

function lines(count: number, eol = "\n"): string {
  return Array.from({ length: count }, (_, index) => `line ${index + 1}`).join(eol) + eol;
}

function run(content: string) {
  return scan({ files: [{ path: "CLAUDE.md", content }], existingPaths: [] }).filter(
    (finding) => finding.ruleId === "CMD001",
  );
}

describe("CMD001: CLAUDE.md longer than 200 lines", () => {
  it("accepts exactly 200 lines", () => {
    expect(run(lines(200))).toEqual([]);
  });

  it("reports 201 lines at the first line over the limit", () => {
    expect(run(lines(201))).toEqual([
      {
        file: "CLAUDE.md",
        line: 201,
        column: 1,
        ruleId: "CMD001",
        severity: "warn",
        message: "File has 201 lines (limit: 200).",
      },
    ]);
  });

  it("counts CRLF line endings like LF", () => {
    expect(run(lines(201, "\r\n"))).toHaveLength(1);
    expect(run(lines(200, "\r\n"))).toEqual([]);
  });

  it("does not count a missing final newline as a missing line", () => {
    expect(run(lines(201).trimEnd())).toHaveLength(1);
  });
});
