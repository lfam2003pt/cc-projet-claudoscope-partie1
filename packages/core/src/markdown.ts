import type { Nodes } from "mdast";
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
  positionAt(offset: number): Position;
}

export function parseFile(file: SourceFile): ParsedFile {
  const lineStarts = computeLineStarts(file.content);
  return {
    path: file.path,
    content: file.content,
    lineCount: countLines(file.content, lineStarts),
    literalRanges: collectLiteralRanges(file.content),
    positionAt: (offset) => positionAt(lineStarts, offset),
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

function isLiteral(node: Nodes): boolean {
  if (node.type === "code" || node.type === "inlineCode") return true;
  // Choix du projet : la doc retire les commentaires HTML avant l'injection,
  // un import placé dans un commentaire n'a donc aucun effet.
  return node.type === "html" && node.value.trimStart().startsWith("<!--");
}

function collectLiteralRanges(content: string): Range[] {
  const ranges: Range[] = [];
  const visit = (node: Nodes): void => {
    if (isLiteral(node)) {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start !== undefined && end !== undefined) ranges.push({ start, end });
      return;
    }
    if ("children" in node) {
      for (const child of node.children) visit(child);
    }
  };
  visit(fromMarkdown(content));
  return ranges;
}
