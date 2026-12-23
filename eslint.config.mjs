import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: [".claude/", "**/*.d.ts"] },
  js.configs.recommended,
  { rules: { "no-empty": ["error", { allowEmptyCatch: true }] } },
  { files: ["**/*.mjs"], languageOptions: { globals: globals.node } },
  // These run inside Herdr, not Node or a browser.
  { files: ["mods/**/*.js"], languageOptions: { globals: { window: "readonly", console: "readonly" } } },
];
