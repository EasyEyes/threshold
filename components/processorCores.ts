/**
 * Effective CPU-core count for compatibility evaluation and reporting.
 *
 * Prefer the browser's positive hardwareConcurrency value. When it is absent
 * or invalid, retain EasyEyes' existing random-number timing-loop estimate:
 * round(2 * computeRandomMHz). Unknown remains unknown when neither source is
 * usable; callers decide how an unknown count affects a positive minimum.
 */
export interface EffectiveProcessorCores {
  cores: number | null;
  estimatedBool: boolean;
}

export const effectiveProcessorCores = (
  rc: {
    concurrency?: { value?: unknown } | null;
    computeRandomMHz?: { value?: unknown } | null;
  } | null,
): EffectiveProcessorCores => {
  const reported = Number(rc?.concurrency?.value);
  if (Number.isFinite(reported) && reported > 0) {
    return { cores: reported, estimatedBool: false };
  }

  const computeRandomMHz = Number(rc?.computeRandomMHz?.value);
  if (Number.isFinite(computeRandomMHz) && computeRandomMHz > 0) {
    // A very slow device can legitimately round to zero. Keep that estimate:
    // zero is known and fails a positive minimum, unlike missing telemetry.
    return {
      cores: Math.round(2 * computeRandomMHz),
      estimatedBool: true,
    };
  }

  return { cores: null, estimatedBool: false };
};
