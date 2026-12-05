import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['src/**/__tests__/**/*.test.ts', 'scripts/**/__tests__/**/*.test.ts'],
    typecheck: { enabled: true, include: ['**/__tests__/**/*.test-d.ts'] },
  },
});
