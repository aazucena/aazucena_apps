import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/*.test.ts'],
    typecheck: { enabled: true, include: ['**/__tests__/**/*.test-d.ts'] },
  },
});
