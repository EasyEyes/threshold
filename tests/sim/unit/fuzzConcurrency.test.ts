import { describe, expect, test } from "@jest/globals";
import { mapWithConcurrency } from "../../../server/fuzz/concurrency";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("fuzz concurrency", () => {
  test("preserves result order and never exceeds the worker limit", async () => {
    let active = 0;
    let peak = 0;
    const lanes = new Set<number>();
    const result = await mapWithConcurrency(
      [30, 5, 20, 1, 10],
      2,
      async (n, _index, lane) => {
        active++;
        peak = Math.max(peak, active);
        lanes.add(lane);
        await sleep(n);
        active--;
        return n * 2;
      },
    );
    expect(result).toEqual([60, 10, 40, 2, 20]);
    expect(peak).toBe(2);
    expect(lanes).toEqual(new Set([0, 1]));
  });

  test("empty input and one worker work without special callers", async () => {
    expect(await mapWithConcurrency([], 3, async () => 1)).toEqual([]);
    expect(
      await mapWithConcurrency([1, 2], 1, async (n, index, lane) => {
        expect(lane).toBe(0);
        return n + index;
      }),
    ).toEqual([1, 3]);
  });

  test("ADVERSARIAL: rejects invalid concurrency instead of deadlocking", async () => {
    for (const limit of [0, -1, 1.5, NaN])
      await expect(
        mapWithConcurrency([1], limit, async (n) => n),
      ).rejects.toThrow(/concurrency|limit/i);
  });

  test("ADVERSARIAL: failure stops new work but waits for in-flight cleanup", async () => {
    let active = 0;
    let cleaned = false;
    const started: number[] = [];
    await expect(
      mapWithConcurrency([1, 2, 3, 4], 2, async (n) => {
        started.push(n);
        active++;
        if (n === 1) {
          await sleep(5);
          active--;
          throw new Error("boom");
        }
        await sleep(30);
        active--;
        cleaned = true;
        return n;
      }),
    ).rejects.toThrow("boom");
    expect(cleaned).toBe(true);
    expect(active).toBe(0);
    expect(started).not.toContain(4);
  });
});
