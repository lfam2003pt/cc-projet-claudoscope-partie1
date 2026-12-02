import { describe, expect, it } from "vitest";
import { describeFsError } from "../src/fs-errors.js";

/** Fausse erreur Node : un code et un message brut qui ne doit jamais être affiché. */
const fsError = (code: string) =>
  Object.assign(new Error(`${code}: raw message, open 'C:\\private\\CLAUDE.md'`), { code });

describe("describeFsError", () => {
  it.each([
    ["EACCES", "permission denied"],
    ["EPERM", "permission denied"],
    ["EBUSY", "file is locked by another process"],
    ["ENOENT", "file disappeared during the scan"],
    ["EISDIR", "is a directory"],
    ["EMFILE", "too many open files"],
    ["ENFILE", "too many open files"],
    ["ELOOP", "too many symbolic links"],
  ])("describes %s as '%s'", (code, reason) => {
    expect(describeFsError(fsError(code))).toBe(reason);
  });

  it("names an unknown code without the raw message", () => {
    expect(describeFsError(fsError("EXDEV"))).toBe("unexpected error (EXDEV)");
  });

  it("does not resolve inherited object keys as codes", () => {
    expect(describeFsError({ code: "toString" })).toBe("unexpected error (toString)");
  });

  it("falls back when there is no code", () => {
    expect(describeFsError(new Error("boom"))).toBe("unexpected error");
    expect(describeFsError("boom")).toBe("unexpected error");
    expect(describeFsError(undefined)).toBe("unexpected error");
  });
});
