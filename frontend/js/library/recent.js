import { bindLabel, uiText } from "../core/i18n.js";
import { state, audio, $ } from "../core/state.js";
import { openConfirmDialog } from "../core/ui.js";
import { renderTrackList } from "./tracks.js";
import { playFromList } from "../player/playback.js";
import { setPlayBtnState, setPlayLoadingState } from "../player/controls.js";

// Keep listening history on this device, separate from the shared playlist file.
let listeningHistory = [];
try {
  const saved = JSON.parse(localStorage.getItem("omni_recent") || "[]");
  if (Array.isArray(saved)) listeningHistory = saved.slice(0, 50);
} catch {}

export function renderRecent() {
  bindLabel($("recent-summary"), "textContent", () => listeningHistory.length
    ? uiText("最近听过的 {0} 首歌曲 · 仅保存在此设备", listeningHistory.length)
    : uiText("播放歌曲后会出现在这里"));
  $("recent-play").disabled = $("recent-clear").disabled = !listeningHistory.length;
  renderTrackList($("recent-tracks"), listeningHistory);
}
$("recent-play").addEventListener("click", () => playFromList(listeningHistory, 0));
$("recent-clear").addEventListener("click", async () => {
  if (!await openConfirmDialog(uiText("清空最近播放"), uiText("清空此设备的播放记录？歌曲、收藏和播放队列将保留。"))) return;
  listeningHistory = [];
  try { localStorage.removeItem("omni_recent"); } catch {}
  renderRecent();
});

function rememberPlayback(track) {
  if (!track?.id || listeningHistory[0]?.id === track.id) return;
  listeningHistory = [track, ...listeningHistory.filter(t => t.id !== track.id)].slice(0, 50);
  try {
    // Only persist app-relative playback URLs, never signed external links.
    const safe = listeningHistory.filter(t => t.play_url?.startsWith("/api/") && !t.play_url.includes("url="));
    localStorage.setItem("omni_recent", JSON.stringify(safe));
  } catch {}
  if (state.view === "recent") renderRecent();
}

audio.addEventListener("playing", () => {
  setPlayLoadingState(false);
  setPlayBtnState(true);
  rememberPlayback(state.currentTrack);
  if (state.currentTrack && state.currentTrack.source !== "local") {
    bindLabel($("btn-decoder-pill"), "textContent", () => uiText("在线流媒体"));
  }
});
