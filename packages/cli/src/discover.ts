import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { SourceFile } from "@claudoscope/core";

/** Emplacements du CLAUDE.md projet (doc *memory*, « Set up a project CLAUDE.md »). */
export const CLAUDE_MD_LOCATIONS = ["CLAUDE.md", ".claude/CLAUDE.md"] as const;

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

/** Lit les CLAUDE.md présents à la racine. Lecture seule (invariant 2). */
export function readClaudeFiles(root: string): SourceFile[] {
  return CLAUDE_MD_LOCATIONS.filter((path) => fileExistsExactCase(root, path)).map((path) => ({
    path,
    content: stripBom(readFileSync(join(root, path), "utf8")),
  }));
}

function stripBom(content: string): string {
  return content.startsWith("﻿") ? content.slice(1) : content;
}
