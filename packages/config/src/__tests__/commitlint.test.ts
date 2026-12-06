import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const bin = resolve(repoRoot, 'node_modules/.bin/commitlint');
const config = resolve(repoRoot, 'commitlint.config.mjs');

function lint(message: string): { code: number; output: string } {
  try {
    const out = execFileSync(bin, ['--config', config], {
      input: message,
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    return { code: 0, output: out };
  } catch (error) {
    const e = error as { status?: number; stdout?: string; stderr?: string };
    return { code: e.status ?? 1, output: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

describe('commitlint config', () => {
  it('accepts an emoji conventional commit', () => {
    expect(lint('✨ feat(api): add a thing').code).toBe(0);
  });

  it('rejects an AI co-author and names the rule', () => {
    const result = lint(
      '✨ feat(api): add a thing\n\nBody.\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>',
    );
    expect(result.code).not.toBe(0);
    expect(result.output).toContain('no-ai-attribution');
  });

  it('rejects a session line', () => {
    const result = lint(
      '✨ feat(api): add a thing\n\nClaude-Session: https://claude.ai/code/session_x',
    );
    expect(result.code).not.toBe(0);
  });

  it('rejects a robot footer', () => {
    const result = lint(
      '✨ feat(api): add a thing\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)',
    );
    expect(result.code).not.toBe(0);
  });

  it('allows a human co-author', () => {
    const result = lint('✨ feat(api): add a thing\n\nCo-Authored-By: Jane Doe <jane@example.com>');
    expect(result.code).toBe(0);
  });

  it('allows a model name in the subject', () => {
    expect(lint('✨ feat(api): add the gpt-5 pricing table').code).toBe(0);
  });

  it('allows a body line that mentions a model', () => {
    const result = lint('✨ feat(api): add a thing\n\nRin is built with Claude via the AI SDK');
    expect(result.code).toBe(0);
  });
});
