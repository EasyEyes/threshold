/**
 * Fuzz artifacts in `examples/` all share the strict `fuzz-TMP-` prefix
 * (tables/ and generated/) and are named `fuzz-TMP-<owner pid>-<seed>`.
 * Several fuzzers may share one working copy (a manual batch while the test
 * suite runs its fuzzSmoke e2e), and each sweeps at start and exit — so a
 * sweep may only remove artifacts whose owner is gone, or its own. A killed
 * run must still never leak a table into a later plain `npm run examples`.
 * Owner-less names predate the scheme and are always swept. Only
 * prefix-exact top-level entries are touched.
 */
import { existsSync, lstatSync, readdirSync, rmSync, unlinkSync } from "fs";
import { join } from "path";

export const FUZZ_TMP_PREFIX = "fuzz-TMP-";

export function isFuzzArtifact(name: string): boolean {
  return name.startsWith(FUZZ_TMP_PREFIX);
}

export function fuzzArtifactName(ownerPid: number, seed: number): string {
  return `${FUZZ_TMP_PREFIX}${ownerPid}-${seed}`;
}

const OWNER_PID = /^fuzz-TMP-(\d+)-/;

const ownerPidOf = (name: string): number | null => {
  const m = OWNER_PID.exec(name);
  return m ? Number(m[1]) : null;
};

/** Signal 0 probe: true when `pid` is running (EPERM = alive, not ours). */
export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

export interface SweepOptions {
  /** The calling fuzzer's pid: its own leftovers are always swept. */
  ownerPid?: number;
}

/** Remove the `fuzz-TMP-*` entries in `dirs` that no live fuzzer owns.
 *  Returns the count removed. */
export function sweepFuzzArtifacts(
  dirs: string[],
  options: SweepOptions = {},
): number {
  let removed = 0;
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (!isFuzzArtifact(name)) continue;
      const owner = ownerPidOf(name);
      if (owner !== null && owner !== options.ownerPid && processAlive(owner))
        continue;
      const p = join(dir, name);
      try {
        // Never recurse through a symlink: unlink the link itself.
        if (lstatSync(p).isSymbolicLink()) unlinkSync(p);
        else rmSync(p, { recursive: true, force: true });
        removed++;
      } catch {
        // A concurrent run may have swept it first.
      }
    }
  }
  return removed;
}

/** Sweep once at exit (also reached via the SIGINT/SIGTERM handlers that
 *  devServer installs), so a clean shutdown leaves no artifacts behind. */
export function sweepOnExit(dirs: string[], options: SweepOptions = {}): void {
  process.on("exit", () => {
    sweepFuzzArtifacts(dirs, options);
  });
}
