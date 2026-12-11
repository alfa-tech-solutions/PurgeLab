# Purge Lab: notes for Claude

Purge Lab is a single-file web app (`Purge_Lab.html`) that computes the purge time of a
multiphase flowline aligned to a test separator. Read this file before changing anything.

## Where things are

- `Purge_Lab.html`: the whole app. The engine is a set of blocks (`PurgeLab.units`, `pvt`,
  `friction`, `holdup`, `hydraulics`, `choke`, `transport`, `model`, then `PurgeLab.engine`);
  the interface blocks follow. See the README, section Development.
- `src/`: every JavaScript file outside the page. `src/scripts/build.js` builds the hosted
  version from `Purge_Lab.html` into `dist/` (engine module for the server, page without the
  engine); `src/server/worker.js` is the server (Cloudflare Worker); `src/test/` holds the tests;
  `src/scripts/docs-pdf.js` makes the PDF of the technical reference.
  Never edit `dist/`. The interface calls the engine only through `Eng`, whose calls return
  promises, so the same interface works offline and hosted.
- `docs/technical-reference.md`: every equation of the engine, numbered by section, with the
  numerical methods. Appendix B maps each equation to the function that implements it, and
  Section 13 gives the source of each equation (reference key, equation and page) and every
  difference between the code and the source.
- `references/`: the PDFs of the cited papers and books, named as in `references/README.md`.
  They are local only (not in git). `references/README.md` lists each key, file and, for the
  books, the chapters and PDF pages that matter.

## Using the references

- Before writing or changing an equation, find its source in Section 13 of the technical
  reference and read the original in `references/` (the PDF pages given there). Do not take
  equations from memory.
- The books are large: read only the PDF pages listed in `references/README.md`. For scanned
  PDFs, `pdftotext` may return nothing; read the page as an image instead.
- When a new equation is added, add its reference to `references/README.md`, Section 12 and
  Section 13 of the technical reference, and Appendix C, with the equation and page number.
- When the code differs from the source (a coefficient, a limit, a simplification), say so in
  Section 13.2 and in the code comment.

## Decisions to keep

- Friction: laminar `64/Re` up to Re = 2300, linear blend to Haaland at Re = 4000
  (`RE_LAMINAR`, `RE_TURBULENT`). Do not remove the blend.
- Beggs & Brill inclination factor uses 0.333, not 1/3.
- The engine works in SI; field units appear only inside the correlations, converted at the call.

## Code standards

- Everything in the repository (code, comments, docs, commit messages) is in English.
- Google JavaScript style, JSDoc on every function, line length 100. ESLint and Prettier enforce
  it: run `npm run fix` and then `npm run ci` before every commit.
- Every equation in the code carries a comment with the technical-reference equation number and
  the source, e.g. `// Eq. 5.38; BB73 Table 1, p. 613`.
- Run `npm run ci` (engine tests included) and `npm run test:ui` before every commit. Only the
  reference cases a change is meant to affect may move; then regenerate
  `src/test/data/reference.json` with `src/scripts/make-reference.js` and say which cases moved
  and why. A new feature or fix comes with a test in `src/test/`.

## Workflow

- Issue `[PURGE-n] ...` (n is our own sequential counter, not the GitHub number) → branch
  `fb-` + the issue title in lower case with hyphens (e.g. `fb-purge-n-add-something`) →
  commits (the hook adds `[PURGE-n]: `) → pull request with `Closes #<GitHub issue number>` →
  green check → merge.
- Issue and pull request descriptions follow "Writing issues and pull requests" in
  `CONTRIBUTING.md`. Write each paragraph on a single line: GitHub keeps manual line breaks.
- Never commit to `main`. Do not push, open pull requests or merge unless asked: the developer
  does these steps himself.
- Update `docs/technical-reference.md` in the same pull request as any change to the equations,
  then run `npm run docs:pdf` and commit the PDF, `docs/technical-reference.pdf.json` and
  `Purge_Lab.html` with it (the page carries the PDF for its Download PDF button): `npm run ci`
  fails when the PDF was made from another version of the Markdown, or when the page carries
  another PDF.
