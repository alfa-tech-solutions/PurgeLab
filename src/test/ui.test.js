// Tests of the page, run with `npm run test:ui`: Purge_Lab.html is opened in a headless browser
// (Chromium, through Playwright) and used as a person would, by clicking tabs, buttons and
// examples. Each test fails if the page raises a JavaScript error.
//
// The browser is installed once with `npx playwright install chromium`.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { chromium } from "playwright";

// names of the page, used inside page.evaluate(), which runs in the browser
/* global localStorage, R, milestones, tMax */

const PAGE = new URL("../../Purge_Lab.html", import.meta.url).href;

/** Time for the page to recalculate after a change, ms (calculations take up to ~0.2 s). */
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
 * Purge time shown in the main result.
 *
 * @returns {Promise<string>} The text, "–" when there is no result.
 */
function purgeShown() {
  return page.textContent("#kTotal");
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
});

describe("page", () => {
  test("opens and shows a purge time without errors", async () => {
    assert.match(await purgeShown(), /^\d/);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("inputs are in three tabs: Fluid, Flow, Well test", async () => {
    const tabs = await page.$$eval('[role="tab"]', (b) => b.map((x) => x.textContent.trim()));
    assert.deepEqual(tabs, ["1Fluid", "2Flow", "3Well test"]);
    await page.close();
  });

  test("every example loads and gives a purge time", async () => {
    const names = await page.$$eval("[data-preset]", (b) => b.map((x) => x.dataset.preset));
    assert.ok(names.length >= 6);
    for (const n of names) {
      await page.click(`[data-preset="${n}"]`);
      await settle();
      assert.match(await purgeShown(), /^\d/, `example ${n}`);
    }
    assert.deepEqual(errors, []);
    await page.close();
  });
});

describe("boundary conditions", () => {
  test("C locks the separator pressure, shows the calculated value and hides the choke", async () => {
    await page.click("#tab-well");
    await page.click("#bcC");
    await settle();
    assert.equal(await page.isDisabled("#pSep"), true);
    assert.equal(await page.isVisible("#n-pSep"), true);
    assert.equal(await page.isHidden("#chokeBox"), true);
    const shown = parseFloat(await page.inputValue("#pSep"));
    const solved = await page.evaluate(() => R.c.pSep);
    assert.ok(Math.abs(shown - solved) < 0.01, `shown ${shown}, solved ${solved}`);
    assert.match(await purgeShown(), /^\d/);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("B locks the rate and A unlocks it", async () => {
    await page.click("#tab-well");
    await page.click("#bcB");
    await settle();
    assert.equal(await page.isDisabled("#qo"), true);
    assert.equal(await page.isDisabled("#pSep"), false);
    await page.click("#bcA");
    await settle();
    assert.equal(await page.isDisabled("#qo"), false);
    assert.deepEqual(errors, []);
    await page.close();
  });
});

describe("gas well", () => {
  test("dry gas: no liquid milestones, and the animation reaches the purge time", async () => {
    await page.click('[data-preset="gaswell"]');
    await settle();
    await page.click("#tab-well");
    await page.selectOption("#dryGas", "dry");
    await settle();
    const names = await page.evaluate(() => milestones().map((m) => m.name));
    assert.deepEqual(names, ["Well aligned", "New gas arrives", "Start the test"]);
    const end = await page.evaluate(() => ({ tMax: tMax(), total: R.tr.total }));
    assert.ok(Number.isFinite(end.tMax) && end.tMax >= end.total, JSON.stringify(end));
    assert.deepEqual(errors, []);
    await page.close();
  });
});

describe("new study", () => {
  test("clears the inputs and asks for them before calculating", async () => {
    await page.click("#newStudy");
    await settle();
    assert.equal(await purgeShown(), "–");
    const missing = await page.$$eval(".fld.missing", (w) => w.length);
    assert.ok(missing > 5, `${missing} inputs marked`);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
