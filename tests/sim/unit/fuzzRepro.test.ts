import { describe, expect, test } from "@jest/globals";
import { reproVerdict } from "../../../server/fuzz/repro";
import type { CompileOutcome } from "../../../server/fuzz/tier1";
import type { RuntimeOutcome } from "../../../server/fuzz/tier2";

const accepted: CompileOutcome = { outcome: "accepted", errors: [] };
const crashed: CompileOutcome = {
  outcome: "crashed",
  errors: ["TypeError: Cannot read properties of undefined"],
};
const rejected: CompileOutcome = {
  outcome: "rejected",
  errors: ["Unknown parameter _fuzzBogusParam123"],
};

const runtime = (
  outcome: RuntimeOutcome["outcome"],
  signature?: string,
): RuntimeOutcome => ({
  outcome,
  signature,
  runs: [],
  streams: [],
  rawCoverageFiles: [],
});

describe("repro verdict (one saved table, compile + runtime)", () => {
  test("the expected signature shows up again → REPRODUCED", () => {
    const v = reproVerdict({
      expected: "runtime-fatal|boom",
      compile: accepted,
      runtime: runtime("runtime-fatal", "runtime-fatal|boom"),
    });
    expect(v.reproduced).toBe(true);
    expect(v.signature).toBe("runtime-fatal|boom");
    expect(v.summary).toMatch(/^REPRODUCED runtime-fatal\|boom$/);
  });

  test("expected a crash but the table now completes → NOT reproduced, and says so", () => {
    const v = reproVerdict({
      expected: "runtime-fatal|boom",
      compile: accepted,
      runtime: runtime("completed"),
    });
    expect(v.reproduced).toBe(false);
    expect(v.summary).toMatch(
      /NOT REPRODUCED.*completed.*expected runtime-fatal\|boom/,
    );
  });

  test("a different failure than expected is NOT a reproduction and names both", () => {
    const v = reproVerdict({
      expected: "runtime-fatal|boom",
      compile: accepted,
      runtime: runtime("runtime-fatal", "runtime-fatal|other"),
    });
    expect(v.reproduced).toBe(false);
    expect(v.summary).toMatch(
      /got runtime-fatal\|other.*expected runtime-fatal\|boom/,
    );
  });

  test("no expectation: a fileable finding counts, clean/flake/infrastructure runs do not", () => {
    expect(
      reproVerdict({ compile: accepted, runtime: runtime("stuck", "stuck|x") })
        .reproduced,
    ).toBe(true);
    expect(
      reproVerdict({ compile: accepted, runtime: runtime("completed") })
        .reproduced,
    ).toBe(false);
    expect(
      reproVerdict({ compile: accepted, runtime: runtime("flake") }).reproduced,
    ).toBe(false);
    expect(
      reproVerdict({
        compile: accepted,
        runtime: runtime("timeout", "timeout|page-ready origin=x"),
      }).reproduced,
    ).toBe(false);
    // …but an experiment that hits its own observation deadline is a finding.
    expect(
      reproVerdict({
        compile: accepted,
        runtime: runtime("timeout", "timeout|deadline exceeded after 9s"),
      }).reproduced,
    ).toBe(true);
  });

  test("a compile crash is the finding when nothing can run", () => {
    const v = reproVerdict({ compile: crashed });
    expect(v.reproduced).toBe(true);
    expect(v.signature).toContain("compiler-crash|");
  });

  test("ADVERSARIAL: the compiler now rejecting the table is NOT a reproduction", () => {
    const v = reproVerdict({
      expected: "runtime-fatal|boom",
      compile: rejected,
    });
    expect(v.reproduced).toBe(false);
    expect(v.signature).toBeNull();
    expect(v.summary).toMatch(
      /compiler now rejects.*Unknown parameter _fuzzBogusParam123/,
    );
  });

  test("ADVERSARIAL: an accepts-invalid finding is judged by the compiler alone", () => {
    const v = reproVerdict({
      expected: "accepts-invalid|bogus-value font accepted",
      compile: accepted,
    });
    expect(v.reproduced).toBe(true);
    expect(v.summary).toMatch(/still accepts/);
    const fixed = reproVerdict({
      expected: "accepts-invalid|bogus-value font accepted",
      compile: rejected,
    });
    expect(fixed.reproduced).toBe(false);
  });
});
