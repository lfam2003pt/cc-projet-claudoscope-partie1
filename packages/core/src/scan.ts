import { findImports } from "./imports.js";
import { parseFile } from "./markdown.js";
import type { Finding, Rule, ScanInput, SourceFile } from "./model.js";
import { RULES } from "./rules/index.js";

/** Comparaison par code de caractère, indépendante de la locale (invariant 5). */
export function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Tri stable : fichier, ligne, colonne, règle. */
export function sortFindings(findings: readonly Finding[]): Finding[] {
  return findings.toSorted(
    (a, b) =>
      compareStrings(a.file, b.file) ||
      a.line - b.line ||
      a.column - b.column ||
      compareStrings(a.ruleId, b.ruleId),
  );
}

export function scan(input: ScanInput, rules: readonly Rule[] = RULES): Finding[] {
  const existingPaths = new Set(input.existingPaths);
  const findings = input.files.flatMap((file) => {
    const parsed = parseFile(file);
    return rules.flatMap((rule) => rule.check({ file: parsed, existingPaths }));
  });
  return sortFindings(findings);
}

/**
 * Cibles d'import relatives à vérifier sur le disque. La surface les teste, puis
 * transmet celles qui existent dans `ScanInput.existingPaths`.
 */
export function collectImportTargets(files: readonly SourceFile[]): string[] {
  const targets = new Set<string>();
  for (const file of files) {
    for (const reference of findImports(parseFile(file))) {
      if (reference.target !== undefined) targets.add(reference.target);
    }
  }
  return [...targets].toSorted(compareStrings);
}
