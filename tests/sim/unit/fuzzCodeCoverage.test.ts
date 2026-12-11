import { describe, test, expect } from "@jest/globals";
import {
  mergeCoverage,
  coverageSummary,
  newlyCoveredCount,
  slimCoverage,
} from "../../../server/fuzz/codeCoverage";

/* eslint-disable @typescript-eslint/no-explicit-any */
const file = (
  s: Record<string, number>,
  b: Record<string, number[]> = {},
): any => ({
  path: "/src/x.js",
  statementMap: Object.fromEntries(
    Object.keys(s).map((k) => [k, { start: { line: 1 }, end: { line: 1 } }]),
  ),
  fnMap: {},
  branchMap: Object.fromEntries(
    Object.keys(b).map((k) => [
      k,
      { loc: {}, locations: b[k].map(() => ({})) },
    ]),
  ),
  s,
  b,
  f: {},
});

describe("fuzz codeCoverage", () => {
  test("mergeCoverage sums statement and branch counters, keeps maps", () => {
    const a = { "/x.js": file({ 0: 1, 1: 0 }, { 0: [1, 0] }) };
    const b = { "/x.js": file({ 0: 2, 1: 0 }, { 0: [0, 3] }) };
    const m = mergeCoverage(a, b);
    expect(m["/x.js"].s).toEqual({ 0: 3, 1: 0 });
    expect(m["/x.js"].b).toEqual({ 0: [1, 3] });
    expect(m["/x.js"].statementMap).toBeDefined();
  });

  test("mergeCoverage tolerates empty and disjoint inputs", () => {
    expect(mergeCoverage({}, {})).toEqual({});
    const m = mergeCoverage({}, { "/y.js": file({ 0: 5 }) });
    expect(m["/y.js"].s["0"]).toBe(5);
  });

  test("slimCoverage drops bulky non-essential fields (inputSourceMap)", () => {
    const fat = {
      "/x.js": { ...file({ 0: 1 }), inputSourceMap: { huge: true } },
    };
    const slim = slimCoverage(fat);
    expect(slim["/x.js"].inputSourceMap).toBeUndefined();
    expect(slim["/x.js"].s).toEqual({ 0: 1 });
  });

  test("coverageSummary reports percentages", () => {
    const cov = { "/x.js": file({ 0: 1, 1: 0, 2: 4 }, { 0: [1, 0] }) };
    const sum = coverageSummary(cov);
    expect(sum.statements).toEqual({ covered: 2, total: 3, pct: 67 });
    expect(sum.branches).toEqual({ covered: 1, total: 2, pct: 50 });
  });

  test("newlyCoveredCount counts statements that went 0 → >0", () => {
    const before = { "/x.js": file({ 0: 1, 1: 0, 2: 0 }) };
    const after = { "/x.js": file({ 0: 2, 1: 7, 2: 0 }) };
    expect(newlyCoveredCount(before, after)).toBe(1);
    expect(newlyCoveredCount(after, after)).toBe(0);
  });

  test("newlyCoveredCount sees files absent before", () => {
    const after = { "/new.js": file({ 0: 3, 1: 0 }) };
    expect(newlyCoveredCount({}, after)).toBe(1);
  });
});
