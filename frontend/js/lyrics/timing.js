// Sorted LRC timestamps can repeat. Select the last line at or before the playhead.
export function lyricIndex(lines, time) {
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

// Line timing only. LRC files need not provide per-word timestamps.
export function linePhase(lines, index, time, end) {
  if (!lines[index]) return 0;
  const start = lines[index].time;
  const next = lines[index + 1]?.time ?? (Number.isFinite(end) && end > start ? end : start + 4);
  const length = Math.max(.1, next - start);
  return Math.min(1, Math.max(0, (time - start) / length));
}
