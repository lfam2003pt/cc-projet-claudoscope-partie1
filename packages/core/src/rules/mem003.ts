import type { Finding, Rule } from "../model.js";

export interface SectionCategory {
  /** Nom de la catégorie, cité dans le message. */
  readonly name: string;
  /** Mots reconnus dans un titre, en français et en anglais. */
  readonly keywords: readonly string[];
  /** Exemples de titres, cités dans le message. */
  readonly examples: readonly string[];
}

/**
 * Choix du projet : les trois catégories retenues parmi celles que cite la doc (« build and
 * test commands », « architectural decisions »), et les mots qui les reconnaissent.
 * L'ordre fixe celui des diagnostics.
 */
export const SECTION_KEYWORDS: readonly SectionCategory[] = [
  {
    name: "commands",
    keywords: ["commands", "commandes", "scripts", "build", "development", "développement"],
    examples: ["Commands", "Commandes"],
  },
  {
    name: "architecture",
    keywords: ["architecture", "structure", "design", "conception"],
    examples: ["Architecture", "Design"],
  },
  {
    name: "verification",
    keywords: ["verification", "vérification", "testing", "tests", "test", "validation", "checks", "quality", "qualité"],
    examples: ["Testing", "Vérification"],
  },
];

/**
 * Forme comparable d'un texte : sans accents ni casse, mots séparés par une espace.
 * Invariant 5 : `toLowerCase` et `normalize` ne dépendent pas de la locale, `toLocale*` si.
 */
export function normalizeTitle(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Vrai si `keyword` apparaît comme mot entier dans le titre normalisé. */
function containsWord(normalizedTitle: string, keyword: string): boolean {
  return ` ${normalizedTitle} `.includes(` ${normalizeTitle(keyword)} `);
}

export const mem003: Rule = {
  id: "MEM003",
  severity: "error",
  docs: "A CLAUDE.md file should have sections about commands, architecture and verification.",
  source: {
    kind: "doc",
    url: "https://code.claude.com/docs/en/memory",
    section: "Set up a project CLAUDE.md",
    citation:
      "build and test commands, coding standards, architectural decisions, naming conventions, and common workflows",
    retrievedOn: "2026-12-02",
  },
  check({ file }) {
    const titles = file.headings.map((heading) => normalizeTitle(heading.text));
    const findings: Finding[] = [];
    for (const category of SECTION_KEYWORDS) {
      const present = titles.some((title) => category.keywords.some((keyword) => containsWord(title, keyword)));
      if (present) continue;
      findings.push({
        file: file.path,
        line: 1,
        column: 1,
        ruleId: mem003.id,
        severity: mem003.severity,
        message: `No section about ${category.name}: expected a heading such as ${category.examples.map((example) => `'${example}'`).join(" or ")}.`,
      });
    }
    return findings;
  },
};
