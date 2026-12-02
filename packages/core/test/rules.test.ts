import { describe, expect, it } from "vitest";
import { RULES } from "../src/index.js";

describe("rule contract (invariants 3 and 6)", () => {
  it("gives every rule a unique stable id", () => {
    const ids = RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^(CMD|SEC|MEM)\d{3}$/);
  });

  it.each(RULES.map((rule) => [rule.id, rule] as const))("%s has docs and a source", (_id, rule) => {
    expect(rule.docs.trim()).not.toBe("");
    if (rule.source.kind === "doc") {
      expect(rule.source.url).toMatch(/^https:\/\/code\.claude\.com\/docs\//);
      expect(rule.source.section.trim()).not.toBe("");
      expect(rule.source.citation.trim()).not.toBe("");
      expect(rule.source.retrievedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    } else {
      expect(rule.source.justification.trim()).not.toBe("");
    }
  });
});
