import { readdirSync, readFileSync, realpathSync, statSync, type Stats } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { collectImportTargets, compareStrings, type SourceFile } from "@claudoscope/core";

/** Emplacements du CLAUDE.md projet (doc *memory*, « Set up a project CLAUDE.md »). */
export const CLAUDE_MD_LOCATIONS = ["CLAUDE.md", ".claude/CLAUDE.md"] as const;

/** Un fichier à lire : son chemin absolu, et son chemin affiché dans le rapport. */
export interface InputFile {
  readonly absolute: string;
  /** Relatif au répertoire de travail, avec des `/`. */
  readonly path: string;
}

export type Inputs =
  | {
      readonly ok: true;
      /** Dans l'ordre des arguments, sans doublon. */
      readonly files: readonly InputFile[];
      /** Arguments de type dossier qui ne contiennent aucun CLAUDE.md. */
      readonly emptyDirectories: readonly string[];
    }
  | { readonly ok: false; readonly error: string };

/** Erreur de lecture d'un chemin, pour que la surface reformule le message de Node. */
export class ReadError extends Error {
  readonly path: string;

  constructor(path: string, cause: unknown) {
    super(`cannot read ${path}`, { cause });
    this.name = "ReadError";
    this.path = path;
  }
}

/**
 * Vrai si `relativePath` (séparateurs `/`) désigne un fichier sous `root`, avec la casse
 * exacte de chaque segment. Le résultat ne dépend donc pas de la sensibilité à la casse
 * du système de fichiers (invariant 5).
 */
export function fileExistsExactCase(root: string, relativePath: string): boolean {
  let current = root;
  for (const segment of relativePath.split("/")) {
    if (segment === "..") {
      current = dirname(current);
      continue;
    }
    let entries: string[];
    try {
      entries = readdirSync(current);
    } catch {
      return false;
    }
    if (!entries.includes(segment)) return false;
    current = join(current, segment);
  }
  try {
    return statSync(current).isFile();
  } catch {
    return false;
  }
}

/**
 * Chemin affiché : relatif au répertoire de travail, avec des `/`. Sous Windows, un
 * fichier sur un autre lecteur n'a pas de chemin relatif : on garde son chemin absolu.
 */
export function toDisplayPath(cwd: string, absolute: string): string {
  const fromCwd = relative(cwd, absolute);
  return (isAbsolute(fromCwd) ? absolute : fromCwd).split(sep).join("/");
}

function isMissing(error: unknown): boolean {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  return code === "ENOENT" || code === "ENOTDIR";
}

/**
 * Valide tous les arguments avant toute lecture, puis liste les fichiers à analyser :
 * un fichier passé est pris quel que soit son nom, un dossier est fouillé aux
 * emplacements de `CLAUDE_MD_LOCATIONS`. Un fichier atteint deux fois n'est gardé qu'une fois.
 */
export function resolveInputs(cwd: string, args: readonly string[]): Inputs {
  const checked: { readonly argument: string; readonly absolute: string; readonly isDirectory: boolean }[] = [];
  for (const argument of args) {
    const absolute = resolve(cwd, argument);
    let stats: Stats;
    try {
      stats = statSync(absolute);
    } catch (error) {
      if (isMissing(error)) return { ok: false, error: `path not found: ${argument}` };
      throw new ReadError(argument, error);
    }
    if (!stats.isDirectory() && !stats.isFile()) {
      return { ok: false, error: `not a file or directory: ${argument}` };
    }
    checked.push({ argument, absolute, isDirectory: stats.isDirectory() });
  }

  const files: InputFile[] = [];
  const emptyDirectories: string[] = [];
  // Clé de déduplication : le chemin réel, qui donne la vraie casse et suit les liens.
  const seen = new Set<string>();
  const add = (absolute: string): void => {
    const key = realpathSync.native(absolute);
    if (seen.has(key)) return;
    seen.add(key);
    files.push({ absolute, path: toDisplayPath(cwd, absolute) });
  };

  for (const { argument, absolute, isDirectory } of checked) {
    if (!isDirectory) {
      add(absolute);
      continue;
    }
    const found = CLAUDE_MD_LOCATIONS.filter((location) => fileExistsExactCase(absolute, location));
    if (found.length === 0) emptyDirectories.push(argument);
    for (const location of found) add(join(absolute, location));
  }
  return { ok: true, files, emptyDirectories };
}

/** Lit les fichiers en UTF-8, sans le BOM. Lecture seule (invariant 2). */
export function readSources(files: readonly InputFile[]): SourceFile[] {
  return files.map((file) => {
    let content: string;
    try {
      content = readFileSync(file.absolute, "utf8");
    } catch (error) {
      throw new ReadError(file.path, error);
    }
    return { path: file.path, content: stripBom(content) };
  });
}

/**
 * Cibles d'import qui existent, au format du core (relatives au répertoire de travail).
 * Chaque cible est vérifiée depuis le dossier du fichier qui l'importe, comme le fait
 * Claude Code : la casse n'est contrôlée que sur les segments écrits dans l'import,
 * jamais sur le chemin tapé en argument.
 */
export function findExistingImports(cwd: string, sources: readonly SourceFile[]): string[] {
  const existing = new Set<string>();
  for (const source of sources) {
    const directory = dirname(resolve(cwd, source.path));
    for (const target of collectImportTargets([source])) {
      const fromDirectory = relative(directory, resolve(cwd, target)).split(sep).join("/");
      if (fileExistsExactCase(directory, fromDirectory)) existing.add(target);
    }
  }
  return [...existing].toSorted(compareStrings);
}

function stripBom(content: string): string {
  return content.startsWith("﻿") ? content.slice(1) : content;
}
