import { afterEach, describe, expect, it, vi } from 'vitest';
import { isValidSession } from '../session';

afterEach(() => vi.unstubAllEnvs());

describe('isValidSession', () => {
  it('is false when ADMIN_SECRET is unset, even for an empty cookie', () => {
    vi.stubEnv('ADMIN_SECRET', '');
    expect(isValidSession('')).toBe(false);
    expect(isValidSession(undefined)).toBe(false);
  });

  it('is true only for the exact secret', () => {
    vi.stubEnv('ADMIN_SECRET', 'test-admin-secret');
    expect(isValidSession('test-admin-secret')).toBe(true);
    expect(isValidSession('test-admin-secreT')).toBe(false);
    expect(isValidSession('short')).toBe(false);
    expect(isValidSession(undefined)).toBe(false);
  });
});
