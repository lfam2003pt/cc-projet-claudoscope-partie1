import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkSources, loadPackageSources } from "./architecture/check.js";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

describe("architecture invariants (gate 3)", () => {
  it("finds the package sources", () => {
    const paths = loadPackageSources(repoRoot).map((unit) => unit.path);
    expect(paths).toContain("packages/core/src/index.ts");
    expect(paths).toContain("packages/cli/src/main.ts");
  });

  it("the repository respects invariants 1, 2 and 9", () => {
    expect(checkSources(loadPackageSources(repoRoot))).toEqual([]);
  });
});

describe("architecture checker detects violations", () => {
  const core = (content: string) => [{ path: "packages/core/src/probe.ts", content }];
  const cli = (content: string) => [{ path: "packages/cli/src/probe.ts", content }];

  it.each([
    ['import { readFileSync } from "node:fs";'],
    ['import fs from "fs";'],
    ['export { env } from "node:process";'],
    ['const fs = await import("node:fs/promises");'],
  ])("rejects I/O in core: %s", (source) => {
    expect(checkSources(core(source))).toHaveLength(1);
  });

  it("rejects a surface import in core", () => {
    expect(checkSources(core('import { run } from "claudoscope";'))[0]?.message).toContain("invariant 9");
  });

  it("rejects child_process in any package", () => {
    const [violation] = checkSources(cli('import { execSync } from "node:child_process";'));
    expect(violation?.message).toContain("invariant 2");
  });

  it("rejects write APIs in any package", () => {
    const [violation] = checkSources(cli('import { writeFileSync } from "node:fs";\nwriteFileSync("x", "");'));
    expect(violation?.message).toContain("writeFileSync");
  });

  it.each([["openSync"], ["writeSync"], ["open"], ["linkSync"]])("rejects the write API %s in any package", (name) => {
    expect(checkSources(cli(`import { ${name} } from "node:fs";\n${name}("x");`))[0]?.message).toContain(name);
  });

  it.each([
    ["the clock", "export const now = Date.now();"],
    ["randomness", "export const dice = Math.random();"],
    ["the locale", 'export const order = "a".localeCompare("b");'],
    ["the environment", "export const home = process.env.HOME;"],
  ])("rejects %s in core, not in the CLI", (_name, source) => {
    expect(checkSources(core(source))[0]?.message).toContain("invariants 1 and 5");
    expect(checkSources(cli(source))).toEqual([]);
  });

  it("allows read-only fs in the CLI and pure imports in core", () => {
    expect(checkSources(cli('import { readFileSync, statSync } from "node:fs";'))).toEqual([]);
    expect(checkSources(core('import { fromMarkdown } from "mdast-util-from-markdown";'))).toEqual([]);
  });

  it("ignores comments and strings", () => {
    expect(checkSources(cli('// writeFileSync is forbidden\nconst note = "rm -rf";'))).toEqual([]);
  });
});
