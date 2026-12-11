import { describe, expect, test } from "@jest/globals";
import { readFileSync } from "fs";

// The setup boundary is the legacy global-clock creation, after experimentInit's
// initialization work—not the moment the experimentInit function is entered.
describe("durationOf setup boundary wiring", () => {
  test("setup ends immediately before the legacy global clock is created", () => {
    const source = readFileSync("threshold.js", "utf8");
    const begin = source.indexOf("async function experimentInit()");
    const end = source.indexOf("function fileRoutineBegin", begin);
    expect(begin).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(begin);
    const init = source.slice(begin, end);
    const mark = init.lastIndexOf("markDurationOfSetup()");
    const legacyClock = init.indexOf("clock.global = new util.Clock()");

    expect(mark).toBeGreaterThan(init.indexOf("generateBoundingBoxPolies"));
    expect(mark).toBeLessThan(legacyClock);
    expect(legacyClock).toBeGreaterThan(-1);
  });
});
