/**
 * Point d'entrée public de @claudoscope/core : un cœur pur, sans entrée/sortie
 * (invariant 1). Il reçoit des fichiers en mémoire et retourne des diagnostics.
 */
export type { Finding, Rule, RuleContext, RuleSource, ScanInput, Severity, SourceFile } from "./model.js";
export type { Block, BlockKind, Heading, HeadingDepth, ParsedFile, Position, Range } from "./markdown.js";
export { parseFile } from "./markdown.js";
export { findImports, type ImportKind, type ImportReference } from "./imports.js";
export { printable } from "./printable.js";
export { RULES } from "./rules/index.js";
export { collectImportTargets, compareStrings, scan, sortFindings } from "./scan.js";
export {
  formatJson,
  formatText,
  reachesThreshold,
  SCHEMA_VERSION,
  summarize,
  type Report,
  type Summary,
} from "./report.js";
