import { describe, test, expect } from "@jest/globals";
import { simulate } from "../../../server/simulate";
import { coverageSummary } from "../../../server/fuzz/codeCoverage";

const RUN_E2E = process.env.RUN_E2E === "1";
(RUN_E2E ? describe : describe.skip)("istanbul coverage tier", () => {
  test("coverageBool run harvests __coverage__ from the instrumented dev server", async () => {
    const r = await simulate("letter-sim", {
      seed: 1,
      headless: true,
      coverageBool: true,
    });
    expect(r.status).toBe("completed");
    expect(r.coverage).toBeDefined();
    const files = Object.keys(r.coverage!);
    // threshold.js + components/** are the instrumented roots
    expect(files.some((f) => /threshold\.js$/.test(f))).toBe(true);
    expect(files.some((f) => /components\//.test(f))).toBe(true);
    const sum = coverageSummary(r.coverage!);
    expect(sum.statements.total).toBeGreaterThan(1000);
    expect(sum.statements.covered).toBeGreaterThan(0);
    expect(sum.branches.total).toBeGreaterThan(0);
  }, 240_000);
});
