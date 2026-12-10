import { describe, test, expect } from "@jest/globals";
import {
  EVAL_FETCH_EVENTS,
  unmarkNonFinite,
} from "../../../server/nonfiniteMark";
import { checkInvariants } from "../../../server/fuzz/oracles";
import { diffStreams } from "../../../server/diffEvents";

// The page-side fetch source must be a STRING (tsx-safe) and is executed
// verbatim in the browser; eval-ing it here with a stubbed window is the
// closest a unit test can get to the real boundary. The fixture is
// embedded with NaN/Infinity intact — plain JSON.stringify would null them
// before the page ever saw them.
const runInFakePage = (events: unknown[]): string =>
  (0, eval)(
    `(() => { const window = { __eeEvents: ${fixtureSource(
      events,
    )} }; return (${EVAL_FETCH_EVENTS}); })()`,
  ) as string;

function fixtureSource(events: unknown[]): string {
  return JSON.stringify(events, (_k, v) =>
    typeof v === "number" && !Number.isFinite(v) ? `@@${String(v)}` : v,
  ).replace(/"@@(NaN|-?Infinity)"/g, "$1");
}

describe("nonFinite capture marker", () => {
  test("eval source marks NaN/Infinity through the JSON boundary", () => {
    const raw = runInFakePage([{ level: NaN, inf: Infinity, ok: 1 }]);
    expect(raw).toContain("__NONFINITE__NaN");
    expect(raw).toContain("__NONFINITE__Infinity");
    const restored = unmarkNonFinite(JSON.parse(raw)) as any;
    expect(Number.isNaN(restored[0].level)).toBe(true);
    expect(restored[0].inf).toBe(Infinity);
    expect(restored[0].ok).toBe(1);
  });

  test("ordinary values pass through unmarked and unchanged", () => {
    const events = [{ level: 0.5, name: "__NONFINITE__lookalike-string" }];
    const restored = unmarkNonFinite(JSON.parse(runInFakePage(events))) as any;
    expect(restored[0].level).toBe(0.5);
    // A STRING that merely looks like a marker must be left alone.
    expect(restored[0].name).toBe("__NONFINITE__lookalike-string");
  });

  test("restored NaN is now caught by checkInvariants (oracle is live)", () => {
    const restored = unmarkNonFinite(
      JSON.parse(
        runInFakePage([
          {
            v: 1,
            seq: 1,
            atMs: 1,
            e: { type: "threshold.updated", level: NaN },
          },
        ]),
      ),
    );
    expect(checkInvariants(restored as any).ok).toBe(false);
  });

  test("identical NaN streams still diff equal (determinism oracle unaffected)", () => {
    const a = unmarkNonFinite(
      JSON.parse(
        runInFakePage([
          { v: 1, seq: 1, atMs: 1, e: { type: "t", level: NaN } },
        ]),
      ),
    ) as any;
    const b = unmarkNonFinite(
      JSON.parse(
        runInFakePage([
          { v: 1, seq: 1, atMs: 1, e: { type: "t", level: NaN } },
        ]),
      ),
    ) as any;
    expect(diffStreams(a, b).equal).toBe(true);
  });
});
