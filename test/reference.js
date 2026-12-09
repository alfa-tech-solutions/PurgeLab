// Reference results of the engine, shared by the tests and by scripts/make-reference.js: the
// numbers that each reference case must keep, and the PVT and flow-pattern points.

/**
 * Turns a number JSON cannot carry (Infinity, NaN) into a string, and leaves the rest.
 *
 * @param {*} v - Value.
 * @returns {*} The value, or "Infinity", "-Infinity" or "NaN".
 */
export function toJson(v) {
  return typeof v === "number" && !Number.isFinite(v) ? String(v) : v;
}

/**
 * The results of one case that the tests compare: purge times, transit times, inventory,
 * pressures, time constants, flags, choke and the pressure and holdup at a few segments.
 *
 * @param {object} E - The engine (PurgeLab.engine).
 * @param {object} c - Engine case.
 * @returns {object} Results by name; noFlow alone when the case has no operating point.
 */
export function results(E, c) {
  const r = E.run(c);
  if (r.noFlow) return { noFlow: true };
  const { st, tr, ch } = r;
  const key = E.rateKey(r.c);
  const n = st.out.length;
  const at = [0, Math.floor(n / 2), n - 1];
  const out = {
    noFlow: false,
    rate: r.c[key],
    pSep: r.c.pSep,
    total: tr.total,
    tFrac: tr.tFrac,
    tStab: tr.tStab,
    tL: st.tL,
    tG: st.tG,
    VL: st.VL,
    Pin: st.Pin,
    tauSL: tr.tauSL,
    tauSG: tr.tauSG,
    sigma: tr.sig,
    feasible: ch.feasible,
    unstable: r.unstable,
    slug: r.slug,
    bean: ch.bean,
    maxRate: r.c.control === "wellhead" ? null : E.maxRate(r.c),
    HL: at.map((j) => st.out[j].HL),
    reg: at.map((j) => st.out[j].reg),
  };
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, toJson(v)]));
}

/** Fluid of the PVT points: oil, gas and water gravities, bubble-point GOR in scf/STB. */
export const PVT_FLUID = { api: 32, gg: 0.75, gw: 1.03, rsb: 450 };

/** PVT points: correlation, absolute pressure (Pa) and temperature (K). */
export const PVT_POINTS = ["standing", "vb", "glaso"].flatMap((corr) =>
  [2e5, 10e5, 40e5].flatMap((p) => [290, 330, 370].map((T) => ({ corr, p, T }))),
);

/** Fixed fluid and pipe of the flow-pattern points (SI; viscosities in cP). */
export const FP_FIXED = {
  d: 0.078,
  rhoL: 850,
  rhoG: 20,
  muL: 2,
  muG: 0.012,
  sigma: 0.025,
  eD: 0.0006,
};

/** Flow-pattern points: superficial velocities (m/s) and inclination (rad). */
export const FP_POINTS = [0.001, 0.01, 0.1, 1, 3].flatMap((vsl) =>
  [0.05, 0.5, 5, 20].flatMap((vsg) =>
    [-0.1, 0, 0.02, 0.5, Math.PI / 2].map((th) => ({ vsl, vsg, th })),
  ),
);

/**
 * PVT properties at one point.
 *
 * @param {object} E - The engine.
 * @param {{corr: string, p: number, T: number}} pt - Point.
 * @returns {object} Rs, Bo, Bg, Z, densities and viscosities.
 */
export function pvtAt(E, pt) {
  const v = E.pvt(pt.p, pt.T, { ...PVT_FLUID, corr: pt.corr });
  const keys = ["Rs", "Bo", "Bg", "Z", "rhoO", "rhoG", "rhoW", "Bw", "muO", "muG", "muW"];
  return Object.fromEntries(keys.map((k) => [k, toJson(v[k])]));
}

/**
 * Flow-pattern model at one point.
 *
 * @param {object} E - The engine.
 * @param {{vsl: number, vsg: number, th: number}} pt - Point.
 * @returns {{HL: number, dPf: number, reg: string}} Holdup, frictional gradient (Pa/m) and
 *   pattern.
 */
export function fpAt(E, pt) {
  const f = FP_FIXED;
  const h = E.flowPattern(pt.vsl, pt.vsg, f.d, pt.th, f.rhoL, f.rhoG, f.muL, f.muG, f.sigma, f.eD);
  return { HL: toJson(h.HL), dPf: toJson(h.dPf), reg: h.reg };
}
