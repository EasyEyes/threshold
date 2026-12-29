// The character set records performance.now() in milliseconds. Cleanup
// clears the onset to zero, which is not a response window.
export function letterClickTimeSec(
  clickMs: number | undefined,
  onsetMs: number | undefined,
): number | undefined {
  if (
    onsetMs === undefined ||
    !Number.isFinite(onsetMs) ||
    onsetMs <= 0 ||
    clickMs === undefined ||
    !Number.isFinite(clickMs) ||
    clickMs < onsetMs
  )
    return undefined;
  return (clickMs - onsetMs) / 1000;
}

// Use the same ordered KeyPress list as key_resp.keys. An untimed key
// (e.g. a keypad message) must not shift later times onto earlier keys.
export function letterResponseTimes(keys: readonly { rt?: number }[]) {
  const times = keys.map(({ rt }) =>
    rt !== undefined && Number.isFinite(rt) && rt >= 0 ? rt : undefined,
  );
  return times.some((rt) => rt !== undefined) ? times.join(",") : undefined;
}
