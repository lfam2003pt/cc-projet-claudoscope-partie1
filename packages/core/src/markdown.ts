import type { Nodes, Root, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { SourceFile } from "./model.js";

export interface Position {
  readonly line: number;
  readonly column: number;
}

/** Intervalle d'offsets `[start, end[` dans le contenu brut. */
export interface Range {
  readonly start: number;
  readonly end: number;
}

/** Niveau d'un titre Markdown. */
export type HeadingDepth = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Titre de section. Type propre au core : les déclarations publiques ne dépendent pas
 * des types mdast, qui ne sont qu'une dépendance de développement.
 */
export interface Heading {
  readonly depth: HeadingDepth;
  /** Texte brut du titre, sans les `#` ni la mise en forme, non normalisé. */
  readonly text: string;
  /** Offset du début du titre dans le contenu reçu. */
  readonly offset: number;
  readonly line: number;
  readonly column: number;
}

/**
 * Type d'un bloc de premier niveau. Sans extension du parseur (pas de GFM), mdast ne
 * produit à ce niveau que ces blocs, plus les titres.
 */
export type BlockKind = "paragraph" | "list" | "code" | "blockquote" | "html" | "comment" | "thematicBreak" | "definition";

/** Bloc de premier niveau autre qu'un titre : un fait, sans jugement sur son contenu. */
export interface Block {
  readonly kind: BlockKind;
  /** Offset du début du bloc dans le contenu reçu. */
  readonly offset: number;
}

export interface ParsedFile {
  readonly path: string;
  readonly content: string;
  /** Nombre de lignes physiques ; un saut de ligne final n'ouvre pas de ligne supplémentaire. */
  readonly lineCount: number;
  /**
   * Zones où le texte est littéral pour Claude Code : blocs de code, code inline
   * et commentaires HTML. Les imports y sont ignorés.
   */
  readonly literalRanges: readonly Range[];
  /** Titres de premier niveau du document, dans l'ordre, hors frontmatter. */
  readonly headings: readonly Heading[];
  /** Blocs de premier niveau autres que les titres, dans l'ordre, hors frontmatter. */
  readonly blocks: readonly Block[];
  positionAt(offset: number): Position;
}

const BOM = "﻿";

/** Ligne qui ouvre et ferme un frontmatter. */
const FRONTMATTER_FENCE = "---";

export function parseFile(file: SourceFile): ParsedFile {
  const { content } = file;
  const lineStarts = computeLineStarts(content);
  const position = (offset: number): Position => positionAt(lineStarts, offset);
  // Le parseur retire un BOM initial : ses offsets sont alors décalés d'un caractère
  // par rapport au contenu reçu.
  const shift = content.startsWith(BOM) ? 1 : 0;
  // Un seul parsing par fichier : l'arbre sert aux zones littérales, aux titres et aux blocs.
  const tree = fromMarkdown(content);
  const { headings, blocks } = collectStructure(tree, shift, frontmatterEnd(content, lineStarts, shift), position);
  return {
    path: file.path,
    content,
    lineCount: countLines(content, lineStarts),
    literalRanges: collectLiteralRanges(tree, shift),
    headings,
    blocks,
    positionAt: position,
  };
}

/** Offsets de début de ligne. `\r\n`, `\n` et `\r` comptent chacun pour un saut de ligne. */
function computeLineStarts(content: string): number[] {
  const starts = [0];
  for (let index = 0; index < content.length; index++) {
    const char = content[index];
    if (char === "\r") {
      if (content[index + 1] === "\n") index++;
      starts.push(index + 1);
    } else if (char === "\n") {
      starts.push(index + 1);
    }
  }
  return starts;
}

function countLines(content: string, lineStarts: readonly number[]): number {
  if (content.length === 0) return 0;
  const endsWithBreak = lineStarts[lineStarts.length - 1] === content.length;
  return endsWithBreak ? lineStarts.length - 1 : lineStarts.length;
}

function positionAt(lineStarts: readonly number[], offset: number): Position {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((lineStarts[middle] ?? 0) <= offset) low = middle;
    else high = middle - 1;
  }
  return { line: low + 1, column: offset - (lineStarts[low] ?? 0) + 1 };
}

/** Texte d'une ligne, sans son saut de ligne. */
function lineText(content: string, lineStarts: readonly number[], index: number): string {
  const start = lineStarts[index] ?? content.length;
  const end = lineStarts[index + 1] ?? content.length;
  return content.slice(start, end).replace(/(?:\r\n|\n|\r)$/, "");
}

/**
 * Choix du projet : un frontmatter est une première ligne `---` (après un éventuel BOM),
 * fermée plus loin par une autre ligne `---`. Retourne l'offset de fin du frontmatter,
 * ou `0` s'il n'y en a pas. Sans ligne fermante, le `---` n'est qu'un séparateur.
 */
function frontmatterEnd(content: string, lineStarts: readonly number[], shift: number): number {
  if (lineText(content, lineStarts, 0).slice(shift) !== FRONTMATTER_FENCE) return 0;
  for (let index = 1; index < lineStarts.length; index++) {
    if (lineText(content, lineStarts, index) === FRONTMATTER_FENCE) {
      return lineStarts[index + 1] ?? content.length;
    }
  }
  return 0;
}

function isHtmlComment(node: Nodes): boolean {
  return node.type === "html" && node.value.trimStart().startsWith("<!--");
}

function isLiteral(node: Nodes): boolean {
  if (node.type === "code" || node.type === "inlineCode") return true;
  // Choix du projet : la doc retire les commentaires HTML avant l'injection,
  // un import placé dans un commentaire n'a donc aucun effet.
  return isHtmlComment(node);
}

function collectLiteralRanges(tree: Root, shift: number): Range[] {
  const ranges: Range[] = [];
  const visit = (node: Nodes): void => {
    if (isLiteral(node)) {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start !== undefined && end !== undefined) ranges.push({ start: start + shift, end: end + shift });
      return;
    }
    if ("children" in node) {
      for (const child of node.children) visit(child);
    }
  };
  visit(tree);
  return ranges;
}

/** Type de bloc d'un enfant de la racine, ou `undefined` pour un nœud qui n'en est pas un. */
function blockKind(node: RootContent): BlockKind | undefined {
  switch (node.type) {
    case "paragraph":
    case "list":
    case "code":
    case "blockquote":
    case "thematicBreak":
    case "definition":
      return node.type;
    case "html":
      return isHtmlComment(node) ? "comment" : "html";
    default:
      // Titres traités à part ; les autres types n'apparaissent qu'avec des extensions.
      return undefined;
  }
}

/**
 * Titres et blocs de premier niveau, hors frontmatter. Choix du projet : seuls les titres
 * enfants directs de la racine sont des titres de section. Un titre dans une citation ou
 * un élément de liste est ignoré ; la citation ou la liste reste un bloc.
 */
function collectStructure(
  tree: Root,
  shift: number,
  frontmatterEndOffset: number,
  position: (offset: number) => Position,
): { headings: Heading[]; blocks: Block[] } {
  const headings: Heading[] = [];
  const blocks: Block[] = [];
  for (const node of tree.children) {
    const start = node.position?.start.offset;
    if (start === undefined) continue;
    const offset = start + shift;
    if (offset < frontmatterEndOffset) continue;
    if (node.type === "heading") {
      headings.push({ depth: node.depth, text: headingText(node), offset, ...position(offset) });
      continue;
    }
    const kind = blockKind(node);
    if (kind !== undefined) blocks.push({ kind, offset });
  }
  return { headings, blocks };
}

/**
 * Texte brut d'un titre : valeurs des textes et du code inline, à travers emphase, gras
 * ou liens. Le HTML inline et les images sont ignorés. Pas de `mdast-util-to-string` :
 * ce serait une seconde dépendance d'exécution (invariant 9).
 */
function headingText(node: Nodes): string {
  if (node.type === "text" || node.type === "inlineCode") return node.value;
  if (!("children" in node)) return "";
  let text = "";
  for (const child of node.children) text += headingText(child);
  return text;
}
