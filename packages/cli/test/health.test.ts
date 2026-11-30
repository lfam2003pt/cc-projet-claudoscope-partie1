import { describe, expect, it } from "vitest";
import { EXIT_OK, EXIT_USAGE } from "../src/main.js";
import { runCli } from "./helpers.js";

const cwd = process.cwd();

describe("claudoscope CLI health", () => {
  it("prints help and exits 0", async () => {
    const result = await runCli(cwd, "--help");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stdout).toContain("Usage: claudoscope scan");
  });

  it("prints its version and exits 0", async () => {
    const result = await runCli(cwd, "--version");
    expect(result.code).toBe(EXIT_OK);
    expect(result.stdout).toMatch(/^claudoscope \d+\.\d+\.\d+\n$/);
  });

  it("exits 2 on an unknown option", async () => {
    const result = await runCli(cwd, "--bogus");
    expect(result.code).toBe(EXIT_USAGE);
    expect(result.stderr).toContain("--bogus");
  });

  it("exits 2 on an invalid --format value", async () => {
    const result = await runCli(cwd, "scan", "--format", "xml");
    expect(result.code).toBe(EXIT_USAGE);
    expect(result.stderr).toContain("invalid --format 'xml'");
  });

  it("exits 2 on an unknown command", async () => {
    const result = await runCli(cwd, "fix");
    expect(result.code).toBe(EXIT_USAGE);
  });
});
