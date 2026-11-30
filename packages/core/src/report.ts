import type { Finding, Severity } from "./model.js";
import { compareStrings, sortFindings } from "./scan.js";

/** Invariant 8 : tout changement incompatible du JSON incrémente cette valeur. */
export const SCHEMA_VERSION = 1;

export interface Report {
  /** Fichiers analysés, relatifs à la racine. */
  readonly files: readonly string[];
  readonly findings: readonly Finding[];
}

export interface Summary {
  readonly errors: number;
  readonly warnings: number;
}

const SEVERITY_RANK: Readonly<Record<Severity, number>> = { warn: 1, error: 2 };

export function summarize(findings: readonly Finding[]): Summary {
  const errors = findings.filter((finding) => finding.severity === "error").length;
  return { errors, warnings: findings.length - errors };
}

/** Vrai si au moins un diagnostic atteint le seuil `--fail-on`. */
export function reachesThreshold(findings: readonly Finding[], failOn: Severity): boolean {
  return findings.some((finding) => SEVERITY_RANK[finding.severity] >= SEVERITY_RANK[failOn]);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function formatText(report: Report): string {
  const lines = sortFindings(report.findings).map(
    (finding) =>
      `${finding.file}:${finding.line}:${finding.column}  ${finding.severity.padEnd(5)}  ${finding.ruleId}  ${finding.message}`,
  );
  const { errors, warnings } = summarize(report.findings);
  if (lines.length > 0) lines.push("");
  lines.push(
    `${plural(report.findings.length, "problem")} (${plural(errors, "error")}, ${plural(warnings, "warning")}) in ${plural(report.files.length, "file")}`,
  );
  return `${lines.join("\n")}\n`;
}

export function formatJson(report: Report): string {
  const document = {
    schemaVersion: SCHEMA_VERSION,
    files: report.files.toSorted(compareStrings),
    findings: sortFindings(report.findings).map((finding) => ({
      file: finding.file,
      line: finding.line,
      column: finding.column,
      ruleId: finding.ruleId,
      severity: finding.severity,
      message: finding.message,
    })),
    summary: summarize(report.findings),
  };
  return `${JSON.stringify(document, null, 2)}\n`;
}
