import { findImports, TRAILING_PUNCTUATION } from "../imports.js";
import type { Rule } from "../model.js";
import { printable } from "../printable.js";

/** Indice ajouté quand le chemin se termine par une ponctuation, qui en fait partie. */
function punctuationHint(path: string): string {
  const trailing = TRAILING_PUNCTUATION.exec(path)?.[0];
  return trailing === undefined ? "" : ` (the trailing '${trailing}' is part of the path)`;
}

export const cmd002: Rule = {
  id: "CMD002",
  severity: "error",
  docs: "A relative @import must point to an existing file.",
  source: {
    kind: "doc",
    url: "https://code.claude.com/docs/en/memory#import-additional-files",
    section: "Import additional files",
    citation: "Relative paths resolve relative to the file containing the import",
    retrievedOn: "2026-11-30",
  },
  check({ file, existingPaths }) {
    return findImports(file).flatMap((reference) => {
      if (reference.kind !== "relative" || reference.target === undefined) return [];
      if (existingPaths.has(reference.target)) return [];
      const { line, column } = file.positionAt(reference.offset);
      return [
        {
          file: file.path,
          line,
          column,
          ruleId: cmd002.id,
          severity: cmd002.severity,
          message: `Import '@${printable(reference.token)}' targets '${printable(reference.target)}', which does not exist${punctuationHint(reference.path)}.`,
        },
      ];
    });
  },
};
