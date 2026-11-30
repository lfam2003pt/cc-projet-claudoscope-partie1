import type { Finding, Rule } from "../model.js";

/** Choix du projet : nombre minimal de branches (`├──`, `└──`) pour signaler un bloc. */
export const MIN_TREE_BRANCHES = 3;

/** Une branche d'arbre, telle que produite par `tree` ou recopiée à la main. */
const BRANCH = /[├└]──/;
/** Une ligne de continuation verticale, sans branche (`│`). */
const CONTINUATION = /^\s*│/;

export const cmd003: Rule = {
  id: "CMD003",
  severity: "warn",
  docs: "A CLAUDE.md file should not contain a copied file tree: Claude can read the repository layout itself.",
  source: {
    kind: "doc",
    url: "https://code.claude.com/docs/en/best-practices",
    section: "Keep CLAUDE.md short",
    citation: "only holds what Claude couldn't work out from the code itself",
    retrievedOn: "2026-11-30",
  },
  check({ file }) {
    // Les blocs de code comptent : c'est là qu'on recopie le plus souvent un arbre.
    const lines = file.content.split(/\r\n|\n|\r/);
    const findings: Finding[] = [];
    let index = 0;
    while (index < lines.length) {
      if (!isTreeLine(lines[index] ?? "")) {
        index++;
        continue;
      }
      const start = index;
      let branches = 0;
      while (index < lines.length && isTreeLine(lines[index] ?? "")) {
        if (BRANCH.test(lines[index] ?? "")) branches++;
        index++;
      }
      if (branches >= MIN_TREE_BRANCHES) {
        findings.push({
          file: file.path,
          line: start + 1,
          column: 1,
          ruleId: cmd003.id,
          severity: cmd003.severity,
          message: `Copied file tree (${branches} entries): Claude can read the repository layout itself.`,
        });
      }
    }
    return findings;
  },
};

function isTreeLine(line: string): boolean {
  return BRANCH.test(line) || CONTINUATION.test(line);
}
