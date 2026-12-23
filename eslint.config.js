import js from "@eslint/js";
import globals from "globals";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import prettierConfig from "eslint-config-prettier/flat";

export default [
  {
    ignores: [
      "**/node_modules/**",
      ".kilo/**",
      "playwright-lab/**",
      "app/tests/e2e/test-results/**",
      "app/tests/e2e/playwright-report/**",
    ],
  },
  js.configs.recommended,
  {
    files: [
      "eslint.config.js",
      "app/server/**/*.js",
      "app/tests/**/*.{js,mjs}",
      "tools/**/*.mjs",
      "app/client/vite.config.js",
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["app/client/src/**/*.{js,jsx}"],
    plugins: { react, "react-hooks": reactHooks },
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    settings: { react: { version: "detect" } },
    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
    },
  },
  prettierConfig,
];
