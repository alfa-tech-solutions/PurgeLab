# Test Separator Purge Lab

Estimates how long a multiphase flowline takes to flush the previous fluid after a well is aligned
to the test separator, so the well test starts only when the separator sees fluid from the new
well.

## Quick start

1. Download `Purge_Lab.html`.
2. Open it in any modern browser (Chrome, Edge, Firefox, Safari) by double-clicking it.

That is all: one self-contained file, no installation, no server, and no internet connection
needed. It can be shared by e-mail or chat and opened on a phone.

## What it does

- **Purge time** until the separator outlet reaches the chosen fraction of new fluid (95 % by
  default), with liquid transit, gas transit and separator washout shown separately.
- **Stabilization criterion** as an alternative: the purge ends when the measured BSW and GOR are
  within a tolerance of the new well's values, given the old fluid's BSW and GOR.
- **Model range**: the purge time with every combination of 3 holdup models and 3 PVT correlations.
- **Boundary conditions**, chosen in the Well test tab: A, rate and separator pressure known (the
  bean size is calculated); B, choke bean known (the rate is calculated); C, rate and wellhead
  pressure known with no choke (the pressure arriving at the separator is calculated). The inputs
  a case calculates are locked and show the calculated value. The choke uses the Sachdeva or
  Gilbert model, with the line pressure measured or calculated, and calibration of the discharge
  coefficient from a measured test.
- **Checks**: rate against the maximum, flow pattern, choke, terrain slugging and liquid loading,
  each with a short explanation.
- **Studies**: sensitivity sweep of any input, comparison of models and correlations, and saved
  scenarios.
- **Pipe sections**: the line can change diameter, material and roughness along its length;
  choosing a material sets its typical roughness (Moody, 1944).
- **Elevation profile**: drag points on the chart, type them, or paste one or two columns from
  Excel.
- **Outputs**: animated schematic of the line and separator, with the pressures and temperatures
  at both ends (Pwh, Twh, Plim, Psep, Tsep) and the choke data (bean, pressure drop, critical or
  subcritical flow, model) marked as input, calculated or measured, charts of new-fluid fraction,
  meter readings, pressure and holdup along the line, plain-text summary, one-page report (print
  or PDF), and case files (`.json`) that can be opened again later.
- **Technical reference**: the **Download PDF** button at the bottom of the page gives the full
  technical reference as a PDF, offline too.
- **Units**: metric (Sm³/d, barg, °C), field (bbl/d, psig, °F), or chosen per quantity under
  **Custom** (for example kgf/cm², kPa, K, MMscf/d). Every length and distance (pipe length,
  profile, charts) uses the same unit.

## Model

The full description of every equation and numerical method, numbered so the code can cite
them, is in [docs/technical-reference.md](docs/technical-reference.md) (also as a PDF,
[docs/technical-reference.pdf](docs/technical-reference.pdf), which the page carries for its
**Download PDF** button). In short:

| Part             | Model                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| PVT (black oil)  | Standing, Vasquez & Beggs or Glasø; DAK Z factor with Sutton pseudo-criticals; Beggs & Robinson oil and Lee, Gonzalez & Eakin gas viscosity |
| Holdup           | Flow-pattern model (Taitel & Dukler, Barnea, Taitel & Barnea), drift-flux (Bendiksen) or Beggs & Brill (optional Payne correction)          |
| Pressure profile | Steady state, marched along the line in segments                                                                                            |
| Friction         | Laminar 64/Re up to Re 2300, Haaland from Re 4000, linear blend in between                                                                  |
| Choke            | Sachdeva et al. (critical and subcritical) or Gilbert (critical)                                                                            |
| Transport        | Front transit time with Taylor dispersion, then tanks-in-series separator washout                                                           |

**Scope.** This is a screening tool for planning well tests. Check critical operations against a
transient simulation (OLGA, ALFAsim) and the operator's procedures.

## Repository layout

```
Purge_Lab.html      the application, complete and offline (the only file users need), and the
                    source of the hosted version
src/                every JavaScript file of the repository, outside the page:
  scripts/build.js            builds the hosted version into dist/ (engine for the server, page
                              without it)
  scripts/make-reference.js   recomputes the expected results of the tests (intended changes only)
  scripts/docs-pdf.js         makes the PDF of the technical reference (npm run docs:pdf)
  server/worker.js            the server (Cloudflare Worker): serves the page and runs the engine
                              at /api
  test/                       automated tests: engine (npm test) and page in a browser
                              (npm run test:ui)
wrangler.toml       Cloudflare settings of the server
case_study/         case files (.json) of the examples, opened with Open case; new studies go here
README.md           this file
docs/technical-reference.md   every equation and numerical method, numbered (the source)
docs/technical-reference.pdf  the same, as a PDF made by src/scripts/docs-pdf.js
                              (npm run docs:pdf), which also puts it in Purge_Lab.html for the
                              Download PDF button
references/README.md          index of the cited papers and books (PDFs kept locally)
CLAUDE.md           instructions for Claude Code working in this repository
eslint.config.js    lint rules for the JavaScript in the page
.prettierrc.json    formatting rules
package.json        development tools (ESLint, Prettier, Wrangler) and the commands
CONTRIBUTING.md     how to contribute: branches, commits, checks
package-lock.json   exact versions of those tools (generated by npm, not edited)
.gitignore          files Git does not upload (node_modules and system files)
.pre-commit-config.yaml   git hooks that run the checks before each commit
.github/            CI checks (workflows), issue and pull request templates
scripts/giticket.py commit-msg hook: adds [PURGE-12]: to commit messages
.ruff.toml          Ruff settings for the Python script, as in SmartFlow
```

### Inside `Purge_Lab.html`

The file is organized top to bottom, and a comment at its top describes the layout:

1. `<head>`: page style (CSS).
2. `<body>`: the page structure (status bar, inputs panel, results, charts, technical reference,
   report).
3. The technical reference PDF, in base64, written by `npm run docs:pdf`, and Chart.js 4.4.1 (MIT
   License, unmodified). Do not edit these blocks.
4. Calculation engine, one `<script>` block per module, in the order of the calculation:
   `units`, `pvt`, `friction`, `holdup`, `hydraulics`, `choke`, `transport`, `model`. Each block
   adds a namespace to `PurgeLab` (for example `PurgeLab.pvt`), and the last one gathers the public
   functions in `PurgeLab.engine`.
5. Interface, one block per area: `format`, `inputs`, `results`, `charts`, `studies`, `schematic`,
   `profile`, `player`, `output`, and `start`, which connects the controls and loads the page.
   The interface reaches the engine only through `Eng` (block `format`): in the offline page it
   calls `PurgeLab.engine`; in the hosted page, which has no engine, it sends the cases to the
   server.

The engine works in SI units. Inputs are rates in Sm³/d, pressures in barg, temperatures in °C,
lengths in m and diameter in inches.

## Development

Edit `Purge_Lab.html` directly in any editor and reload the page in the browser to see the change.
It is the only source: the hosted version is built from it.

### Hosted version (engine on the server)

The hosted version keeps the engine on the server, so users only receive the interface. It is
built from `Purge_Lab.html`:

```sh
npm run build    # writes dist/worker/engine.js and dist/web/index.html
npm run dev      # builds and runs the server locally at http://localhost:8787
```

`npm run dev` runs the same server as Cloudflare, on your computer, with no account. The results
must match the offline page.

### Code style

- Google JavaScript style, everything in English.
- Every function has a JSDoc comment: what it does, each parameter (with its unit), and what it
  returns.
- Line length 100.
- Checked with [ESLint](https://eslint.org) and formatted with [Prettier](https://prettier.io),
  which play for this page the role Ruff plays for Python code.

### Running the checks

Requires [Node.js](https://nodejs.org) 20 or later.

```bash
npm install                       # once, installs the tools
npx playwright install chromium   # once, the browser for the page tests
npm run check    # checks the code and the formatting
npm run fix      # fixes what can be fixed automatically
npm test         # engine tests
npm run test:ui  # page tests, in a headless browser
npm run docs:pdf # makes docs/technical-reference.pdf from the Markdown and puts it in the page
npm run ci       # check + engine tests + PDF in step with the Markdown and the page
```

`npm run ci` and `npm run test:ui` must finish without errors; GitHub runs both on every push and
pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) for branches, commits and the git hooks.

### Tests

- **Engine** (`src/test/engine*.test.js`, `npm test`). The engine of the page is built as a module
  (`dist/worker/engine.js`) and run in Node with its built-in test runner. Two kinds of tests:
  - _Reference results._ `src/test/data/reference.json` holds 76 cases (oil, liquid and gas wells,
    dry gas, every holdup model and PVT correlation, choke modes, boundary conditions A, B and C,
    emulsion, profiles, purge criteria, the examples of the page and 40 random cases), 27 PVT
    points and 100 flow-pattern points, each with its stored results (purge time, transit times,
    inventory, pressures, bean, maximum rate, holdup and pattern along the line). Each is
    computed again and must agree to a relative 1e-6. A change that is meant to move the
    results regenerates the file with `node src/scripts/make-reference.js` (after `npm run build`)
    and says in the pull request which cases moved and why.
  - _Solver checks_, independent of stored numbers: each solver returns a point that satisfies
    its own equation (maximum rate, Eq. 9.2; rate set by the bean, Eq. 7.15; separator pressure
    with no choke, Eq. 6.17), and the surface rates of a gas well follow Eq. 2.7.
- **Page** (`src/test/ui*.test.js`, `npm run test:ui`). `Purge_Lab.html` is opened in a headless
  Chromium (Playwright) and used by clicking: the page opens with a result, the three input
  tabs, every example, boundary conditions A, B and C (which inputs are locked and the value
  shown), dry gas (milestones and animation), New study and the Download PDF button. Any
  JavaScript error fails the test.

### Working with the code

- New calculations go in the engine block they belong to, and are added to that block's `return`
  list so other blocks can use them.
- A function used by a block above the one that defines it is listed in the
  `/* global ... */` comment at the top of the block that uses it.
- Keep the engine free of page code (no `document` or `window`), so it stays testable on its own.

## Notes

- Fonts load from Google Fonts when online; offline, the browser uses its default fonts and
  everything else works the same.
- **Save as scenario** keeps scenarios in the browser's local storage, on that computer and browser
  only. Use **Save case** (top bar) to keep or share a case as a `.json` file, under a name
  you type, and **Open case** to load it again.

## References

- Taitel, Y., Dukler, A.E. (1976). A Model for Predicting Flow Regime Transitions in Horizontal and
  Near Horizontal Gas-Liquid Flow. AIChE J. 22(1), 47–55.
- Andritsos, N., Hanratty, T.J. (1987). Influence of interfacial waves in stratified gas-liquid
  flows. AIChE J. 33(3), 444–454.
- Barnea, D. (1986). Transition from annular flow and from dispersed bubble flow, unified models
  for the whole range of pipe inclinations. Int. J. Multiphase Flow 12(5), 733–744.
- Barnea, D. (1987). A unified model for predicting flow-pattern transitions for the whole range of
  pipe inclinations. Int. J. Multiphase Flow 13(1), 1–12.
- Taitel, Y., Barnea, D. (1990). Two-phase slug flow. Advances in Heat Transfer 20, 83–132.
- Gregory, G.A., Nicholson, M.K., Aziz, K. (1978). Correlation of the liquid volume fraction in the
  slug for horizontal gas-liquid slug flow. Int. J. Multiphase Flow 4(1), 33–39.
- Wallis, G.B. (1969). One-Dimensional Two-Phase Flow. McGraw-Hill.
- Xiao, J.J., Shoham, O., Brill, J.P. (1990). A Comprehensive Mechanistic Model for Two-Phase Flow
  in Pipelines. SPE 20631.
- Beggs, H.D., Brill, J.P. (1973). A Study of Two-Phase Flow in Inclined Pipes. JPT 25(5),
  607–617.
- Payne, G.A. et al. (1979). Evaluation of Inclined-Pipe, Two-Phase Liquid Holdup and
  Pressure-Loss Correlations. JPT 31(9).
- Sachdeva, R., Schmidt, Z., Brill, J.P., Blais, R.M. (1986). Two-Phase Flow Through Chokes.
  SPE 15657.
- Gilbert, W.E. (1954). Flowing and Gas-Lift Well Performance. API Drilling and Production
  Practice, 126–157.
- Bendiksen, K.H. (1984). An experimental investigation of the motion of long bubbles in inclined
  tubes. Int. J. Multiphase Flow 10(4), 467–483.
- Zuber, N., Findlay, J.A. (1965). Average volumetric concentration in two-phase flow systems.
  J. Heat Transfer 87(4), 453–468.
- Standing, M.B. (1947). A Pressure-Volume-Temperature Correlation for Mixtures of California Oils
  and Gases. API Drilling and Production Practice.
- Vasquez, M., Beggs, H.D. (1980). Correlations for Fluid Physical Property Prediction. JPT 32(6),
  968–970.
- Glasø, Ø. (1980). Generalized Pressure-Volume-Temperature Correlations. JPT 32(5), 785–795.
- McCain, W.D. (1990). The Properties of Petroleum Fluids, 2nd ed. PennWell.
- Dranchuk, P.M., Abou-Kassem, J.H. (1975). Calculation of Z Factors for Natural Gases Using
  Equations of State. JCPT 14(3).
- Sutton, R.P. (1985). Compressibility Factors for High-Molecular-Weight Reservoir Gases.
  SPE 14265.
- Lee, A.L., Gonzalez, M.H., Eakin, B.E. (1966). The Viscosity of Natural Gases. JPT 18(8).
- Beggs, H.D., Robinson, J.R. (1975). Estimating the Viscosity of Crude Oil Systems. JPT 27(9).
- Haaland, S.E. (1983). Simple and Explicit Formulas for the Friction Factor in Turbulent Pipe
  Flow. J. Fluids Eng. 105(1).
- Levenspiel, O. (1999). Chemical Reaction Engineering, 3rd ed. Wiley, ch. 14.
- Taylor, G.I. (1954). The dispersion of matter in turbulent flow through a pipe. Proc. R. Soc. A
  223, 446–468.
- Taitel, Y., Shoham, O., Brill, J.P. (1989). Simplified transient solution and simulation of
  two-phase flow in pipelines. Chem. Eng. Sci. 44(6), 1353–1359.
- Bendiksen, K.H. et al. (1991). The Dynamic Two-Fluid Model OLGA: Theory and Application. SPE
  Production Engineering 6(2).
