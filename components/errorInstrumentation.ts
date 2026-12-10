/**
 * Error instrumentation for simulated participants.
 *
 * Adds non-invasive `error` and `unhandledrejection` listeners that publish
 * to the JSONL stream via `console.debug("[sim:error] ...")` and error.reported events.
 *
 * Stacks alongside `errorHandling.js` (which uses `window.onerror =` direct
 * assignment). `addEventListener` and `window.onerror=` are independent
 * channels in browsers; neither blocks the other.
 *
 * Default off in production; sim mode calls installErrorReporter().
 */

import { publishErrorReported } from "./simulatedState";

/**
 * Format an error event for the JSONL debug stream.
 * Format: `[sim:error] <message>` (single line; newlines collapsed).
 */
export function formatError(message: string): string {
  const oneLine = message.replace(/\s+/g, " ").trim();
  return `[sim:error] ${oneLine}`;
}

/**
 * Human-readable text for a rejection reason. `String(reason)` on an object
 * yields "[object Object]", which is all a bug report would ever say — keep the
 * payload (message field, else JSON, else key names).
 */
export function describeReason(reason: unknown): string {
  if (reason instanceof Error) return reason.message || reason.name;
  if (reason && typeof reason === "object") {
    const message = (reason as { message?: unknown }).message;
    if (typeof message === "string" && message) return message;
    try {
      // Errors have no enumerable own properties, so a plain stringify turns a
      // nested cause into {} and hides why the rejection happened.
      const json = JSON.stringify(reason, (_key, value) =>
        value instanceof Error
          ? { name: value.name, message: value.message }
          : value,
      );
      if (json && json !== "{}") return json;
    } catch {
      // Cyclic or unserializable: fall through to key names.
    }
    const keys = Object.keys(reason as object);
    if (keys.length) return `{${keys.join(",")}}`;
  }
  return String(reason);
}

let INSTALLED = false;

/**
 * Install error listeners on `window`. Idempotent.
 *
 * Uses `addEventListener` (not `window.onerror =`) so it does NOT replace
 * any existing handler installed by `components/errorHandling.js`.
 */
export function installErrorReporter(): void {
  if (INSTALLED) return;
  INSTALLED = true;

  window.addEventListener("error", (event) => {
    const msg = event.message || String(event.error || event);
    console.debug(formatError(msg));
    publishErrorReported(msg);
  });
  window.addEventListener("unhandledrejection", (event) => {
    const msg = describeReason(event.reason);
    console.debug(formatError(`Unhandled rejection: ${msg}`));
    publishErrorReported(`Unhandled rejection: ${msg}`);
  });
}
