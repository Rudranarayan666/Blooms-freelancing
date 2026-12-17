import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "dist-backend/**",
    "build/**",
    ".agents/**",
    ".freebuff/**",
    "Website/**",
    "Website-*/**",
    "next-env.d.ts",
    "hash-password.js",
  ]),
]);

export default eslintConfig;
