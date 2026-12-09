// Tests of the values shown over the animation (PURGE-36), run with `npm run test:ui`: the
// pressures and temperatures at the ends of the line, the choke data, and the step 0 box.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { chromium } from "playwright";

// names of the page, used inside page.evaluate(), which runs in the browser
/* global window, localStorage, boundaryValues */

const PAGE = new URL("../Purge_Lab.html", import.meta.url).href;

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
 * Chooses a boundary condition and returns the values shown over the animation.
 *
 * @param {string} bc - "A", "B" or "C".
 * @returns {Promise<object>} Values by group and name: {wh, choke, sep}, each {name: [value,
 *   source]}.
 */
async function valuesFor(bc) {
  await page.click("#tab-well");
  await page.click(`#bc${bc}`);
  await settle();
  return page.evaluate(() => {
    const bv = boundaryValues();
    const by = (items) => Object.fromEntries(items.map(([n, v, s]) => [n, [v, s]]));
    return { wh: by(bv.wh), choke: by(bv.choke), sep: by(bv.sep) };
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

describe("animation values", () => {
  test("A: rate and separator given; Plim and the bean calculated", async () => {
    const v = await valuesFor("A");
    assert.equal(v.wh.Pwh[1], "input");
    assert.equal(v.wh.Plim[1], "calculated");
    assert.equal(v.sep.Psep[1], "input");
    assert.equal(v.choke.Bean[1], "calculated");
    assert.equal(v.choke["ΔP"][1], "calculated");
    assert.match(v.choke.Flow[0], /^(critical|subcritical)$/);
    assert.equal(v.choke.Model[0], "Sachdeva");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("B: the bean is an input; the choke pressure drop is Pwh - Plim", async () => {
    const v = await valuesFor("B");
    assert.equal(v.choke.Bean[1], "input");
    const num = (t) => parseFloat(t);
    const drop = num(v.wh.Pwh[0]) - num(v.wh.Plim[0]);
    assert.ok(Math.abs(num(v.choke["ΔP"][0]) - drop) < 0.06, `ΔP ${v.choke["ΔP"][0]}`);
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("C: no choke, Plim is Pwh and the separator pressure is calculated", async () => {
    const v = await valuesFor("C");
    assert.deepEqual(v.choke, { "": ["none", "case C"] });
    assert.equal(v.wh.Plim[1], "= Pwh");
    assert.equal(v.sep.Psep[1], "calculated");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the step 0 box is drawn before Play and not while playing", async () => {
    await page.evaluate(() => {
      window.stepZeroCalls = 0;
      const draw = window.drawStepZero;
      window.drawStepZero = (...a) => {
        window.stepZeroCalls++;
        return draw(...a);
      };
    });
    await page.click("#tab-well");
    await page.click("#bcB");
    await settle();
    assert.ok((await page.evaluate(() => window.stepZeroCalls)) > 0, "not drawn at step 0");
    await page.click("#play");
    await page.waitForTimeout(300);
    const n = await page.evaluate(() => window.stepZeroCalls);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.stepZeroCalls), n, "drawn while playing");
    assert.deepEqual(errors, []);
    await page.close();
  });
});
