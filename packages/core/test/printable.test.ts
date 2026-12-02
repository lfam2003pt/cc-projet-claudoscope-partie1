import { describe, expect, it } from "vitest";
import { printable } from "../src/index.js";

/** Caractère assemblé à l'exécution : aucun caractère de contrôle brut dans le dépôt. */
const char = (code: number) => String.fromCodePoint(code);

describe("printable", () => {
  it("keeps ordinary and accented text", () => {
    expect(printable("Vérification & tests: `pnpm verify` 日本")).toBe("Vérification & tests: `pnpm verify` 日本");
    expect(printable("")).toBe("");
  });

  it("turns each run of line breaks and tabs into one space", () => {
    expect(printable("First line\nsecond line")).toBe("First line second line");
    expect(printable("a\r\nb\r\n\r\nc")).toBe("a b c");
    expect(printable("a\tb\t\tc")).toBe("a b c");
    expect(printable(`a${char(0x2028)}b${char(0x85)}c`)).toBe("a b c");
  });

  it("shows other control characters as \\xHH", () => {
    expect(printable(`${char(0x1b)}[31mred`)).toBe("\\x1B[31mred");
    expect(printable(`a${char(0)}b${char(0x7f)}c${char(0x9b)}d`)).toBe("a\\x00b\\x7Fc\\x9Bd");
  });

  it("shows bidirectional controls as \\uHHHH", () => {
    expect(printable(`abc${char(0x202e)}def`)).toBe("abc\\u202Edef");
    expect(printable(`${char(0x2066)}x${char(0x2069)}`)).toBe("\\u2066x\\u2069");
    expect(printable(`${char(0x200f)}${char(0x061c)}`)).toBe("\\u200F\\u061C");
  });
});
