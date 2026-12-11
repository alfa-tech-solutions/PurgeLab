// Tests of the pipe sections (PURGE-29), run with `npm test`: a line made of sections with
// different diameters and materials.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import E from "../../dist/worker/engine.js";
import { results } from "./reference.js";

const REF = JSON.parse(readFileSync(new URL("./data/reference.json", import.meta.url), "utf8"));

/** Base case of the reference file: horizontal 3 in line, boundary condition A. */
const BASE = REF.cases.find((x) => x.name === "base").case;

/** Line length of the base case, m. */
const L = BASE.profile[BASE.profile.length - 1].s;

/**
 * The base case with further pipe sections.
 *
 * @param {object[]} sections - Further sections {s, idIn, roughMm, material}.
 * @param {object} [more] - Other fields to change.
 * @returns {object} Engine case.
 */
function withSections(sections, more = {}) {
  return { ...structuredClone(BASE), sections, ...more };
}

/**
 * A further section with the same pipe as the first one, starting at s.
 *
 * @param {number} s - Start distance, m.
 * @returns {object} Pipe section.
 */
function samePipe(s) {
  return { s, idIn: BASE.idIn, roughMm: BASE.roughMm, material: BASE.material || "" };
}

/**
 * Relative difference between two numbers.
 *
 * @param {number} a - First number.
 * @param {number} b - Second number.
 * @returns {number} |a - b| / |b|.
 */
function rel(a, b) {
  return Math.abs(a - b) / Math.abs(b);
}

describe("pipe sections", () => {
  test("a section with the same pipe starting on a segment boundary changes nothing", () => {
    assert.deepEqual(results(E, withSections([samePipe(L / 2)])), results(E, BASE));
  });

  test("a section with the same pipe starting inside a segment changes results by < 1e-4", () => {
    const a = E.run(withSections([samePipe(0.3137 * L)]));
    const b = E.run(BASE);
    assert.ok(rel(a.tr.total, b.tr.total) < 1e-4, `purge ${a.tr.total} vs ${b.tr.total}`);
    assert.ok(rel(a.st.Pin, b.st.Pin) < 1e-4, `Pin ${a.st.Pin} vs ${b.st.Pin}`);
  });

  test("sections starting at or beyond the separator are ignored", () => {
    const c = withSections([
      { ...samePipe(L), idIn: 6 },
      { ...samePipe(2 * L), idIn: 6 },
    ]);
    assert.deepEqual(results(E, c), results(E, BASE));
  });

  test("line volume is the sum of the section volumes", () => {
    const s1 = 0.4 * L;
    const st = E.steady(withSections([{ ...samePipe(s1), idIn: 4.026 }]));
    const area = (inch) => (Math.PI * (inch * 0.0254) ** 2) / 4;
    const want = area(BASE.idIn) * s1 + area(4.026) * (L - s1);
    assert.ok(rel(st.Vpipe, want) < 1e-9, `Vpipe ${st.Vpipe} vs ${want}`);
  });

  test("no segment spans two sections, and each takes the diameter of its section", () => {
    const c = withSections([
      { ...samePipe(0.25 * L), idIn: 4.026 },
      { ...samePipe(0.6123 * L), idIn: 6.065, roughMm: 0.15 },
    ]);
    const secs = E.pipeSections(c, L);
    const segs = E.buildSegments(c.profile, c.nSeg, secs);
    assert.equal(secs.length, 3);
    assert.ok(Math.abs(segs[segs.length - 1].s1 - L) < 1e-6);
    for (const sg of segs) {
      const x = secs.find((y) => sg.sm >= y.s0 && sg.sm < y.s1);
      assert.ok(sg.s0 >= x.s0 - 1e-6 && sg.s1 <= x.s1 + 1e-6, `segment ${sg.s0}-${sg.s1}`);
      assert.equal(sg.D, x.D);
      assert.equal(sg.eD, x.eD);
    }
  });

  test("a 3 in + 4 in line has purge time and inlet pressure between all-3 in and all-4 in", () => {
    const all3 = E.run(BASE);
    const all4 = E.run({ ...structuredClone(BASE), idIn: 4.026 });
    const mixed = E.run(withSections([{ ...samePipe(L / 2), idIn: 4.026 }]));
    const between = (v, a, b) => v > Math.min(a, b) && v < Math.max(a, b);
    assert.ok(between(mixed.tr.total, all3.tr.total, all4.tr.total), "purge time");
    assert.ok(between(mixed.st.Pin, all3.st.Pin, all4.st.Pin), "inlet pressure");
  });
});
