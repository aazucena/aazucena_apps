import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^~\//, replacement: `${src}/` },
      { find: /^@\//, replacement: `${src}/` },
    ],
  },
  test: {
    environment: "node",
    include: [
      "src/**/__tests__/**/*.test.{ts,tsx}",
      "e2e/__tests__/**/*.test.ts",
    ],
    env: { AI_GATEWAY_API_KEY: "" },
    setupFiles: ["src/__tests__/setup/no-network.ts"],
  },
});
