// ESLint configuration for Purge_Lab.html, the build and server scripts and the tests. Rules follow the Google JavaScript style guide and the
// SmartFlow conventions: line length 100 (as in its ruff.toml), every function documented with
// JSDoc, everything in English. Formatting is left to Prettier. The two third-party libraries in
// the page are <script> blocks without a type attribute and are not checked; our code is in
// <script type="text/javascript"> blocks.
import js from "@eslint/js";
import html from "eslint-plugin-html";
import jsdoc from "eslint-plugin-jsdoc";
import globals from "globals";

// Rules shared by the page and the build and server scripts.
const RULES = {
  ...js.configs.recommended.rules,
  ...jsdoc.configs["flat/recommended"].rules,
  // Google style
  "no-var": "error",
  "prefer-const": "error",
  eqeqeq: ["error", "always", { null: "ignore" }],
  "no-empty": ["error", { allowEmptyCatch: true }],
  // functions used before the block that defines them are declared with /* global */
  "no-redeclare": ["error", { builtinGlobals: false }],
  camelcase: ["error", { properties: "never" }],
  "max-len": [
    "error",
    {
      code: 100,
      ignoreUrls: true,
      ignoreStrings: true,
      ignoreTemplateLiterals: true,
      ignoreRegExpLiterals: true,
    },
  ],
  "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
  // every function explained
  "jsdoc/require-jsdoc": ["error", { require: { FunctionDeclaration: true } }],
  "jsdoc/require-description": "error",
  "jsdoc/require-param-description": "error",
  "jsdoc/require-returns-description": "error",
  "jsdoc/no-undefined-types": "off",
  "jsdoc/tag-lines": ["error", "any", { startLines: 1 }],
};

export default [
  { ignores: ["node_modules/", "dist/", ".wrangler/"] },
  {
    files: ["**/*.html"],
    plugins: { html, jsdoc },
    settings: { "html/ignore-tags-without-type": true },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser, Chart: "readonly", katex: "readonly" },
    },
    rules: RULES,
  },
  {
    // build scripts and tests (Node) and Cloudflare Worker (server): ES modules
    files: ["scripts/**/*.js", "server/**/*.js", "test/**/*.js"],
    plugins: { jsdoc },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.node, ...globals.serviceworker },
    },
    rules: RULES,
  },
];
