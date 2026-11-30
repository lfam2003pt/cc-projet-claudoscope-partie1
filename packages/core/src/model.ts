import type { ParsedFile } from "./markdown.js";

export type Severity = "error" | "warn";

/** Un fichier lu par la surface. `path` est relatif à la racine analysée, avec des `/`. */
export interface SourceFile {
  readonly path: string;
  readonly content: string;
}

/** Contrat d'entrée du core (design doc, section 3.3). */
export interface ScanInput {
  readonly files: readonly SourceFile[];
  /** Cibles d'import relatives dont la surface a vérifié l'existence (chemins normalisés). */
  readonly existingPaths: readonly string[];
}

export interface Finding {
  readonly file: string;
  /** Ligne et colonne commencent à 1. */
  readonly line: number;
  readonly column: number;
  readonly ruleId: string;
  readonly severity: Severity;
  readonly message: string;
}

/** Invariant 3 : une règle cite la doc officielle, ou justifie une règle de sécurité. */
export type RuleSource =
  | {
      readonly kind: "doc";
      readonly url: string;
      readonly section: string;
      readonly citation: string;
      /** Date de relevé de la citation (AAAA-MM-JJ). */
      readonly retrievedOn: string;
    }
  | {
      readonly kind: "security";
      readonly justification: string;
    };

export interface RuleContext {
  readonly file: ParsedFile;
  readonly existingPaths: ReadonlySet<string>;
}

export interface Rule {
  /** Identifiant stable, jamais réutilisé (invariant 6). */
  readonly id: string;
  readonly severity: Severity;
  /** Une ligne de documentation. */
  readonly docs: string;
  readonly source: RuleSource;
  check(context: RuleContext): Finding[];
}
