import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { checkSources } from "./architecture/check.js";

/*
 * Gate 3 : un import de `fs` ajouté dans packages/core doit faire échouer ESLint, le
 * typecheck ET le test d'architecture. Chaque barrière est éprouvée ici sur une sonde
 * en mémoire, sans écrire de fichier ni lancer de processus.
 */

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const FS_PROBE = 'import { readFileSync } from "node:fs";\nexport const probe = readFileSync;\n';

function probePath(pkg: "core" | "cli"): string {
  return join(repoRoot, "packages", pkg, "src", "__probe__.ts");
}

async function eslintRules(pkg: "core" | "cli", content: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: repoRoot });
  const [result] = await eslint.lintText(content, { filePath: probePath(pkg) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? "fatal");
}

const normalize = (path: string) => path.replaceAll("\\", "/").toLowerCase();

/** Diagnostics du typecheck de la sonde, avec la configuration TypeScript du paquet. */
function typecheckErrors(pkg: "core" | "cli", content: string): string[] {
  const parsed = ts.getParsedCommandLineOfConfigFile(join(repoRoot, "packages", pkg, "tsconfig.json"), undefined, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
    },
  });
  if (parsed === undefined) throw new Error(`cannot read packages/${pkg}/tsconfig.json`);

  const probe = probePath(pkg);
  const isProbe = (fileName: string) => normalize(fileName) === normalize(probe);
  const host = ts.createCompilerHost(parsed.options);
  const getSourceFile = host.getSourceFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const readFile = host.readFile.bind(host);
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreate) =>
    isProbe(fileName)
      ? ts.createSourceFile(fileName, content, languageVersion)
      : getSourceFile(fileName, languageVersion, onError, shouldCreate);
  host.fileExists = (fileName) => isProbe(fileName) || fileExists(fileName);
  host.readFile = (fileName) => (isProbe(fileName) ? content : readFile(fileName));

  const program = ts.createProgram({ rootNames: [probe], options: parsed.options, host });
  return ts
    .getPreEmitDiagnostics(program)
    .filter((diagnostic) => diagnostic.file !== undefined && isProbe(diagnostic.file.fileName))
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
}

describe("gate 3: an fs import in core fails all three barriers", () => {
  it("ESLint rejects it in core, and accepts it in the CLI", async () => {
    expect(await eslintRules("core", FS_PROBE)).toContain("no-restricted-imports");
    expect(await eslintRules("cli", FS_PROBE)).not.toContain("no-restricted-imports");
  });

  it("the typecheck rejects it in core (no Node types), and accepts it in the CLI", () => {
    expect(typecheckErrors("core", FS_PROBE).join("\n")).toContain("node:fs");
    expect(typecheckErrors("cli", FS_PROBE)).toEqual([]);
  });

  it("the typecheck rejects the process global in core", () => {
    expect(typecheckErrors("core", "export const cwd = process.cwd();\n").join("\n")).toContain("process");
  });

  it("the architecture test rejects it in core", () => {
    expect(checkSources([{ path: "packages/core/src/__probe__.ts", content: FS_PROBE }])).toHaveLength(1);
  });
});

describe("ESLint guards determinism in core (invariants 1 and 5)", () => {
  it.each([
    ["the clock", "export const now = Date.now();\n", "no-restricted-globals"],
    ["randomness", "export const dice = Math.random();\n", "no-restricted-properties"],
    ["the locale", 'export const order = "a".localeCompare("b");\n', "no-restricted-properties"],
    ["Intl", "export const format = new Intl.NumberFormat();\n", "no-restricted-globals"],
    ["any Node built-in", 'import { join } from "node:path";\nexport const probe = join;\n', "no-restricted-imports"],
  ])("rejects %s", async (_name, content, rule) => {
    expect(await eslintRules("core", content)).toContain(rule);
  });
});
