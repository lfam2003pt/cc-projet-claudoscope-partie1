import type { Finding, Rule } from "../model.js";

interface SecretFormat {
  readonly name: string;
  /** Expression globale ; elle ne vise que des préfixes distinctifs, pour limiter les faux positifs. */
  readonly pattern: RegExp;
}

/** Liste fixe de formats de jetons connus (design doc, section 3.5). */
export const SECRET_FORMATS: readonly SecretFormat[] = [
  { name: "Anthropic API key", pattern: /\bsk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{20,}/g },
  { name: "OpenAI API key", pattern: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}|\bsk-[A-Za-z0-9]{48}\b/g },
  { name: "GitHub token", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { name: "GitHub fine-grained token", pattern: /\bgithub_pat_[A-Za-z0-9_]{22,}/g },
  { name: "GitLab token", pattern: /\bglpat-[A-Za-z0-9_-]{20,}/g },
  { name: "AWS access key ID", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g },
  { name: "Slack token", pattern: /\bxox[abposr]-[A-Za-z0-9-]{10,}/g },
  { name: "Stripe live key", pattern: /\b[rs]k_live_[A-Za-z0-9]{20,}/g },
  { name: "npm token", pattern: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { name: "Private key", pattern: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/g },
];

export const sec001: Rule = {
  id: "SEC001",
  severity: "error",
  docs: "A CLAUDE.md file must not contain a clear-text secret.",
  source: {
    kind: "security",
    justification:
      "The documentation does not cover secrets, but a project CLAUDE.md is versioned and shared with every contributor and every agent session.",
  },
  check({ file }) {
    // Tout le contenu est analysé, blocs de code compris : un secret y fuit tout autant.
    const findings: Finding[] = [];
    for (const format of SECRET_FORMATS) {
      for (const match of file.content.matchAll(format.pattern)) {
        const { line, column } = file.positionAt(match.index);
        findings.push({
          file: file.path,
          line,
          column,
          ruleId: sec001.id,
          severity: sec001.severity,
          // Invariant 7 : le message ne recopie jamais la valeur.
          message: `Clear-text secret (${format.name}): remove it from the file and revoke it.`,
        });
      }
    }
    return findings;
  },
};
