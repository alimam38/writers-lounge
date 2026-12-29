// Minimal JavaScript gate: only undefined names and unused variables, as errors. No style rules.
// Run with `npm run lint:js` (CONTRIBUTING.md, rule 5). ESLint 10 tracks JSX references itself, so no React plugin.
import globals from "globals";

// The editor pages carry `eslint-disable-next-line react-hooks/exhaustive-deps` comments from an earlier Next lint
// setup. ESLint errors on a comment that names a rule it does not know, so this stub declares the rule (it reports
// nothing) and keeps those comments meaningful for anyone who later adds the real react-hooks plugin.
const reactHooksStub = {
  meta: { name: "react-hooks-stub" },
  rules: { "exhaustive-deps": { meta: { type: "problem", schema: [] }, create: () => ({}) } },
};

export default [
  { ignores: ["out/**", ".next/**", "node_modules/**"] },
  {
    files: ["app/**/*.{js,jsx,mjs}", "mcp/**/*.mjs", "scripts/**/*.mjs"],
    plugins: { "react-hooks": reactHooksStub },
    // Off: the stub never reports, so every react-hooks comment would otherwise count as an unused directive.
    linterOptions: { reportUnusedDisableDirectives: "off" },
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "no-undef": "error",
      // ignoreRestSiblings: `const { field: _x, ...rest } = obj` is how this code drops a field; that is not dead code.
      "no-unused-vars": ["error", { ignoreRestSiblings: true }],
    },
  },
];
