/**
 * Istanbul coverage merging for the fuzz runtime tier (phase-2 item 1).
 *
 * The dev server is spawned with EE_COVERAGE=1 (server/coverage/istanbulPlugin
 * instruments the dev transforms), the in-page window.__coverage__ is harvested
 * at run end, and per-run objects are merged here. Kept dependency-free: istanbul's JSON
 * shape is stable ({path: {statementMap, fnMap, branchMap, s, b, f}}), and
 * merging is just per-key summation — the maps are identical across runs of
 * the same instrumented build, so they are taken from first sight.
 */
export interface IstanbulFileCoverage {
  path?: string;
  statementMap?: Record<string, unknown>;
  fnMap?: Record<string, unknown>;
  branchMap?: Record<string, unknown>;
  s?: Record<string, number>;
  b?: Record<string, number[]>;
  f?: Record<string, number>;
  [k: string]: unknown;
}
export type IstanbulCoverage = Record<string, IstanbulFileCoverage>;

const KEEP = ["statementMap", "fnMap", "branchMap", "s", "b", "f"] as const;

/** Strip bulky non-essential fields (e.g. inputSourceMap) before persisting. */
export function slimCoverage(cov: IstanbulCoverage): IstanbulCoverage {
  const out: IstanbulCoverage = {};
  for (const [file, fc] of Object.entries(cov)) {
    const slim: IstanbulFileCoverage = { path: file };
    for (const k of KEEP) if (fc[k] !== undefined) (slim as any)[k] = fc[k];
    out[file] = slim;
  }
  return out;
}

/** Sum statement/branch/fn counters of two coverage objects (mutates none). */
export function mergeCoverage(
  a: IstanbulCoverage,
  b: IstanbulCoverage,
): IstanbulCoverage {
  const out: IstanbulCoverage = {};
  for (const file of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const fa = a[file];
    const fb = b[file];
    if (!fa) {
      out[file] = { ...fb! };
      continue;
    }
    if (!fb) {
      out[file] = { ...fa };
      continue;
    }
    const merged: IstanbulFileCoverage = { ...fa };
    for (const key of ["s", "f"] as const) {
      const ma = (fa[key] ?? {}) as Record<string, number>;
      const mb = (fb[key] ?? {}) as Record<string, number>;
      const m: Record<string, number> = { ...ma };
      for (const k of Object.keys(mb)) m[k] = (m[k] ?? 0) + mb[k];
      (merged as any)[key] = m;
    }
    const ba = (fa.b ?? {}) as Record<string, number[]>;
    const bb = (fb.b ?? {}) as Record<string, number[]>;
    const bm: Record<string, number[]> = {};
    for (const k of new Set([...Object.keys(ba), ...Object.keys(bb)])) {
      const xa = ba[k] ?? [];
      const xb = bb[k] ?? [];
      bm[k] = xa.map((v, i) => v + (xb[i] ?? 0));
      for (let i = xa.length; i < xb.length; i++) bm[k].push(xb[i]);
    }
    merged.b = bm;
    out[file] = merged;
  }
  return out;
}

export interface CoverageFraction {
  covered: number;
  total: number;
  pct: number;
}

const pct = (covered: number, total: number) =>
  total === 0 ? 100 : Math.round((covered / total) * 100);

/** Statement/branch/fn coverage fractions across all files. */
export function coverageSummary(cov: IstanbulCoverage): {
  statements: CoverageFraction;
  branches: CoverageFraction;
  functions: CoverageFraction;
} {
  let sC = 0,
    sT = 0,
    bC = 0,
    bT = 0,
    fC = 0,
    fT = 0;
  for (const fc of Object.values(cov)) {
    for (const v of Object.values(fc.s ?? {})) {
      sT++;
      if (v > 0) sC++;
    }
    for (const counts of Object.values(fc.b ?? {}))
      for (const v of counts) {
        bT++;
        if (v > 0) bC++;
      }
    for (const v of Object.values(fc.f ?? {})) {
      fT++;
      if (v > 0) fC++;
    }
  }
  return {
    statements: { covered: sC, total: sT, pct: pct(sC, sT) },
    branches: { covered: bC, total: bT, pct: pct(bC, bT) },
    functions: { covered: fC, total: fT, pct: pct(fC, fT) },
  };
}

/** Statements covered in `after` but not in `before` (files count too). */
export function newlyCoveredCount(
  before: IstanbulCoverage,
  after: IstanbulCoverage,
): number {
  let n = 0;
  for (const [file, fa] of Object.entries(after)) {
    const fb = before[file];
    for (const [k, v] of Object.entries(fa.s ?? {}))
      if (v > 0 && !((fb?.s ?? {})[k] > 0)) n++;
  }
  return n;
}
