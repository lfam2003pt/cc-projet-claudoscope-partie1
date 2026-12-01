import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative, sep } from "node:path";
import ts from "typescript";

/** Un fichier source, avec un chemin relatif à la racine du dépôt (séparateurs `/`). */
export interface SourceUnit {
  readonly path: string;
  readonly content: string;
}

export interface Violation {
  readonly path: string;
  readonly message: string;
}

const CORE_SOURCES = "packages/core/src/";

const NODE_BUILTINS = new Set(
  builtinModules.flatMap((name) => (name.startsWith("node:") ? [name] : [name, `node:${name}`])),
);
const SURFACES = new Set(["claudoscope", "@claudoscope/cli"]);
const CHILD_PROCESS = new Set(["child_process", "node:child_process"]);

/**
 * API qui écrivent ou modifient le disque (invariant 2). `open` en fait partie : il peut
 * ouvrir en écriture. `write` et `link` n'y sont qu'en version `Sync`, parce que
 * `process.stdout.write` et un lien Markdown sont légitimes.
 */
const WRITE_APIS = new Set([
  ...[
    "writeFile",
    "appendFile",
    "mkdir",
    "mkdtemp",
    "rm",
    "rmdir",
    "unlink",
    "rename",
    "copyFile",
    "cp",
    "symlink",
    "truncate",
    "ftruncate",
    "chmod",
    "fchmod",
    "lchmod",
    "chown",
    "fchown",
    "lchown",
    "utimes",
    "futimes",
    "lutimes",
    "open",
    "writev",
    "createWriteStream",
  ].flatMap((name) => [name, `${name}Sync`]),
  "writeSync",
  "linkSync",
]);

/** Identifiants qui lisent l'environnement, l'horloge, l'aléatoire ou la locale (invariants 1 et 5). */
const NON_DETERMINISTIC_IN_CORE = new Set([
  "process",
  "Date",
  "performance",
  "fetch",
  "crypto",
  "random",
  "Intl",
  "localeCompare",
  "toLocaleString",
  "toLocaleLowerCase",
  "toLocaleUpperCase",
  "toLocaleDateString",
  "toLocaleTimeString",
]);

/** Modules importés : imports statiques, réexports, `import()` dynamiques et `require`. */
function importsOf(content: string): string[] {
  return ts.preProcessFile(content, true, true).importedFiles.map((file) => file.fileName);
}

/** Identifiants du code, hors commentaires et chaînes. */
function identifiersOf(path: string, content: string): Set<string> {
  const source = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const names = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) names.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names;
}

export function checkSources(units: readonly SourceUnit[]): Violation[] {
  const violations: Violation[] = [];
  for (const { path, content } of units) {
    const inCore = path.startsWith(CORE_SOURCES);
    for (const specifier of importsOf(content)) {
      if (CHILD_PROCESS.has(specifier)) {
        violations.push({ path, message: `imports '${specifier}' (invariant 2: no child_process)` });
      } else if (inCore && NODE_BUILTINS.has(specifier)) {
        violations.push({ path, message: `imports Node built-in '${specifier}' (invariant 1: core does no I/O)` });
      }
      if (inCore && SURFACES.has(specifier)) {
        violations.push({ path, message: `imports surface '${specifier}' (invariant 9: core depends on no surface)` });
      }
    }
    for (const name of identifiersOf(path, content)) {
      if (WRITE_APIS.has(name)) {
        violations.push({ path, message: `uses write API '${name}' (invariant 2: read-only tool)` });
      }
      if (inCore && NON_DETERMINISTIC_IN_CORE.has(name)) {
        violations.push({ path, message: `uses '${name}' (invariants 1 and 5: no environment, clock, randomness or locale in core)` });
      }
    }
  }
  return violations;
}

function listTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Sources livrées : le dossier `src` de chaque paquet, hors tests. */
export function loadPackageSources(repoRoot: string): SourceUnit[] {
  const packagesDir = join(repoRoot, "packages");
  return readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => listTypeScriptFiles(join(packagesDir, entry.name, "src")))
    .map((file) => ({
      path: relative(repoRoot, file).split(sep).join("/"),
      content: readFileSync(file, "utf8"),
    }));
}
