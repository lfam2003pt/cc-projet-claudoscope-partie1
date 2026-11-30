import { describe, expect, it } from "vitest";
import { scan } from "../src/index.js";

/** Les faux secrets sont assemblés à l'exécution : aucun ne figure en clair dans le dépôt. */
const fake = (...parts: string[]) => parts.join("");

const SAMPLES: readonly (readonly [string, string])[] = [
  ["Anthropic API key", fake("sk-", "ant-", "api03-", "Ab1".repeat(10))],
  ["OpenAI API key", fake("sk-", "proj-", "Cd2".repeat(10))],
  ["GitHub token", fake("gh", "p_", "Ef3g".repeat(10))],
  ["GitHub fine-grained token", fake("github", "_pat_", "Hi4j".repeat(8))],
  ["GitLab token", fake("gl", "pat-", "Kl5m".repeat(6))],
  ["AWS access key ID", fake("AK", "IA", "QRSTUVWXYZ234567")],
  ["Google API key", fake("AI", "za", "Nn6o".repeat(8), "Pp7")],
  ["Slack token", fake("xo", "xb-", "1234567890-abcdef")],
  ["Stripe live key", fake("sk", "_live_", "Qr8s".repeat(6))],
  ["npm token", fake("np", "m_", "Tu9v".repeat(9))],
  ["Private key", fake("-----BEGIN ", "RSA PRIVATE", " KEY-----")],
];

function sec001(content: string) {
  return scan({ files: [{ path: "CLAUDE.md", content }], existingPaths: [] }).filter(
    (finding) => finding.ruleId === "SEC001",
  );
}

describe("SEC001: clear-text secret", () => {
  it.each(SAMPLES)("detects a %s", (name, secret) => {
    const findings = sec001(`# Setup\n\nexport TOKEN=${secret}\n`);
    expect(findings).toEqual([
      {
        file: "CLAUDE.md",
        line: 3,
        column: 14,
        ruleId: "SEC001",
        severity: "error",
        message: `Clear-text secret (${name}): remove it from the file and revoke it.`,
      },
    ]);
  });

  it.each(SAMPLES)("never copies the value of a %s into the message (invariant 7)", (_name, secret) => {
    const [finding] = sec001(`${secret}\n`);
    expect(finding?.message).not.toContain(secret);
    expect(finding?.message).not.toContain(secret.slice(0, 12));
  });

  it("detects secrets inside code blocks", () => {
    expect(sec001(`\`\`\`sh\nexport GH=${fake("gh", "p_", "Ef3g".repeat(10))}\n\`\`\`\n`)).toHaveLength(1);
  });

  it("ignores placeholders and ordinary text", () => {
    const content = [
      "Set ANTHROPIC_API_KEY=sk-ant-xxx in your shell.",
      "Use ghp_your_token_here as a placeholder.",
      "We use sk-learn-compatible estimators.",
      "Read the private key from .env, never paste it here.",
    ].join("\n");
    expect(sec001(content)).toEqual([]);
  });
});
