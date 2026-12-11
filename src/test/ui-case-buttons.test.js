// Tests of the Open case and Save case buttons (PURGE-35), run with `npm run test:ui`.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, describe, test } from "node:test";
import { chromium } from "playwright";

// names of the page, used inside page.evaluate(), which runs in the browser
/* global localStorage */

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
 * Saves the case under a name typed in the save box.
 *
 * @param {string} name - Name to type.
 * @returns {Promise<{file: string, text: string, path: string}>} Suggested file name, contents
 *   and local path of the download.
 */
async function saveAs(name) {
  await page.click("#caseSave");
  await page.fill("#caseName", name);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#saveDlgOk")]);
  const path = await dl.path();
  return { file: dl.suggestedFilename(), text: await readFile(path, "utf8"), path };
}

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
  page.on("dialog", (d) => d.accept());
  await page.route(/^https?:/, (r) => r.abort()); // offline: fonts are not needed
  await page.goto(PAGE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await settle();
});

describe("case buttons", () => {
  test("Open case and Save case are in the bar at the top", async () => {
    assert.equal(await page.isVisible(".status #caseOpen"), true);
    assert.equal(await page.isVisible(".status #caseSave"), true);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("Save case asks for the name, starting from one with the date", async () => {
    await page.click("#caseSave");
    assert.equal(await page.isVisible("#saveDlg"), true);
    assert.match(await page.inputValue("#caseName"), /^purge-case_\d{4}-\d\d-\d\d_\d{4}$/);
    await page.click("#saveDlgCancel");
    assert.equal(await page.isVisible("#saveDlg"), false);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the case is saved under the name typed", async () => {
    const { file, text } = await saveAs("Well A-12 test");
    assert.equal(file, "Well A-12 test.json");
    const o = JSON.parse(text);
    assert.equal(o.format, "purge-lab-case");
    assert.equal(o.case.caseName, "Well A-12 test");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("characters that file names cannot have are replaced, and an empty name is refused", async () => {
    const { file } = await saveAs('a/b:c*"d".json');
    assert.equal(file, "a-b-c-d-.json");
    await page.click("#caseSave");
    await page.fill("#caseName", "   ");
    assert.equal(await page.isDisabled("#saveDlgOk"), true);
    await page.press("#caseName", "Escape");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("a saved case opens again with the same results and its name", async () => {
    await page.click('[data-preset="hilly"]');
    await settle();
    const purge = await page.textContent("#kTotal");
    const { path } = await saveAs("Hilly line");
    await page.click('[data-preset="base"]');
    await settle();
    assert.notEqual(await page.textContent("#kTotal"), purge);
    await page.setInputFiles("#caseFile", path);
    await settle();
    assert.equal(await page.textContent("#kTotal"), purge);
    await page.click("#caseSave");
    assert.equal(await page.inputValue("#caseName"), "Hilly line");
    assert.deepEqual(errors, []);
    await page.close();
  });
});
