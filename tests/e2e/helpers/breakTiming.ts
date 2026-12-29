export function describeResponseTime(seconds?: string) {
  if (!seconds?.trim()) return "missing";
  const ms = Number(seconds) * 1000;
  return Number.isFinite(ms) && ms >= 0 ? ms : "invalid";
}

// Only count intervals whose two callbacks were inside this presentation.
// The median callback interval estimates browser cadence, not panel refresh.
export function frameGaps(frames: number[], start: number, end: number) {
  const samples = frames.filter((time) => time >= start && time <= end);
  const intervals = samples.slice(1).map((time, i) => time - samples[i]);
  if (intervals.length < 3) return null;
  intervals.sort((a, b) => a - b);
  const cadence = intervals[Math.floor(intervals.length / 2)];
  if (cadence <= 0) return null;
  return {
    intervals: intervals.length,
    longestMs: intervals[intervals.length - 1],
    estimatedMissedCallbacks: intervals.reduce(
      (sum, delta) => sum + Math.max(0, Math.round(delta / cadence) - 1),
      0,
    ),
  };
}
