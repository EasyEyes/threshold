/**
 * Table-derived facts for the runtime oracles. The fuzzer knows the table,
 * so an oracle can be checked against what the glossary PROMISES instead of
 * a blind heuristic.
 */
import type { GlossarySpec } from "./glossaryAdapter";

const cell = (v: string | undefined): string => (v ?? "").trim();

/**
 * The most trials (good + bad) the runtime may run in any one block:
 * ceil(Σ conditionTrials × thresholdAllowedTrialRatio) over that block's
 * conditions — the bound threshold.js enforces (glossary:
 * thresholdAllowedTrialRatio). The observer's trial counts are block-local,
 * so the loosest block is used.
 *
 * Undefined when the table gives no basis: no `conditionTrials` row, a
 * blank/non-numeric cell, or a reading block (conditionTrials is ignored
 * there, so counts are not trials).
 */
export function allowedAttempts(
  rows: string[][],
  spec: GlossarySpec,
): number | undefined {
  const rowOf = (name: string) =>
    rows.find((r) => cell(r[0]).toLowerCase() === name.toLowerCase());
  const block = rowOf("block");
  const trialsRow = rowOf("conditionTrials");
  if (!block || !trialsRow) return undefined;
  const ratioRow = rowOf("thresholdAllowedTrialRatio");
  const kindRow = rowOf("targetKind");
  const defaultRatio = spec.params.find(
    (p) => p.name.toLowerCase() === "thresholdallowedtrialratio",
  )?.default;

  const sums = new Map<string, number>();
  for (let col = 2; col < block.length; col++) {
    const label = cell(block[col]);
    if (label === "") continue;
    const kind = cell(kindRow?.[col]).toLowerCase();
    if (["reading", "rsvpreading", "image"].includes(kind)) return undefined;
    const trialsText = cell(trialsRow[col]);
    if (trialsText === "") return undefined;
    const trials = Number(trialsText);
    if (!Number.isFinite(trials)) return undefined;
    const ratioText = cell(ratioRow?.[col]);
    const ratio = Number(ratioText === "" ? defaultRatio : ratioText);
    if (!Number.isFinite(ratio)) return undefined;
    sums.set(label, (sums.get(label) ?? 0) + Math.max(0, trials) * ratio);
  }
  const totals = [...sums.values()].map((s) => Math.ceil(s));
  return totals.length > 0 ? Math.max(...totals) : undefined;
}

/** Total nominal trials the table schedules (sum of conditionTrials over all
 * conditions). Undefined when it cannot be measured. */
export function scheduledTrials(rows: string[][]): number | undefined {
  const rowOf = (name: string) =>
    rows.find((r) => cell(r[0]).toLowerCase() === name);
  const row = rowOf("conditiontrials");
  const block = rowOf("block");
  if (!row) return undefined;
  let total = 0;
  let seen = 0;
  for (let col = 2; col < row.length; col++) {
    // A column without a block label is not a live condition.
    if (block && cell(block[col]) === "") continue;
    const text = cell(row[col]);
    if (text === "") continue;
    const n = Number(text);
    if (!Number.isFinite(n)) continue;
    total += Math.max(0, n);
    seen++;
  }
  return seen > 0 ? total : undefined;
}

/** A table whose scheduled trials exceed this cannot finish inside the per-run
 * wall clock, so it can only ever produce a "deadline exceeded" finding while
 * costing many minutes per attempt (e.g. 20 blocks × 10 trials = 200). */
export const MAX_SCHEDULED_TRIALS = 60;

/** Undefined / unmeasurable tables are not skipped: unknown is not heavy. */
export function isHeavyTable(rows: string[][]): boolean {
  const total = scheduledTrials(rows);
  return total !== undefined && total > MAX_SCHEDULED_TRIALS;
}

/** `responseMustTrackContinuouslyBool=TRUE` needs a real pointer that keeps up
 * with the moving crosshair. The simulator has none, so such a table always
 * stalls at the response phase: its stall says nothing about the experiment. */
export function requiresContinuousTracking(rows: string[][]): boolean {
  const row = rows.find(
    (r) => cell(r[0]).toLowerCase() === "responsemusttrackcontinuouslybool",
  );
  if (!row) return false;
  return row.slice(1).some((v) => cell(v).toLowerCase() === "true");
}
