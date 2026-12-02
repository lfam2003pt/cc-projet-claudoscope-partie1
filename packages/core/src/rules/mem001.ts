import type { Rule } from "../model.js";

/** Seuil issu de la doc : « Claude Code skips a file over 4 MiB ». */
export const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Taille en octets du contenu encodé en UTF-8. `TextEncoder` n'est pas typé dans le core,
 * compilé sans types DOM ni Node. Un demi-caractère de substitution isolé compte 3 octets,
 * comme le caractère de remplacement U+FFFD qu'un encodeur écrirait à sa place.
 */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    if (codePoint < 0x80) bytes += 1;
    else if (codePoint < 0x800) bytes += 2;
    else if (codePoint < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

export const mem001: Rule = {
  id: "MEM001",
  severity: "warn",
  docs: "A CLAUDE.md file over 4 MiB is skipped entirely by Claude Code.",
  source: {
    kind: "doc",
    url: "https://code.claude.com/docs/en/memory",
    section: "My CLAUDE.md is too large",
    citation: "Claude Code skips a file over 4 MiB.",
    retrievedOn: "2026-12-02",
  },
  check({ file }) {
    const bytes = utf8Length(file.content);
    if (bytes <= MAX_BYTES) return [];
    return [
      {
        file: file.path,
        line: 1,
        column: 1,
        ruleId: mem001.id,
        severity: mem001.severity,
        message: `File is ${bytes} bytes: Claude Code skips files over 4 MiB (${MAX_BYTES} bytes) and loads none of it.`,
      },
    ];
  },
};
