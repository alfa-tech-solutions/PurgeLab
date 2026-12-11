// Tests of the flow-pattern map on the page (PURGE-37), run with `npm run test:ui`.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { chromium } from "playwright";

// names of the page, used inside page.evaluate(), which runs in the browser
/* global document, localStorage, R, PAT */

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
 * Compares the bar under the map with the flow patterns of the segments: one stretch per run of
 * segments with the same pattern, each as long as the run.
 *
 * @returns {Promise<{want: object[], got: object[], L: number}>} Runs from the segments, stretches
 *   of the bar and line length.
 */
function barAndRuns() {
  return page.evaluate(() => {
    const want = [];
    for (const o of R.st.out) {
      const k = PAT[o.reg] ? PAT[o.reg].k : "db";
      const r = want[want.length - 1];
      if (r && r.k === k) r.ds += o.seg.ds;
      else want.push({ k, ds: o.seg.ds });
    }
    const got = [...document.querySelectorAll("#mapAlong .bar span")].map((s) => ({
      ds: parseFloat(s.style.flexGrow),
    }));
    return { want, got, L: R.st.L };
  });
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

describe("flow-pattern map", () => {
  test("the bar along the line has one stretch per run of segments with the same pattern", async () => {
    const names = await page.$$eval("[data-preset]", (b) => b.map((x) => x.dataset.preset));
    let several = false;
    for (const n of names) {
      await page.click(`[data-preset="${n}"]`);
      await settle();
      const { want, got, L } = await barAndRuns();
      assert.equal(got.length, want.length, `example ${n}: stretches`);
      want.forEach((r, i) =>
        assert.ok(Math.abs(got[i].ds - r.ds) < 1e-6 * L, `example ${n}, stretch ${i}`),
      );
      const sum = got.reduce((a, r) => a + r.ds, 0);
      assert.ok(Math.abs(sum - L) < 1e-6 * L, `example ${n}: the bar covers the line`);
      several ||= want.length > 1;
    }
    assert.ok(several, "no example has more than one pattern along the line");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the bar ends at the wellhead and the separator, with distance ticks", async () => {
    const text = await page.textContent("#mapAlong");
    assert.match(text, /^Wellhead.*Separator/);
    assert.equal(await page.$$eval("#mapAlong .ticks span", (t) => t.length), 5);
    assert.deepEqual(errors, []);
    await page.close();
  });
});
