/**
 * NaN/Infinity survive the browser→Node boundary.
 *
 * Playwright serializes page.evaluate results (and JSONL streams) via JSON,
 * which has no NaN/Infinity — `level: NaN` silently arrives as null, so the
 * fuzz non-finite oracle was vacuous end-to-end. The fix is a capture-time
 * marker: the event stream is fetched as a STRING produced by in-page
 * JSON.stringify with a replacer that rewrites non-finite numbers to
 * "__NONFINITE__NaN" etc.; Node-side unmarkNonFinite() restores them.
 *
 * The page-side source must stay a hand-written STRING (not a function) so
 * tsx/esbuild transforms can never inject helper references the browser
 * lacks (the __name pitfall).
 */
export const NONFINITE_PREFIX = "__NONFINITE__";

/** Expression evaluated IN THE PAGE; returns a JSON string. */
export const EVAL_FETCH_EVENTS =
  "JSON.stringify(window.__eeEvents ?? [], " +
  "(k, v) => (typeof v === 'number' && !isFinite(v) ? '__NONFINITE__' + v : v))";

function isMarkedString(v: unknown): v is string {
  return typeof v === "string" && v.startsWith(NONFINITE_PREFIX);
}

/** Deep-restore marked non-finite numbers. Suffixes other than the three
 * JS non-finite literals are lookalike strings and are left untouched. */
export function unmarkNonFinite(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(unmarkNonFinite);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>))
      out[k] = unmarkNonFinite(v);
    return out;
  }
  if (isMarkedString(value)) {
    const rest = value.slice(NONFINITE_PREFIX.length);
    if (rest === "NaN") return NaN;
    if (rest === "Infinity") return Infinity;
    if (rest === "-Infinity") return -Infinity;
  }
  return value;
}
