import { describe, expect, test, beforeEach, afterEach } from "@jest/globals";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { writeFileAtomic } from "../../../examples/atomicWrite";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "atomic-write-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("writeFileAtomic (shared caches read by concurrent builds)", () => {
  test("writes the content and leaves no temp file behind", () => {
    const target = join(dir, "glossary.json");
    writeFileAtomic(target, '{"v":1}');
    writeFileAtomic(target, '{"v":2}');
    expect(readFileSync(target, "utf8")).toBe('{"v":2}');
    expect(readdirSync(dir)).toEqual(["glossary.json"]);
  });

  test("stages a SIBLING file, then renames it over the target", () => {
    // rename is atomic only within one filesystem: a temp file elsewhere
    // (os.tmpdir()) would be a cross-device copy, not an atomic replace.
    const calls: string[] = [];
    writeFileAtomic(join(dir, "nested", "cache.json"), "x", {
      writeFileSync: (p: string) => void calls.push(`write ${p}`),
      renameSync: (a: string, b: string) =>
        void calls.push(`rename ${a} -> ${b}`),
    });
    const [, written] = calls[0].split(" ");
    expect(dirname(written)).toBe(join(dir, "nested"));
    expect(calls[1]).toBe(
      `rename ${written} -> ${join(dir, "nested", "cache.json")}`,
    );
  });

  test("ADVERSARIAL: a failed write never renames, so readers keep the old content", () => {
    const target = join(dir, "cache.json");
    writeFileSync(target, "old");
    let renamed = false;
    expect(() =>
      writeFileAtomic(target, "new", {
        writeFileSync: () => {
          throw new Error("ENOSPC");
        },
        renameSync: () => {
          renamed = true;
        },
      }),
    ).toThrow("ENOSPC");
    expect(renamed).toBe(false);
    expect(readFileSync(target, "utf8")).toBe("old");
  });

  test("creates missing parent directories like a plain cache write would need", () => {
    const target = join(dir, "a", "b", "cache.json");
    writeFileAtomic(target, "x");
    expect(readFileSync(target, "utf8")).toBe("x");
  });
});
