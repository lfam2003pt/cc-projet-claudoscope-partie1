import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RULES } from "../packages/core/src/index.js";

/*
 * Invariant 6 : une règle n'est fusionnée qu'avec des tests sur une fixture saine et une
 * fixture fautive. Ce test vérifie la partie mécanique : chaque règle a son fichier de
 * tests dans le core, et un cas de bout en bout dans les tests du CLI.
 */

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), "utf8");
const cliScanTests = read("../packages/cli/test/scan.test.ts");

describe("rule test coverage (invariant 6)", () => {
  it.each(RULES.map((rule) => [rule.id] as const))("%s has its own core test file", (id) => {
    const path = `../packages/core/test/${id.toLowerCase()}.test.ts`;
    expect(existsSync(new URL(path, import.meta.url)), `missing packages/core/test/${id.toLowerCase()}.test.ts`).toBe(true);
    expect(read(path)).toContain(id);
  });

  it.each(RULES.map((rule) => [rule.id] as const))("%s has an end-to-end case in the CLI tests", (id) => {
    expect(cliScanTests).toContain(id);
  });
});
