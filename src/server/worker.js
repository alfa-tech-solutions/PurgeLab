// Purge Lab server (Cloudflare Worker). It serves the page from dist/web and answers the
// calculations at /api with the engine built from Purge_Lab.html (npm run build), so the
// engine never reaches the browser.
import engine from "../../dist/worker/engine.js";

/** Most jobs accepted in one request (sensitivity sweep: 25 cases). */
const MAX_JOBS = 60;

/**
 * Flow pattern on a grid of superficial velocities, for the flow pattern map.
 *
 * @param {object} m - vsl and vsg (lists, m/s) and D, th, rhoL, rhoG, muL, muG, sg, eD.
 * @returns {string[][]} Pattern code per cell, rows of vsl by columns of vsg.
 */
function mapGrid(m) {
  if (m.vsl.length * m.vsg.length > 10000) throw new Error("Map grid too large");
  return m.vsl.map((vl) =>
    m.vsg.map(
      (vg) => engine.flowPattern(vl, vg, m.D, m.th, m.rhoL, m.rhoG, m.muL, m.muG, m.sg, m.eD).reg,
    ),
  );
}

/**
 * Runs one job of a request.
 *
 * @param {object} job - Job: op "run" or "compute" with case c, "calibrate" with c and the
 *   measured test m, or "map" with the grid definition m.
 * @returns {*} Its result.
 */
function runJob(job) {
  switch (job.op) {
    case "run":
      return engine.run(job.c);
    case "compute": {
      const run = engine.run(job.c);
      const none = run.noFlow || run.c.control === "wellhead";
      return { run, maxRate: none ? null : engine.maxRate(run.c) };
    }
    case "calibrate":
      return engine.calibrateChoke(job.c, job.m);
    case "map":
      return mapGrid(job.m);
    default:
      throw new Error(`Unknown operation ${job.op}`);
  }
}

/**
 * JSON replacer that keeps the numbers JSON cannot carry (Infinity, NaN) as strings; the page
 * turns them back into numbers.
 *
 * @param {string} _k - Key (unused).
 * @param {*} v - Value.
 * @returns {*} The value, or its text when it is a number that is not finite.
 */
const keepNumbers = (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v);

/**
 * Answers a calculation request: a list of jobs in, one result per job out (null when a job
 * fails).
 *
 * @param {Request} request - The request.
 * @returns {Promise<Response>} JSON response.
 */
async function api(request) {
  if (request.method !== "POST") return new Response("Use POST", { status: 405 });
  let jobs;
  try {
    ({ jobs } = await request.json());
  } catch (e) {
    return new Response("Invalid JSON", { status: 400 });
  }
  if (!Array.isArray(jobs) || jobs.length > MAX_JOBS)
    return new Response("Invalid job list", { status: 400 });
  const results = jobs.map((job) => {
    try {
      return runJob(job);
    } catch (e) {
      return null;
    }
  });
  return new Response(JSON.stringify({ results }, keepNumbers), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export default {
  /**
   * Entry point of the Worker: /api runs the engine, everything else is the page.
   *
   * @param {Request} request - The request.
   * @param {{ASSETS: {fetch: (r: Request) => Promise<Response>}}} env - Bindings.
   * @returns {Promise<Response>} The response.
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api") return api(request);
    return env.ASSETS.fetch(request);
  },
};
