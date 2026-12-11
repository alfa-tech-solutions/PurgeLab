// Tests of the technical reference on the page (PURGE-33), run with `npm run test:ui`: the
// Download PDF button gives docs/technical-reference.pdf, which the page carries in base64.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, describe, test } from "node:test";
import { chromium } from "playwright";

// names of the page, used inside page.evaluate(), which runs in the browser
/* global document, localStorage */

const PAGE = new URL("../../Purge_Lab.html", import.meta.url).href;
const PDF = new URL("../../docs/technical-reference.pdf", import.meta.url);

let browser;
let page;
let errors;

before(async () => {
  browser = await chromium.launch();
});

after(async () => {
  await browser.close();
});

beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route(/^https?:/, (r) => r.abort()); // offline: fonts are not needed
  await page.goto(PAGE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(700);
});

describe("technical reference", () => {
  test("Download PDF gives docs/technical-reference.pdf, offline", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#techPdf")]);
    assert.equal(dl.suggestedFilename(), "purge-lab-technical-reference.pdf");
    const got = await readFile(await dl.path());
    assert.ok(got.equals(await readFile(PDF)), "the downloaded file is not the PDF in docs/");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the equations are no longer written on the page", async () => {
    const n = await page.evaluate(() => document.querySelectorAll("[data-tex], .katex").length);
    assert.equal(n, 0);
    assert.equal(await page.isVisible("#h-tech"), true);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
