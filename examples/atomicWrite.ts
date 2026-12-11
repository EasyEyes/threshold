import { mkdirSync, renameSync, writeFileSync } from "fs";
import { basename, dirname, join } from "path";

export interface AtomicFs {
  writeFileSync(path: string, data: string): void;
  renameSync(from: string, to: string): void;
}

/**
 * Replace a file's contents so a concurrent reader sees either the whole old
 * file or the whole new one, never a half-written one: write a SIBLING temp
 * file (same filesystem — rename is only atomic within one), then rename it
 * over the target. For files shared by parallel builds, e.g. the resource
 * caches under examples/.cache.
 */
export function writeFileAtomic(
  path: string,
  data: string,
  fs: AtomicFs = { writeFileSync, renameSync },
): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = join(
    dirname(path),
    `.${basename(path)}.${process.pid}.${Date.now()}.tmp`,
  );
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, path);
}
