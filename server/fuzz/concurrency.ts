/**
 * Run async work with a bounded, stable set of worker lanes. Results retain
 * input order; lane ids let callers allocate non-overlapping ports/resources.
 * On failure no new work starts, but in-flight work finishes before rejecting
 * so browser/server cleanup cannot race the caller's exit handlers.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number, lane: number) => Promise<R>,
): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1)
    throw new Error(
      `concurrency limit must be a positive integer, got ${limit}`,
    );
  const results = new Array<R>(items.length);
  let next = 0;
  let firstError: unknown;
  let failed = false;

  const runLane = async (lane: number): Promise<void> => {
    while (!failed) {
      const index = next++;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index], index, lane);
      } catch (err) {
        if (!failed) firstError = err;
        failed = true;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, (_, lane) =>
      runLane(lane),
    ),
  );
  if (failed) throw firstError;
  return results;
}
