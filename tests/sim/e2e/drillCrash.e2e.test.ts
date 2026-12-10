import { spawnSync } from "child_process";
import { describe, test, expect } from "@jest/globals";
import { resolve } from "path";

const RUN_E2E = process.env.RUN_E2E === "1";
(RUN_E2E ? describe : describe.skip)("drillSim crash handling", () => {
  // `qa` is not a sim table (no simulateParticipantBool): simulate() rejects
  // after its startup timeout instead of returning a failed result — the
  // exact path that used to crash drillSim with an unhandled rejection.
  test("simulate() throw → FAILED line + exit 2, not an uncaught stack", () => {
    const res = spawnSync(
      "node",
      ["--experimental-strip-types", "server/drillSim.ts", "qa", "2"],
      {
        cwd: resolve(__dirname, "../../.."),
        encoding: "utf8",
        timeout: 400_000,
      },
    );
    expect(res.status).not.toBe(null);
    expect(res.status).toBe(2);
    const out = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
    expect(out).toMatch(/drill: FAILED.*simulate threw/is);
    expect(out).not.toMatch(/^\s+at \S+ \(.*:\d+:\d+\)$/m); // no raw stack frames
  }, 420_000);
});
