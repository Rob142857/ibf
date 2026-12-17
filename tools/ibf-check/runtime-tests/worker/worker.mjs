import * as lib from "../../dist/ibf-check.mjs";
import { runVectors } from "../run-vectors.mjs";
export default { async fetch(req) { const v = await req.json(); const t0 = Date.now(); const r = runVectors(lib, v); return Response.json({ ...r, ms: Date.now() - t0, runtime: typeof navigator !== "undefined" ? navigator.userAgent : "?" }); } };
