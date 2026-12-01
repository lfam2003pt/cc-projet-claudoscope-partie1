import type { ParsedFile, Range } from "./markdown.js";
import { dirnameOf, resolveRelative } from "./paths.js";

/** `home` (`@~/…`) et `absolute` sont hors périmètre v1 (design doc, section 2). */
export type ImportKind = "relative" | "absolute" | "home";

export interface ImportReference {
  /** Jeton tel qu'écrit après `@`, échappements compris. */
  readonly token: string;
  /** Chemin après retrait des échappements `\ `. */
  readonly path: string;
  readonly kind: ImportKind;
  /** Cible normalisée depuis la racine analysée, pour un import relatif. */
  readonly target: string | undefined;
  /** Offset du `@` dans le contenu brut. */
  readonly offset: number;
}

/**
 * Un `@` en début de ligne ou après une espace, suivi d'un chemin. Le chemin s'arrête
 * à la première espace non échappée (doc *memory*, « Import additional files »).
 */
const IMPORT_PATTERN = /(?<!\S)@((?:\\ |\S)+)/g;

/**
 * Choix du projet : ponctuation de fin de phrase. Selon la doc, elle fait partie du
 * chemin ; on la retire seulement pour juger si le jeton ressemble à un fichier.
 */
export const TRAILING_PUNCTUATION = /[.,;:!?)\]}>]+$/;

/**
 * Choix du projet : extension de fichier, qui commence par une lettre. Elle écarte les
 * versions (`@scope/pkg@1.2.3`) tout en gardant `.md`, `.json`, `.ts`…
 */
const FILE_EXTENSION = /\.[A-Za-z][A-Za-z0-9]*$/;

/**
 * Choix du projet : un jeton n'est un import que s'il ressemble à un fichier, c'est-à-dire
 * s'il commence par `./` ou `../`, ou si son dernier segment porte une extension. Les paquets
 * scopés (`@types/node`), les mentions (`@team`) et les décorateurs (`@Injectable`) écrits
 * en prose ne sont pas des imports voulus : Claude Code les ignore sans bruit, les signaler
 * en erreur ferait échouer la CI sur un CLAUDE.md sain.
 */
export function looksLikeFile(path: string): boolean {
  if (path.startsWith("./") || path.startsWith("../")) return true;
  const lastSegment = path.slice(path.lastIndexOf("/") + 1);
  return FILE_EXTENSION.test(lastSegment);
}

export function findImports(file: ParsedFile): ImportReference[] {
  const references: ImportReference[] = [];
  for (const match of file.content.matchAll(IMPORT_PATTERN)) {
    const token = match[1];
    const offset = match.index;
    if (token === undefined || offset === undefined) continue;
    if (isInside(offset, file.literalRanges)) continue;
    // La doc : « A path wrapped in quotes isn't imported at all. »
    if (token.startsWith('"') || token.startsWith("'")) continue;

    const path = token.replaceAll("\\ ", " ");
    const kind = classify(path);
    if (kind === "relative" && !looksLikeFile(path.replace(TRAILING_PUNCTUATION, ""))) continue;
    references.push({
      token,
      path,
      kind,
      target: kind === "relative" ? resolveRelative(dirnameOf(file.path), path) : undefined,
      offset,
    });
  }
  return references;
}

function classify(path: string): ImportKind {
  if (path.startsWith("~")) return "home";
  if (path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path)) return "absolute";
  return "relative";
}

function isInside(offset: number, ranges: readonly Range[]): boolean {
  return ranges.some((range) => offset >= range.start && offset < range.end);
}
