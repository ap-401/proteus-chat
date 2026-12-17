import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  {
    files: ["scripts/**/*.mjs", "backend/**/*.mjs"],
    rules: {
      "no-console": "off",
    },
  },
  globalIgnores([
    "node_modules/**",
    ".next/**",
    "dist/**",
    "build/**",
    "coverage/**",
    "backend/cdk/cdk.out/**",
    "backend/cdk/*.outputs.json",
    "backend/cdk/*.deployment.json",
    "test-results/**",
    "playwright-report/**",
    "*.min.js",
    "next-env.d.ts",
  ]),
]);