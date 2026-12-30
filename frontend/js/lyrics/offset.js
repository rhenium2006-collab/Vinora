const key = "omni_lyric_offsets";

function trackKey(track) {
  return track?.id ?? track?.file_path ?? (track?.raw_id != null ? track.source + ":" + track.raw_id : null);
}

export function loadOffset(track) {
  const id = trackKey(track);
  if (id == null) return 0;
  try {
    const value = JSON.parse(localStorage.getItem(key) || "{}")[id];
    return Number.isFinite(value) ? value : 0;
  } catch { return 0; }
}

export function storeOffset(track, seconds) {
  const id = trackKey(track);
  if (id == null) return false;
  try {
    const map = JSON.parse(localStorage.getItem(key) || "{}");
    if (!seconds) delete map[id];
    else map[id] = seconds;
    localStorage.setItem(key, JSON.stringify(map));
    return true;
  } catch { return false; }
}

export function stamp(seconds) {
  const n = Math.max(0, Math.round(seconds * 10));
  return Math.floor(n / 600) + ":" + (n % 600 / 10).toFixed(1).padStart(4, "0");
}
