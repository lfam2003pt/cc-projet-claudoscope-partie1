import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll } from "vitest";
import { run } from "../src/main.js";

/*
 * Les mini-dépôts sont générés dans le dossier temporaire plutôt que versionnés :
 * un CLAUDE.md versionné dans un sous-dossier serait chargé par Claude Code
 * comme contexte de travail sur ce dépôt.
 */
const created: string[] = [];

afterAll(() => {
  for (const root of created) rmSync(root, { recursive: true, force: true });
});

export function createRepo(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), "claudoscope-"));
  created.push(root);
  for (const [path, content] of Object.entries(files)) {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

export async function runCli(cwd: string, ...argv: string[]) {
  let stdout = "";
  let stderr = "";
  const code = await run(argv, {
    cwd,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return { code, stdout, stderr };
}

export function lines(count: number): string {
  return Array.from({ length: count }, (_, index) => `line ${index + 1}`).join("\n") + "\n";
}

/** Choix des tests : les trois sections attendues par MEM003, chacune avec du contenu (pas de MEM002). */
export const STRUCTURE = "\n## Commands\n\n- pnpm test\n\n## Architecture\n\n- core and cli\n\n## Testing\n\n- pnpm verify\n";

/**
 * Ajoute STRUCTURE à la fin du contenu, avec ses fins de ligne (LF ou CRLF). En fin de fichier,
 * elle ne déplace aucun diagnostic des autres règles.
 */
export function withStructure(content: string): string {
  return content + (content.includes("\r\n") ? STRUCTURE.replaceAll("\n", "\r\n") : STRUCTURE);
}

/**
 * CLAUDE.md de `bytes` octets UTF-8 exactement : un titre, un seul paragraphe d'une ligne
 * (pas de CMD001), puis STRUCTURE. `eol` choisit les fins de ligne.
 */
export function sizedFile(bytes: number, eol: "\n" | "\r\n" = "\n"): string {
  // Contenu ASCII seulement : un caractère vaut un octet.
  const build = (size: number) => withStructure(`# Project${eol}${eol}${"x".repeat(size)}${eol}`);
  return build(bytes - build(0).length);
}

/** Fichier de `count` lignes en tout, STRUCTURE comprise : CMD001 cite ce total dans son message. */
export function linesWithStructure(count: number): string {
  return withStructure(lines(count - STRUCTURE.split("\n").length + 1));
}
