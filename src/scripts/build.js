// Builds the hosted version of Purge Lab from Purge_Lab.html, which stays the only source:
//   dist/worker/engine.js  the calculation engine, as a module for the server (Cloudflare Worker)
//   dist/web/index.html    the page without the engine; it asks the server (/api) to calculate
// The offline page, Purge_Lab.html, is not changed. Run with `npm run build`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const SRC = "Purge_Lab.html";
const ENGINE_START = "<!-- ===== engine: units ===== -->";
const ENGINE_END = "<!-- ===== interface: format ===== -->";
const NOTE = "Generated from Purge_Lab.html by src/scripts/build.js. Do not edit.";

/**
 * Splits the page into the part before the engine, the engine and the part after it.
 *
 * @param {string} html - Contents of Purge_Lab.html.
 * @returns {{head: string, engine: string, tail: string}} The three parts.
 */
function split(html) {
  const a = html.indexOf(ENGINE_START);
  const b = html.indexOf(ENGINE_END);
  if (a < 0 || b < a) throw new Error(`Engine markers not found in ${SRC}`);
  return { head: html.slice(0, a), engine: html.slice(a, b), tail: html.slice(b) };
}

/**
 * Joins the code of every <script type="text/javascript"> block of the engine into one module.
 *
 * @param {string} engineHtml - The engine part of the page.
 * @returns {string} JavaScript module whose default export is PurgeLab.engine.
 */
function engineModule(engineHtml) {
  const blocks = [...engineHtml.matchAll(/<script type="text\/javascript">([\s\S]*?)<\/script>/g)];
  if (!blocks.length) throw new Error("No engine script blocks found");
  return `// ${NOTE}\n${blocks.map((m) => m[1]).join("\n")}\nexport default PurgeLab.engine;\n`;
}

/**
 * The hosted page: the offline page with the engine replaced by the address of the server.
 *
 * @param {{head: string, tail: string}} parts - Parts of the page around the engine.
 * @returns {string} HTML of the hosted page.
 */
function webPage(parts) {
  const api = `<!-- ${NOTE} -->\n    <script type="text/javascript">\n      window.PURGELAB_API = "/api";\n    </script>\n\n    `;
  return parts.head + api + parts.tail;
}

const parts = split(readFileSync(SRC, "utf8"));
mkdirSync("dist/worker", { recursive: true });
mkdirSync("dist/web", { recursive: true });
writeFileSync("dist/worker/engine.js", engineModule(parts.engine));
writeFileSync("dist/web/index.html", webPage(parts));
console.log("Built dist/worker/engine.js and dist/web/index.html");
