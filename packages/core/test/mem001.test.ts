import { describe, expect, it } from "vitest";
import { scan } from "../src/index.js";
import { MAX_BYTES, mem001, utf8Length } from "../src/rules/mem001.js";

function run(content: string) {
  return scan({ files: [{ path: "CLAUDE.md", content }], existingPaths: [] }, [mem001]);
}

/** Contenu de `count` lignes de 1 024 octets, chacune terminée par `eol`. */
function block(count: number, eol: string): string {
  return `${"x".repeat(1024 - eol.length)}${eol}`.repeat(count);
}

// Analyser 4 Mio de Markdown prend un peu de temps : délai explicite.
const TIMEOUT = 30_000;

describe("MEM001: file over 4 MiB", () => {
  it("measures UTF-8 bytes, not characters", () => {
    expect(utf8Length("a")).toBe(1);
    expect(utf8Length("é")).toBe(2);
    expect(utf8Length("€")).toBe(3);
    expect(utf8Length("😀")).toBe(4);
    expect(utf8Length("\r\n")).toBe(2);
    expect(utf8Length("\uD800")).toBe(3);
  });

  it("accepts a small file", () => {
    expect(run("# Project\n")).toEqual([]);
  });

  it(
    "accepts exactly 4 MiB and reports one byte more",
    () => {
      const exact = block(4096, "\n");
      expect(utf8Length(exact)).toBe(MAX_BYTES);
      expect(run(exact)).toEqual([]);
      expect(run(`${exact}x`)).toEqual([
        {
          file: "CLAUDE.md",
          line: 1,
          column: 1,
          ruleId: "MEM001",
          severity: "warn",
          message: "File is 4194305 bytes: Claude Code skips files over 4 MiB (4194304 bytes) and loads none of it.",
        },
      ]);
    },
    TIMEOUT,
  );

  it(
    "counts multi-byte characters",
    () => {
      const content = "é".repeat(MAX_BYTES / 2 + 1);
      expect(content.length).toBeLessThan(MAX_BYTES);
      expect(run(content)).toMatchObject([{ ruleId: "MEM001", message: expect.stringContaining("4194306 bytes") }]);
    },
    TIMEOUT,
  );

  it(
    "counts CRLF line endings as two bytes",
    () => {
      const exact = block(4096, "\r\n");
      expect(run(exact)).toEqual([]);
      expect(run(`${exact}x`)).toHaveLength(1);
    },
    TIMEOUT,
  );
});
