import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface SecretHit {
  file: string;
  line: number;
  pattern: string;
}

/** Each pattern has a name; a hit reports the name, never the matched text. */
export const SECRET_PATTERNS: readonly { name: string; regex: RegExp }[] = [
  { name: 'sk- API key', regex: /\bsk-[A-Za-z0-9_-]{20,}/ },
  { name: 'AWS access key id', regex: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/ },
  { name: 'GitHub token', regex: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/ },
  { name: 'Slack token', regex: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: 'Stripe live key', regex: /\b[rsp]k_live_[A-Za-z0-9]{16,}/ },
  { name: 'private key block', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  // user:pass@host in a URL; ${VAR} and <placeholder> credentials are not literals.
  {
    name: 'URL with credentials',
    regex: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"$<{]+:[^\s/@'"$<{}]{3,}@[^\s/'"]+/i,
  },
  // Mainly guards .env* and config docs; .sql and .sh under services/clickhouse stay covered by
  // services/clickhouse/tests/no-committed-secrets.test.sh.
  // Same rule as services/clickhouse/tests/no-committed-secrets.test.sh
  { name: 'literal password in IDENTIFIED BY', regex: /IDENTIFIED[^;]*BY\s*'/ },
];

/**
 * Placeholder values that match a pattern on purpose. A line holding one of
 * these is skipped. Keep it short and exact.
 */
export const PLACEHOLDER_ALLOWLIST: readonly string[] = [
  'test-key', // fake key used by unit tests
  'changeme', // documented placeholder in example configs
  'user:password@', // placeholder in connection-string docs
  'user:pass@', // placeholder in connection-string docs
  'username:password@', // placeholder in connection-string docs
];

/**
 * A hit is a placeholder only when the matched text itself is one. For a URL the
 * credentials part (`user:pass@`) is compared, so a placeholder elsewhere on the
 * line, or inside a longer real value, never hides a secret.
 */
function isPlaceholder(pattern: string, matched: string): boolean {
  const subject =
    pattern === 'URL with credentials'
      ? matched.slice(matched.indexOf('://') + 3, matched.indexOf('@') + 1)
      : matched;
  return PLACEHOLDER_ALLOWLIST.includes(subject);
}

/** Scans `files` (paths relative to `root`) and reports `{ file, line, pattern }` per hit. */
export function findSecrets(files: string[], root: string): SecretHit[] {
  const hits: SecretHit[] = [];
  for (const file of files) {
    let text: string;
    try {
      text = readFileSync(join(root, file), 'utf8');
    } catch {
      continue; // listed but deleted in the working tree
    }
    text.split('\n').forEach((content, index) => {
      for (const { name, regex } of SECRET_PATTERNS) {
        const global = new RegExp(
          regex.source,
          regex.flags.includes('g') ? regex.flags : `${regex.flags}g`,
        );
        for (const match of content.matchAll(global)) {
          if (!isPlaceholder(name, match[0])) hits.push({ file, line: index + 1, pattern: name });
        }
      }
    });
  }
  return hits;
}
