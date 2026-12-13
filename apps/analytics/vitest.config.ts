import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // matches tsconfig.json "@/*": ["./src/*"]
  resolve: { alias: { '@': resolve(__dirname, 'src') } },
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts', 'e2e/**/__tests__/**/*.test.ts'],
  },
});
