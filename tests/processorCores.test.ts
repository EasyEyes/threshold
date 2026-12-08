import { effectiveProcessorCores } from "../components/processorCores";

const rcWith = (concurrency: unknown, computeRandomMHz?: unknown): any => ({
  concurrency: { value: concurrency },
  computeRandomMHz: { value: computeRandomMHz },
});

describe("effectiveProcessorCores", () => {
  test("a positive API-reported core count wins over the timing estimate", () => {
    expect(effectiveProcessorCores(rcWith(2, 100))).toEqual({
      cores: 2,
      estimatedBool: false,
    });
  });

  test.each([0, -1, null, undefined, NaN, Infinity])(
    "missing or invalid reported cores (%p) use the timing estimate",
    (concurrency) => {
      expect(effectiveProcessorCores(rcWith(concurrency, 1))).toEqual({
        cores: 2,
        estimatedBool: true,
      });
    },
  );

  test("the existing timing estimate is rounded exactly as before", () => {
    expect(effectiveProcessorCores(rcWith(0, 1.26))).toEqual({
      cores: 3,
      estimatedBool: true,
    });
  });

  test("a valid timing estimate that rounds to zero remains a zero estimate", () => {
    expect(effectiveProcessorCores(rcWith(0, 0.2))).toEqual({
      cores: 0,
      estimatedBool: true,
    });
  });

  test.each([0, -1, null, undefined, NaN, Infinity])(
    "an invalid timing estimate (%p) leaves cores unknown",
    (computeRandomMHz) => {
      expect(effectiveProcessorCores(rcWith(0, computeRandomMHz))).toEqual({
        cores: null,
        estimatedBool: false,
      });
    },
  );
});
