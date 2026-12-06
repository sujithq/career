import eslint from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "coverage/**",
      "node_modules/**",
      "playwright-report/**",
      "public/pdfjs/**",
      "test-results/**",
      "vendor/**"
    ]
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      globals: globals.browser
    }
  },
  {
    files: [
      "*.mjs",
      "scripts/**/*.mjs",
      "*.ts",
      "tests/**/*.ts",
      "eslint.config.mjs",
      "playwright.config.ts"
    ],
    languageOptions: {
      globals: globals.node
    }
  },
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error"
    }
  }
);
