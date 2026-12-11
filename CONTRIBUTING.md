# Contributing to Purge Lab

## Getting started

Requires [Node.js](https://nodejs.org) 20 or later and [pre-commit](https://pre-commit.com)
(`pip install pre-commit`).

```sh
npm install      # install ESLint and Prettier
npm run setup    # install git hooks (once, after cloning)
```

See the [README](README.md#development) for how the code is organized.

## Issues and tickets

- Every piece of work starts with an issue on GitHub (**Issues → New issue**, template **Task** or
  **Bug**). The template opens a single text box: write the title and paste the description.
- The ticket id is `PURGE-n`, where n is our own sequential counter (`PURGE-1`, `PURGE-2`, ...),
  not the GitHub number: GitHub numbers issues and pull requests together, so they skip. Put
  the id in the issue title, e.g. `[PURGE-12] Add gas lift`. This plays the role of `SMART-XXX`
  in SmartFlow.

## Branching and commits

- No direct commits to `main`; a pre-commit hook rejects them. Work on a feature branch and open a
  pull request into `main`.
- Name your branch `fb-` plus the issue title in lower case with hyphens: `[PURGE-12] Add gas
lift` becomes `fb-purge-12-add-gas-lift`. The
  commit-msg hook installed by `npm run setup` reads it from the branch name and prefixes your
  commit message with `[PURGE-12]:` automatically; no need to type it yourself.
- Write commit messages in English, in the imperative (e.g. `Add Gilbert choke calibration`).
- In the pull request, write `Closes #<GitHub issue number>` so merging it closes the issue.
- To release, bump `version` in `package.json` in the same pull request.

## Writing issues and pull requests

Descriptions are Markdown, easy to scan rather than long prose. Write each paragraph on one line
(GitHub keeps manual line breaks) and use headings, lists and tables.

- **Issue**: a one-sentence summary, then `### Behaviour` with what changes for the user (lists or
  a table).
- **Pull request**: `## Summary` (one sentence), `## Changes` (a table of the files or functions
  changed and what changed in each), `## Tests` (what was run and the results), then
  `Closes #<GitHub issue number>`.

## Before opening a PR

```sh
npm run ci
```

This runs ESLint (lint), Prettier (formatting), the build and the engine tests. The git hooks
also run Ruff on the Python helper scripts in `scripts/`.

Individually:

```sh
npm run fix      # auto-fix lint issues and format code
npm run check    # lint and formatting checks
npm test         # engine tests: reference results and solver checks
npm run test:ui  # page tests in a headless browser (once: npx playwright install chromium)
npm run docs:pdf # remakes docs/technical-reference.pdf after the Markdown changes
```

A change that moves the reference results on purpose regenerates them with
`node src/scripts/make-reference.js` and lists in the pull request the cases that moved and why. A
new feature comes with its test in `src/test/` (see "Tests" in the README). Every JavaScript file
outside the page lives in `src/`; `eslint.config.js` stays at the root, where ESLint looks for its
configuration.

## Dependencies

- Add development tools with `npm install --save-dev <pkg>`. Commit both `package.json` and
  `package-lock.json`.
- **`package-lock.json` merge conflicts:** don't edit the lock by hand. Resolve `package.json`
  first, take either side of the lock (`git checkout --theirs package-lock.json`), then run
  `npm install` and commit the result.
- The page itself has no dependencies to install: Chart.js and the technical reference PDF are
  embedded in `Purge_Lab.html` so it works offline. Do not edit those two blocks: the PDF block
  is written by `npm run docs:pdf`.

## Code style

- Formatting and linting are handled by [ESLint](https://eslint.org) and
  [Prettier](https://prettier.io) (`npm run fix`), the JavaScript equivalents of Ruff. Don't
  hand-format.
- Line length 100, as in SmartFlow. Indentation is 2 spaces, the JavaScript standard (Google
  JavaScript style), where Python uses 4.
- Everything in English: code, comments, interface text and commit messages.
- Every function has a JSDoc comment (Google style): what it does, each parameter with its unit,
  and what it returns. ESLint fails if one is missing.
- Keep the calculation engine free of page code (no `document` or `window`).

## CI checks

Pull requests run [`checks-and-linters.yml`](.github/workflows/checks-and-linters.yml): lint and
formatting checks on the whole repository, the engine tests and the page tests. They are
reproducible locally with `npm run ci` and `npm run test:ui`.

## References

The papers and books cited in the technical reference go in `references/`, named as in
[`references/README.md`](references/README.md). They are kept out of git (copyright and file size):
copy them from the shared folder after cloning. [`CLAUDE.md`](CLAUDE.md) tells Claude Code to read
the original source before writing or changing an equation.
