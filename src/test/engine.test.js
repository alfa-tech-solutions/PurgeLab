// Tests of the calculation engine, run with `npm test` (Node's built-in test runner).
//
// 1. Reference results: every case of test/data/reference.json is computed again and compared
//    with the stored results. A difference means the change moved the results: if that is
//    intended, regenerate the file with scripts/make-reference.js and explain it in the pull
//    request.
// 2. Physics and solver checks that do not depend on stored numbers: each solver must return a
//    point that satisfies its own equation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import E from "../../dist/worker/engine.js";
import { fpAt, pvtAt, results } from "./reference.js";

const REF = JSON.parse(readFileSync(new URL("./data/reference.json", import.meta.url), "utf8"));

/** Relative tolerance of the comparison with the stored results (rounding across machines). */
const REL_TOL = 1e-6;

/** Pressure tolerance of the solver checks, Pa. */
const P_TOL = 1;

/**
 * Asserts that two stored values agree: numbers to REL_TOL, everything else exactly.
 *
 * @param {*} got - Value computed now.
 * @param {*} want - Stored value.
 * @param {string} what - Name of the value, for the message.
 */
function near(got, want, what) {
  if (Array.isArray(want)) {
    assert.equal(got.length, want.length, `${what}: length`);
    want.forEach((w, i) => near(got[i], w, `${what}[${i}]`));
  } else if (typeof want === "number") {
    assert.equal(typeof got, "number", `${what}: not a number`);
    const scale = Math.max(Math.abs(want), 1e-9);
    assert.ok(
      Math.abs(got - want) <= REL_TOL * scale,
      `${what}: got ${got}, expected ${want} (relative difference ${Math.abs(got - want) / scale})`,
    );
  } else {
    assert.deepEqual(got, want, what);
  }
}

/**
 * Finds a reference case by name.
 *
 * @param {string} name - Case name.
 * @returns {object} The engine case.
 */
function refCase(name) {
  const c = REF.cases.find((x) => x.name === name);
  assert.ok(c, `reference case ${name} not found`);
  return c.case;
}

describe("reference results", () => {
  for (const { name, case: c, expect } of REF.cases) {
    test(name, () => {
      const got = results(E, c);
      for (const k of Object.keys(expect)) near(got[k], expect[k], `${name}.${k}`);
    });
  }
  test("PVT points", () => {
    for (const pt of REF.pvt.points) {
      const got = pvtAt(E, pt);
      for (const k of Object.keys(pt.expect)) near(got[k], pt.expect[k], `${pt.corr} ${k}`);
    }
  });
  test("flow-pattern points", () => {
    for (const pt of REF.flowPattern.points) {
      const got = fpAt(E, pt);
      const at = `vsl ${pt.vsl} vsg ${pt.vsg} th ${pt.th}`;
      for (const k of Object.keys(pt.expect)) near(got[k], pt.expect[k], `${at} ${k}`);
    }
  });
});

describe("solvers satisfy their equations", () => {
  test("maximum rate uses all of the wellhead pressure (Eq. 9.2)", () => {
    const c = refCase("base");
    const q = E.maxRate(c);
    const pin = E.steady({ ...c, [E.rateKey(c)]: q }).Pin;
    assert.ok(Math.abs(pin - (c.pWh + 1.01325) * 1e5) < P_TOL, `Pin ${pin}`);
  });

  test("rate set by the bean: choke and line agree (Eq. 7.15)", () => {
    const c = { ...refCase("base"), control: "choke", bean: 24 };
    const r = E.run(c);
    const q = r.c[E.rateKey(c)];
    const pin = E.steady(r.c).Pin;
    const qChoke = E.chokeRate(r.c, (c.pWh + 1.01325) * 1e5, pin).q;
    assert.ok(Math.abs(qChoke - q) <= 1e-5 * q, `choke ${qChoke}, line ${q}`);
  });

  test("case C: the line from the solved separator pressure reaches the wellhead (Eq. 6.17)", () => {
    for (const name of ["bc_c_base", "bc_c_hilly", "bc_c_gas", "bc_c_liquid"]) {
      const c = refCase(name);
      const r = E.run(c);
      assert.ok(!r.noFlow, `${name}: no flow`);
      const pin = E.steady(r.c).Pin;
      assert.ok(Math.abs(pin - (c.pWh + 1.01325) * 1e5) < P_TOL, `${name}: Pin ${pin}`);
      assert.equal(r.ch.bean, null, `${name}: case C has no choke`);
    }
  });

  test("case C reports no flow when the wellhead cannot push the rate", () => {
    assert.equal(E.run(refCase("bc_c_no_flow")).noFlow, true);
  });

  test("dry gas carries no liquid (Eq. 2.7)", () => {
    const r = E.surfaceRates(refCase("gas_dry"));
    assert.equal(r.Qo + r.Qw, 0);
    assert.ok(r.Qg > 0);
  });

  test("gas well: liquid rate is gas rate over GLR, split by BSW (Eq. 2.7)", () => {
    const c = refCase("example_gaswell");
    const r = E.surfaceRates(c);
    const qL = c.qg / 86400 / c.glrGas;
    assert.ok(Math.abs(r.Qo + r.Qw - qL) <= 1e-12 * qL);
    assert.ok(Math.abs(r.Qw / (r.Qo + r.Qw) - c.bsw / 100) < 1e-12);
  });
});
