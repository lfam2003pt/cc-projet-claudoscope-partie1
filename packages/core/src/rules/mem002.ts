import type { BlockKind, Heading } from "../markdown.js";
import type { Finding, Rule } from "../model.js";
import { printable } from "../printable.js";
import { SECRET_FORMATS } from "./sec001.js";

/**
 * Choix du projet : blocs qui comptent comme le contenu d'une section. Un commentaire HTML
 * (retiré par Claude Code avant l'injection), un séparateur ou une définition de lien
 * n'apportent aucune instruction.
 */
export const CONTENT_BLOCKS: ReadonlySet<BlockKind> = new Set<BlockKind>([
  "paragraph",
  "list",
  "code",
  "blockquote",
  "html",
]);

/**
 * Texte cité dans le message. Invariant 7 : un titre qui contient un secret n'est jamais recopié.
 * Le secret est cherché dans le texte brut, avant `printable`, qui pourrait le rendre méconnaissable.
 */
function quotedTitle(heading: Heading): string {
  // `search` ignore l'état `lastIndex` des expressions globales de SECRET_FORMATS.
  if (SECRET_FORMATS.some((format) => heading.text.search(format.pattern) !== -1)) return "(redacted)";
  return heading.text.trim() === "" ? "(untitled)" : printable(heading.text);
}

export const mem002: Rule = {
  id: "MEM002",
  severity: "warn",
  docs: "A section heading should group instructions: a section without content is noise.",
  source: {
    kind: "doc",
    url: "https://code.claude.com/docs/en/memory",
    section: "Write effective instructions",
    citation: "Structure: group related instructions under markdown headers and bullets.",
    retrievedOn: "2026-12-02",
  },
  check({ file }) {
    const findings: Finding[] = [];
    file.headings.forEach((heading, index) => {
      // La section s'arrête au prochain titre de même niveau ou supérieur : ses sous-sections
      // en font partie, et leur contenu compte pour elle.
      const next = file.headings.slice(index + 1).find((other) => other.depth <= heading.depth);
      const end = next?.offset ?? Number.POSITIVE_INFINITY;
      const hasContent = file.blocks.some(
        (block) => block.offset > heading.offset && block.offset < end && CONTENT_BLOCKS.has(block.kind),
      );
      if (hasContent) return;
      findings.push({
        file: file.path,
        line: heading.line,
        column: heading.column,
        ruleId: mem002.id,
        severity: mem002.severity,
        message: `Section '${quotedTitle(heading)}' is empty: add instructions under it or remove the heading.`,
      });
    });
    return findings;
  },
};
