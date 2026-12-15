export interface RcViewingDistance {
  value?: number | null;
}

// Measured RC distance when available, otherwise desired distance clamped to max.
export const currentViewingDistanceCm = (
  rcViewingDistanceCm: RcViewingDistance | null | undefined,
  desired: number,
  max: number,
) => (rcViewingDistanceCm ? rcViewingDistanceCm.value : Math.min(desired, max));

// A present but invalid measurement is a failed trial input, not a reason to
// silently substitute desired or last-known distance. No RC signal retains
// the established desired/max fallback used by simulated/uncalibrated runs.
export const requireValidViewingDistanceCm = (
  rcViewingDistanceCm: RcViewingDistance | null | undefined,
  desired: number,
  max: number,
): number => {
  const value = currentViewingDistanceCm(rcViewingDistanceCm, desired, max);
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0)
    throw new Error(
      `viewingDistanceCm must be a positive finite number, got ${String(
        value,
      )}.`,
    );
  return value;
};
