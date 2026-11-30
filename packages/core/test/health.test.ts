import { describe, expect, it } from "vitest";
import { scan } from "../src/index.js";

describe("@claudoscope/core health", () => {
  it("scans an empty input without findings", () => {
    expect(scan({ files: [], existingPaths: [] })).toEqual([]);
  });
});
