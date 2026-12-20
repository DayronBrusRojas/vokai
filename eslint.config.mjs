import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    ".next/**",
    ".private/**",
    "evals/results/local/**",
    "data/local/**",
    "next-env.d.ts",
    "generated-media/**",
  ]),
]);
