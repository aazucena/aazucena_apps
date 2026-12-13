import aazucenaAstroConfig from "@aazucena/config/eslint/astro.js";
import { testFilesConfig } from "@aazucena/config/eslint/base.js";
import type { Linter } from "eslint";

const config: Linter.Config[] = [
  ...(aazucenaAstroConfig as Linter.Config[]),

  // Portfolio-specific overrides
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.astro"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/no-empty-object-type": "off",
      "@typescript-eslint/no-non-null-asserted-optional-chain": "off",
      "@typescript-eslint/no-unnecessary-type-constraint": "off",
      "@typescript-eslint/prefer-namespace-keyword": "off",
    },
  },
  {
    // Fixture paths here are constants inside e2e/, and the fake server's console
    // lines are its miss log by design.
    files: ["e2e/support/fake-strapi.ts", "e2e/__tests__/**/*.ts"],
    rules: {
      "security/detect-non-literal-fs-filename": "off",
      "no-console": "off",
    },
  },
  {
    ignores: [
      "dist/",
      ".astro/",
      "node_modules/",
      ".vercel/",
      "**/.vercel/",
      ".shots/",
    ],
  },
  testFilesConfig,
];

export default config;
