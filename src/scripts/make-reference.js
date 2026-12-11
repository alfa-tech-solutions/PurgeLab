// Recomputes the expected results in src/test/data/reference.json with the current engine.
// Run it only when a change is meant to move the results (a corrected equation, a new model
// default), after checking that every case that moves should move: `npm run build` and then
// `node src/scripts/make-reference.js`. Say in the pull request which cases changed and why.
import { readFileSync, writeFileSync } from "node:fs";
import E from "../../dist/worker/engine.js";
import {
  FP_FIXED,
  FP_POINTS,
  PVT_FLUID,
  PVT_POINTS,
  fpAt,
  pvtAt,
  results,
} from "../test/reference.js";

const FILE = "src/test/data/reference.json";
const ref = JSON.parse(readFileSync(FILE, "utf8"));
const out = {
  note: "Expected results of the engine. The tests compare the engine with them; regenerate with scripts/make-reference.js only when a change is meant to move them.",
  cases: ref.cases.map(({ name, case: c }) => ({ name, case: c, expect: results(E, c) })),
  pvt: { fluid: PVT_FLUID, points: PVT_POINTS.map((pt) => ({ ...pt, expect: pvtAt(E, pt) })) },
  flowPattern: {
    fixed: FP_FIXED,
    points: FP_POINTS.map((pt) => ({ ...pt, expect: fpAt(E, pt) })),
  },
};
writeFileSync(FILE, JSON.stringify(out, null, 1) + "\n");
console.log(
  `Wrote ${FILE}: ${out.cases.length} cases, ${out.pvt.points.length} PVT points, ` +
    `${out.flowPattern.points.length} flow-pattern points`,
);
