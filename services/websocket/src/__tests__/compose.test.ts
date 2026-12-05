import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const compose = readFileSync(join(__dirname, '..', '..', 'compose.yml'), 'utf8');

describe('local compose', () => {
  it('never sets a secret in environment, which would override the root env_file', () => {
    // Even `- WS_INTERNAL_SECRET=${WS_INTERNAL_SECRET:-}` beats apps/cms/.env with ''.
    expect(compose).not.toMatch(/^\s*-?\s*WS_(INTERNAL|TOKEN)_SECRET\b/m);
  });

  it('reads the secrets from an optional env file and runs in development mode', () => {
    expect(compose).toMatch(/env_file:\s*\n\s*- path: \.env\s*\n\s*required: false/);
    expect(compose).toMatch(/- WS_ENV=\$\{WS_ENV:-development\}/);
  });
});
