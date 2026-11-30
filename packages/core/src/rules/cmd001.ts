import type { Rule } from "../model.js";

/** Seuil issu de la doc : « target under 200 lines per CLAUDE.md file ». */
export const MAX_LINES = 200;

export const cmd001: Rule = {
  id: "CMD001",
  severity: "warn",
  docs: `A CLAUDE.md file should not exceed ${MAX_LINES} lines.`,
  source: {
    kind: "doc",
    url: "https://code.claude.com/docs/en/memory",
    section: "Write effective instructions",
    citation: "Size: target under 200 lines per CLAUDE.md file.",
    retrievedOn: "2026-11-30",
  },
  check({ file }) {
    if (file.lineCount <= MAX_LINES) return [];
    return [
      {
        file: file.path,
        line: MAX_LINES + 1,
        column: 1,
        ruleId: cmd001.id,
        severity: cmd001.severity,
        message: `File has ${file.lineCount} lines (limit: ${MAX_LINES}).`,
      },
    ];
  },
};
