import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));

// Owner-run only (`pnpm --filter portfolio ai:live`). It calls the real gateway
// and bills, so it never loads the no-network guard and is not part of `test`,
// turbo or CI. No .env file is read: export AI_GATEWAY_API_KEY yourself.
export default defineConfig({
  resolve: {
    alias: [
      { find: "astro:env/server", replacement: `${src}/__live__/astro-env.ts` },
      { find: /^~\//, replacement: `${src}/` },
      { find: /^@\//, replacement: `${src}/` },
    ],
  },
  test: {
    environment: "node",
    include: ["src/__live__/**/*.live.ts"],
    testTimeout: 120_000,
  },
});
