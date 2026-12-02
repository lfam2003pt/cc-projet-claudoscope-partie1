import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Manifest {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly scripts?: Readonly<Record<string, string>>;
}

function manifest(relativePath: string): Manifest {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8")) as Manifest;
}

const core = manifest("../packages/core/package.json");
const cli = manifest("../packages/cli/package.json");

describe("package manifests (gate 6)", () => {
  it("releases the core and the CLI in lockstep", () => {
    expect(core.name).toBe("@claudoscope/core");
    expect(cli.name).toBe("claudoscope");
    expect(cli.version).toBe(core.version);
  });

  it("makes the CLI depend on the workspace core, pinned to the exact version on publish", () => {
    expect(cli.dependencies).toEqual({ "@claudoscope/core": "workspace:*" });
  });

  it("keeps a single runtime dependency in the core (invariant 9)", () => {
    expect(Object.keys(core.dependencies ?? {})).toEqual(["mdast-util-from-markdown"]);
  });
});

describe("workspace scripts (gate 2)", () => {
  it("never writes a snapshot during pnpm verify: a missing snapshot fails instead", () => {
    // Sans `--update=none`, Vitest écrit sans rien dire les snapshots absents, et un cas
    // ajouté sans relecture passe au vert.
    const verify = manifest("../package.json").scripts?.verify ?? "";
    expect(verify).toContain("vitest run --update=none");
    expect(verify).not.toMatch(/pnpm test\b/);
  });
});
