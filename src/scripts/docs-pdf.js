// Builds the PDF of the technical reference from its Markdown, and checks that they agree.
//
//   node src/scripts/docs-pdf.js          writes docs/technical-reference.pdf, records in
//                                         docs/technical-reference.pdf.json the SHA-256 of the
//                                         Markdown it was made from, and puts the PDF (base64)
//                                         in Purge_Lab.html, for its Download PDF button
//   node src/scripts/docs-pdf.js --check  fails if the Markdown changed since the PDF was made,
//                                         or if the PDF in Purge_Lab.html is not this PDF
//
// The Markdown is the source: edit it, then run `npm run docs:pdf` and commit both files. The
// equations are GitHub math (```math blocks and $`...`$ inline) and are drawn with KaTeX; the
// page is printed to PDF by a headless Chromium (Playwright).
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const MD = "docs/technical-reference.md";
const PDF = "docs/technical-reference.pdf";
const STAMP = "docs/technical-reference.pdf.json";
const PAGE = "Purge_Lab.html";

/** The block of Purge_Lab.html that carries the PDF in base64. */
const PDF_BLOCK = /(<script type="text\/plain" id="techRefPdf">)([^<]*)(<\/script>)/;

/**
 * SHA-256 of a file, in hexadecimal.
 *
 * @param {string} file - Path.
 * @returns {string} Hash.
 */
function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/**
 * Checks that the PDF was made from the current Markdown.
 *
 * @returns {boolean} True when they agree.
 */
function check() {
  let stamp = null;
  try {
    stamp = JSON.parse(readFileSync(STAMP, "utf8"));
  } catch (e) {}
  const now = sha256(MD);
  if (!stamp || stamp.sha256 !== now) {
    console.error(`${PDF} is out of date with ${MD}: run \`npm run docs:pdf\` and commit both.`);
    return false;
  }
  const block = readFileSync(PAGE, "utf8").match(PDF_BLOCK);
  if (!block || block[2] !== readFileSync(PDF).toString("base64")) {
    console.error(`The PDF in ${PAGE} is not ${PDF}: run \`npm run docs:pdf\` and commit it.`);
    return false;
  }
  console.log(`${PDF} matches ${MD}, and ${PAGE} carries it`);
  return true;
}

/**
 * Puts the PDF, in base64, in the block of Purge_Lab.html that the Download PDF button reads.
 */
function embed() {
  const page = readFileSync(PAGE, "utf8");
  if (!PDF_BLOCK.test(page)) throw new Error(`no techRefPdf block in ${PAGE}`);
  const b64 = readFileSync(PDF).toString("base64");
  writeFileSync(
    PAGE,
    page.replace(PDF_BLOCK, (_, a, __, c) => a + b64 + c),
  );
}

/**
 * Anchor of a heading as GitHub makes it, so the links of the table of contents work.
 *
 * @param {string} text - Heading text.
 * @returns {string} Anchor.
 */
function slug(text) {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");
}

/**
 * The technical reference as a complete HTML page, with the equations drawn by KaTeX.
 *
 * @returns {Promise<string>} HTML.
 */
async function html() {
  const { marked } = await import("marked");
  const katex = (await import("katex")).default;
  const tex = (s, display) =>
    katex.renderToString(s, {
      displayMode: display,
      output: "html",
      throwOnError: false,
      strict: false,
    });
  // inline math $`...`$ first, kept out of Markdown with placeholders
  const inline = [];
  const md = readFileSync(MD, "utf8").replace(/\$`([^`]+)`\$/g, (_, s) => {
    inline.push(tex(s, false));
    return `@@MATH${inline.length - 1}@@`;
  });
  marked.use({
    gfm: true,
    renderer: {
      code(code, lang) {
        if (lang === "math") return `<div class="math">${tex(code, true)}</div>`;
        return false;
      },
      heading(text, level, raw) {
        return `<h${level} id="${slug(raw)}">${text}</h${level}>\n`;
      },
    },
  });
  const body = marked.parse(md).replace(/@@MATH(\d+)@@/g, (_, i) => inline[+i]);
  const katexCss = new URL("../../node_modules/katex/dist/", import.meta.url).href;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<base href="${katexCss}">
<link rel="stylesheet" href="katex.min.css">
<style>
  body { font: 10.5pt/1.45 "Helvetica Neue", Arial, sans-serif; color: #15212b; margin: 0; }
  h1 { font-size: 20pt; margin: 0 0 12pt; }
  h2 { font-size: 14pt; margin: 18pt 0 6pt; border-bottom: 1px solid #ccd; padding-bottom: 3pt;
       break-after: avoid; }
  h3 { font-size: 12pt; margin: 14pt 0 4pt; break-after: avoid; }
  h4 { font-size: 11pt; margin: 12pt 0 4pt; break-after: avoid; }
  p, li { orphans: 3; widows: 3; }
  code { font: 9pt Menlo, Consolas, monospace; background: #f1f3f5; padding: 0 2px; }
  pre { background: #f1f3f5; padding: 6pt; overflow-x: hidden; white-space: pre-wrap; }
  table { border-collapse: collapse; margin: 6pt 0; font-size: 9pt; width: 100%; }
  th, td { border: 1px solid #ccd; padding: 3pt 5pt; vertical-align: top; }
  th { background: #f1f3f5; text-align: left; }
  tr { break-inside: avoid; }
  .math { margin: 6pt 0; overflow-x: hidden; break-inside: avoid; }
  a { color: #1f5f99; text-decoration: none; }
</style></head><body>${body}</body></html>`;
}

/**
 * Prints the page to the PDF and records the hash of the Markdown.
 */
async function build() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // the page is opened from a file, so that it can load the KaTeX style and fonts
  const dir = mkdtempSync(join(tmpdir(), "purgelab-docs-"));
  const file = join(dir, "technical-reference.html");
  writeFileSync(file, await html());
  await page.goto(pathToFileURL(file).href, { waitUntil: "load" });
  await page.evaluate("document.fonts.ready"); // the KaTeX fonts are loaded
  const hash = sha256(MD);
  await page.pdf({
    path: PDF,
    format: "A4",
    margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" },
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: "<span></span>",
    footerTemplate: `<div style="font: 7pt Arial; color: #667; width: 100%; padding: 0 16mm; display: flex; justify-content: space-between;"><span>Purge Lab: technical reference · made from technical-reference.md (SHA-256 ${hash.slice(0, 12)})</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  });
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
  writeFileSync(STAMP, JSON.stringify({ source: MD, sha256: hash }, null, 2) + "\n");
  embed();
  console.log(`Wrote ${PDF} from ${MD}, and put it in ${PAGE}`);
}

if (process.argv.includes("--check")) process.exit(check() ? 0 : 1);
else await build();
