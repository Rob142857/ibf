// The one overall result and exit code (spec v0.3 section 9.2). Runtime-neutral. Rows are tried in the spec's order; the first match wins.
//   results: the raw list from checkFiles (each {rule, ok, unknownVersion?}); sig: the K12 outcome {status} or null (no seal folder).
// Not decided in the spec yet (OPEN): the exit code of ERROR, and the INCOMPLETE and PASS-REDACTED rows. ERROR uses 1 until it is.
export function overall(results, sig = null) {
  if (results.some((r) => r.unknownVersion)) return { result: "UNKNOWN VERSION", exit: 4 };
  if (results.some((r) => !r.ok)) return { result: "FAILED", exit: 1 };
  if (sig && sig.status === "ERROR") return { result: "ERROR", exit: 1 };
  if (sig && sig.status === "NOT PROVEN") return { result: "NOT PROVEN", exit: 3 };
  if (sig && sig.status === "SKIPPED") return { result: "PASS (PARTIAL)", exit: 0 };
  return { result: "PASS", exit: 0 };
}
