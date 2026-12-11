// Tests of the pipe sections on the page (PURGE-29), run with `npm run test:ui`.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { chromium } from "playwright";

// names of the page, used inside page.evaluate(), which runs in the browser
/* global document, localStorage, pipeText, state */

const PAGE = new URL("../../Purge_Lab.html", import.meta.url).href;

/** Time for the page to recalculate after a change, ms. */
const SETTLE = 700;

let browser;
let page;
let errors;

/**
 * Waits for the page to recalculate.
 *
 * @returns {Promise<void>} Resolves after SETTLE ms.
 */
function settle() {
  return page.waitForTimeout(SETTLE);
}

/**
 * Sets an input and fires its change event, as a person typing a value would.
 *
 * @param {string} sel - Selector of the input.
 * @param {string} value - Value to type.
 * @returns {Promise<void>} Resolves after the page recalculates.
 */
async function type(sel, value) {
  await page.fill(sel, value);
  await page.dispatchEvent(sel, "change");
  await settle();
}

before(async () => {
  browser = await chromium.launch();
});

after(async () => {
  await browser.close();
});

beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.route(/^https?:/, (r) => r.abort()); // offline: fonts are not needed
  await page.goto(PAGE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await settle();
  await page.click("#tab-line");
});

describe("pipe sections", () => {
  test("adding a wider section changes the purge time and the flow path text", async () => {
    const before = await page.textContent("#kTotal");
    await page.click("#addSec");
    await settle();
    assert.equal(await page.isVisible("#secTable"), true);
    await type("#sd0", "6.065");
    assert.notEqual(await page.textContent("#kTotal"), before);
    assert.match(await page.textContent("#kTotal"), /^\d/);
    const text = await page.evaluate(() => pipeText(state));
    assert.match(text, /3\.068 in to .*, 6\.065 in to /);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("removing the section restores the purge time", async () => {
    const before = await page.textContent("#kTotal");
    await page.click("#addSec");
    await settle();
    await type("#sd0", "6.065");
    await page.click('[data-sec-del="0"]');
    await settle();
    assert.equal(await page.isHidden("#secTable"), true);
    assert.equal(await page.textContent("#kTotal"), before);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("a section starting beyond the line end is reported and not calculated", async () => {
    await page.click("#addSec");
    await settle();
    await type("#ss0", "999999");
    assert.equal(await page.textContent("#kTotal"), "–");
    assert.match(await page.textContent("body"), /must start between the wellhead and the end/);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the profile inputs follow the order of the sections table", async () => {
    const ids = await page.$$eval("#f-line input, #f-line select", (els) =>
      els
        .map((e) => e.id)
        .filter((id) => ["len", "nSeg", "idIn", "material", "roughMm"].includes(id)),
    );
    assert.deepEqual(ids, ["len", "nSeg", "idIn", "material", "roughMm"]);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("sections are numbered from 2, and 5-digit values fit in their fields", async () => {
    await page.click("#addSec");
    await settle();
    await page.click("#addSec");
    await settle();
    await type("#ss0", "131.625");
    await type("#sr0", "0.00512");
    const n = await page.$$eval("#secBody td.secn", (t) => t.map((x) => x.textContent));
    assert.deepEqual(n, ["2", "3"]);
    const clipped = await page.evaluate(() =>
      ["ss0", "sd0", "sr0", "ss1", "sd1", "sr1"].filter((id) => {
        const e = document.getElementById(id);
        return e.scrollWidth > e.clientWidth;
      }),
    );
    assert.deepEqual(clipped, []);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
