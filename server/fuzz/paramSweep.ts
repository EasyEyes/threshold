/**
 * Parameter sweep: systematic where the random generator is statistical.
 * For each parameter (least-fuzzed first) take its first few non-current
 * pool values and build base-table + that one change. The first base the
 * compiler accepts wins, so every parameter is tried in a table where it
 * applies. A finding's table is then minimal by construction.
 *
 * Nothing here knows a parameter name: order, values and "does the runtime
 * read it?" all come from the glossary and from scanning the sources.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import type { GlossarySpec, ParamSpec } from "./glossaryAdapter";
import { valuePool } from "./glossaryAdapter";
import {
  insertCondition,
  insertGlobal,
  paramsInTable,
  parseCsv,
  toCsv,
} from "./tableGen";
import type { CompileOutcome } from "./tier1";

export interface SweepBase {
  name: string;
  csv: string;
}

export interface SweepCandidate {
  /** Stable per (param, value): names artifacts and the saved table. */
  genSeed: number;
  /** `sweep-<param>=<value>` — filename-safe; the ledger remembers it. */
  label: string;
  param: string;
  value: string;
  base: string;
  csv: string;
  params: string[];
}

export interface SweepRejection {
  label: string;
  param: string;
  value: string;
  /** The first base's table with the value set (what the compiler saw). */
  csv: string;
  errors: string[];
  crashed: boolean;
}

export interface SweepOptions {
  bases: SweepBase[];
  spec: GlossarySpec;
  counts: Map<string, number>;
  compile: (csv: string) => Promise<CompileOutcome>;
  /** Distinct non-current values tried per parameter. */
  valuesPerParam?: number;
  /** Stop after this many runnable candidates. */
  limit?: number;
  /** Keep only parameters this accepts (e.g. the runtime reads them). */
  include?: (p: ParamSpec) => boolean;
  /** Labels already tried (Ledger.sweptLabels) — resume without repeats. */
  done?: Set<string>;
}

export interface SweepResult {
  candidates: SweepCandidate[];
  rejected: SweepRejection[];
}

/** FNV-1a, 32-bit: a stable seed for a (param, value) pair. */
export function stableHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Parameter names that appear as whole string literals in the code the
 *  browser runs (components/ and the root experiment script) — i.e. the ones
 *  a simulated run can observe. Names built at runtime are not detected. */
export function runtimeReadParams(repoRoot: string): Set<string> {
  const names = new Set<string>();
  const scan = (file: string) => {
    if (!existsSync(file)) return;
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/"([^"\n]+)"|'([^'\n]+)'/g))
      names.add(m[1] ?? m[2]);
  };
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) {
        if (!/node_modules|__tests__/.test(f)) walk(p);
      } else if (/\.(js|ts)$/.test(f) && !/\.(test|spec)\./.test(f)) scan(p);
    }
  };
  walk(join(repoRoot, "components"));
  for (const f of readdirSync(repoRoot))
    if (f.endsWith(".js")) scan(join(repoRoot, f));
  return names;
}

/** Set one parameter in a table: replace its non-empty cells if it has a
 *  row, else insert one (globals above the block row, conditions below). */
export function setParam(
  rows: string[][],
  name: string,
  value: string,
  scope: "global" | "condition",
): string[][] {
  const out = rows.map((r) => [...r]);
  const row = out.find((r) => (r[0] ?? "").trim() === name);
  if (row) {
    for (let col = 1; col < row.length; col++)
      if ((row[col] ?? "") !== "") row[col] = value;
    return out;
  }
  return scope === "global"
    ? insertGlobal(out, name, value)
    : insertCondition(out, name, () => value) ?? out;
}

/** Booleans and categorical switch code paths; numbers mostly scale. */
const TYPE_RANK = [
  "boolean",
  "categorical",
  "multicategorical",
  "integer",
  "numerical",
  "2*numerical",
  "4*numerical",
  "text",
];

/** Non-current values, most revealing first: 0, then the largest magnitudes
 *  (big before tiny; the compiler's range check and the runtime's degenerate
 *  cases), negatives before positives at equal size. */
function sweepValues(p: ParamSpec, current: Set<string>): string[] {
  const fresh = valuePool(p).filter((v) => !current.has(v));
  if (p.type !== "numerical" && p.type !== "integer") return fresh;
  const magnitude = (v: string) => {
    const n = Math.abs(Number(v));
    return n > 0 ? -Math.abs(Math.log10(n)) : -Infinity;
  };
  return [...fresh].sort(
    (a, b) =>
      (a === b ? 0 : magnitude(a) - magnitude(b)) ||
      Math.abs(Number(b)) - Math.abs(Number(a)) ||
      Number(a) - Number(b) ||
      a.localeCompare(b),
  );
}

const labelOf = (param: string, value: string) =>
  `sweep-${param}=${
    value.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 40) || "v"
  }`;

export async function sweepCandidates(o: SweepOptions): Promise<SweepResult> {
  const valuesPerParam = o.valuesPerParam ?? 2;
  const limit = o.limit ?? 25;
  const counts = o.counts;
  const rank = (p: ParamSpec) => {
    const i = TYPE_RANK.indexOf(p.type);
    return i < 0 ? TYPE_RANK.length : i;
  };
  const params = o.spec.params
    .filter((p) => !o.include || o.include(p))
    .sort(
      (a, b) =>
        (counts.get(a.name) ?? 0) - (counts.get(b.name) ?? 0) ||
        rank(a) - rank(b) ||
        a.name.localeCompare(b.name),
    );
  const bases = o.bases.map((b) => {
    const rows = parseCsv(b.csv);
    return { name: b.name, rows, normalized: toCsv(rows) };
  });
  const candidates: SweepCandidate[] = [];
  const rejected: SweepRejection[] = [];
  for (const p of params) {
    const current = new Set<string>();
    for (const b of bases) {
      const row = b.rows.find((r) => (r[0] ?? "").trim() === p.name);
      if (row)
        for (let col = 1; col < row.length; col++) current.add(row[col] ?? "");
    }
    for (const value of sweepValues(p, current).slice(0, valuesPerParam)) {
      const label = labelOf(p.name, value);
      if (o.done?.has(label)) continue;
      let firstFailure: SweepRejection | undefined;
      let accepted = false;
      for (const b of bases) {
        const rows = setParam(b.rows, p.name, value, p.scope);
        const csv = toCsv(rows);
        if (csv === b.normalized) continue;
        const out = await o.compile(csv);
        if (out.outcome === "accepted") {
          candidates.push({
            genSeed: stableHash(`${p.name}=${value}`),
            label,
            param: p.name,
            value,
            base: b.name,
            csv,
            params: paramsInTable(rows, o.spec),
          });
          accepted = true;
          break;
        }
        firstFailure ??= {
          label,
          param: p.name,
          value,
          csv,
          errors: out.errors,
          crashed: out.outcome === "crashed",
        };
      }
      // No failure either = the value was already current in every base.
      if (!accepted && firstFailure) rejected.push(firstFailure);
      if (candidates.length >= limit) return { candidates, rejected };
    }
  }
  return { candidates, rejected };
}
