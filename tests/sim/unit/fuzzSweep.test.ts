import { describe, test, expect, beforeEach } from "@jest/globals";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { isFuzzArtifact, sweepFuzzArtifacts } from "../../../server/fuzz/sweep";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fuzz-sweep-"));
});

describe("fuzz artifact sweep", () => {
  test("prefix is exact: only fuzz-TMP- entries are artifacts", () => {
    expect(isFuzzArtifact("fuzz-TMP-777.csv")).toBe(true);
    expect(isFuzzArtifact("fuzz-TMP-777")).toBe(true);
    expect(isFuzzArtifact("fuzz-TMPx.csv")).toBe(false);
    expect(isFuzzArtifact("fuzzer-TMP-1.csv")).toBe(false);
    expect(isFuzzArtifact("letter-sim.csv")).toBe(false);
  });

  test("ADVERSARIAL: a live sibling fuzzer's artifacts are spared; a dead owner's are swept", () => {
    // Two fuzzers share this working copy (e.g. RUN_E2E fuzzSmoke while a
    // batch runs). Each sweeps fuzz-TMP-* at start and exit, so one deletes
    // the other's in-flight table and build → false build-failed findings.
    // Artifacts must carry their owner (fuzz-TMP-<pid>-<seed>) and only
    // artifacts whose owner is gone may be swept by someone else.
    const mine = `fuzz-TMP-${process.pid}-7`; // this test process is alive
    const dead = "fuzz-TMP-999999-7"; // owner pid no longer running
    const legacy = "fuzz-TMP-7300"; // no owner to vouch for it
    for (const name of [mine, dead, legacy]) {
      writeFileSync(join(root, `${name}.csv`), "x");
      mkdirSync(join(root, name));
    }
    expect(sweepFuzzArtifacts([root])).toBe(4);
    expect(existsSync(join(root, `${mine}.csv`))).toBe(true);
    expect(existsSync(join(root, mine))).toBe(true);
    for (const name of [dead, legacy]) {
      expect(existsSync(join(root, `${name}.csv`))).toBe(false);
      expect(existsSync(join(root, name))).toBe(false);
    }
  });

  test("removes stale fuzz tables and build dirs, keeps everything else", () => {
    writeFileSync(join(root, "fuzz-TMP-1.csv"), "x");
    writeFileSync(join(root, "letter-sim.csv"), "keep");
    mkdirSync(join(root, "fuzz-TMP-1"));
    writeFileSync(join(root, "fuzz-TMP-1", "index.html"), "x");
    mkdirSync(join(root, "letter-sim"));

    expect(sweepFuzzArtifacts([root])).toBe(2);
    expect(existsSync(join(root, "fuzz-TMP-1.csv"))).toBe(false);
    expect(existsSync(join(root, "fuzz-TMP-1"))).toBe(false);
    expect(existsSync(join(root, "letter-sim.csv"))).toBe(true);
    expect(existsSync(join(root, "letter-sim"))).toBe(true);
  });

  test("ADVERSARIAL: never descends into non-artifact directories", () => {
    mkdirSync(join(root, "some-experiment"));
    writeFileSync(join(root, "some-experiment", "fuzz-TMP-9.csv"), "keep");
    expect(sweepFuzzArtifacts([root])).toBe(0);
    expect(existsSync(join(root, "some-experiment", "fuzz-TMP-9.csv"))).toBe(
      true,
    );
  });

  test("missing directories are tolerated (examples/generated may not exist)", () => {
    expect(sweepFuzzArtifacts([join(root, "nope")])).toBe(0);
  });

  test("ADVERSARIAL: a symlink named like an artifact is unlinked, not followed", () => {
    const target = join(root, "real-dir");
    mkdirSync(target);
    writeFileSync(join(target, "keep.txt"), "keep");
    const link = join(root, "fuzz-TMP-link");
    try {
      symlinkSync(target, link);
    } catch {
      return; // symlinks unavailable on this filesystem: nothing to assert
    }
    sweepFuzzArtifacts([root]);
    expect(existsSync(link)).toBe(false);
    expect(existsSync(join(target, "keep.txt"))).toBe(true);
    rmSync(target, { recursive: true, force: true });
  });
});
