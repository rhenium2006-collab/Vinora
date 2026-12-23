import { bindLabel, uiText } from "../core/i18n.js";
import { state, audio, $, reducedMotion } from "../core/state.js";
import {
  SVG_PLAY,
  SVG_PAUSE,
  SVG_MODE_LIST,
  SVG_MODE_SINGLE,
  SVG_MODE_SHUFFLE,
  SVG_SPINNER,
} from "../core/icons.js";
import { el, showToast, formatTime } from "../core/ui.js";
import { saveLastPlaybackSession, playNextTrack } from "./playback.js";
import { syncActiveLyric } from "../lyrics/sync.js";
import { syncNpRangePct } from "../now-playing/controls.js";

export function setPlayBtnState(isPlaying) {
  document.body.classList.toggle("audio-playing", isPlaying);
  $("btn-play").setAttribute("aria-label", isPlaying ? uiText("暂停") : uiText("播放"));
  $("btn-play").innerHTML = isPlaying ? SVG_PAUSE : SVG_PLAY;
  if ($("btn-np-play")) {
    $("btn-np-play").innerHTML = isPlaying
      ? '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
      : '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  }
  $("np-cover-box")?.classList.toggle("is-playing", Boolean(isPlaying));
}
export function setPlayLoadingState(isLoading) {
  const btn = $("btn-play");
  const npBtn = $("btn-np-play");
  if (btn) {
    btn.classList.toggle("is-loading", Boolean(isLoading));
    if (isLoading) btn.innerHTML = SVG_SPINNER;
  }
  if (npBtn) {
    npBtn.classList.toggle("is-loading", Boolean(isLoading));
    if (isLoading) npBtn.innerHTML = SVG_SPINNER;
  }
}
// Periodic Marquee Scroll for Overflowing Titles
const _marqueeTimers = new Map();

function updateMarquee(wrapId, textId) {
  const wrap = $(wrapId);
  const elText = $(textId);
  if (!wrap || !elText || reducedMotion.matches) return;

  if (_marqueeTimers.has(wrapId)) {
    clearTimeout(_marqueeTimers.get(wrapId));
    _marqueeTimers.delete(wrapId);
  }
  elText.style.transition = "none";
  elText.style.transform = "translateX(0px)";
  wrap.classList.remove("is-overflowing");

  requestAnimationFrame(() => {
    const overflow = elText.scrollWidth - wrap.clientWidth;
    if (overflow <= 6) return;
    wrap.classList.add("is-overflowing");
    const dist = overflow + 16;
    const durMs = Math.max(2500, dist * 28);

    const runCycle = () => {
      elText.style.transition = `transform ${durMs}ms linear`;
      elText.style.transform = `translateX(-${dist}px)`;
      const t1 = setTimeout(() => {
        elText.style.transition = "transform 600ms ease-out";
        elText.style.transform = "translateX(0px)";
        const t2 = setTimeout(runCycle, 3200);
        _marqueeTimers.set(wrapId, t2);
      }, durMs + 1600);
      _marqueeTimers.set(wrapId, t1);
    };

    const t0 = setTimeout(runCycle, 2000);
    _marqueeTimers.set(wrapId, t0);
  });
}

export function refreshTitleMarquees() {
  updateMarquee("player-title-wrap", "player-title");
  updateMarquee("np-title-wrap", "np-title");
}

export function syncPlayModeUI() {
  const names = { list: uiText("列表循环"), single: uiText("单曲循环"), shuffle: uiText("随机播放") };
  const icons = { list: SVG_MODE_LIST, single: SVG_MODE_SINGLE, shuffle: SVG_MODE_SHUFFLE };
  const icon = icons[state.playMode] || SVG_MODE_LIST;
  const title = uiText("播放模式：{0}", names[state.playMode]);
  const isActive = state.playMode !== "list";

  if ($("btn-mode")) {
    $("btn-mode").innerHTML = icon;
    $("btn-mode").title = title;
    $("btn-mode").classList.toggle("mode-active", isActive);
  }
  if ($("btn-np-mode")) {
    $("btn-np-mode").innerHTML = icon;
    $("btn-np-mode").title = title;
    $("btn-np-mode").classList.toggle("mode-active", isActive);
  }
}

$("btn-mode").addEventListener("click", () => {
  const modes = ["list", "single", "shuffle"];
  const names = { list: uiText("列表循环"), single: uiText("单曲循环"), shuffle: uiText("随机播放") };
  const next = modes[(modes.indexOf(state.playMode) + 1) % modes.length];
  state.playMode = next;
  syncPlayModeUI();
  showToast(uiText("播放模式：{0}", names[next]));
});

audio.addEventListener("waiting", () => {
  if (audio.src && state.currentTrack) setPlayLoadingState(true);
});

audio.addEventListener("canplay", () => {
  setPlayLoadingState(false);
  setPlayBtnState(!audio.paused);
});

audio.addEventListener("pause", () => {
  setPlayLoadingState(false);
  setPlayBtnState(false);
});
export function getTrackVideoUrl(track) {
  if (!track) return "";
  if (track.source === "bilibili") {
    if (track.external_url) return track.external_url;
    const raw = (track.raw_id || track.id || "").replace(/^bili_/, "").split("::")[0];
    return raw ? `https://www.bilibili.com/video/${raw}` : "";
  }
  if (track.source === "youtube") {
    if (track.external_url) return track.external_url;
    const raw = (track.raw_id || track.id || "").replace(/^yt_/, "");
    return raw ? `https://www.youtube.com/watch?v=${raw}` : "";
  }
  return "";
}

export function syncWatchVideoBtn(track) {
  const url = getTrackVideoUrl(track);
  $("btn-watch-video")?.classList.toggle("hidden", !url);
}

export function openExternalUrl(url) {
  if (!url) return;
  if (window.webkit?.messageHandlers?.omniNative) {
    window.webkit.messageHandlers.omniNative.postMessage({ action: "openUrl", url });
  } else {
    window.open(url, "_blank", "noopener");
  }
}

audio.addEventListener("error", () => {
  if (!audio.src || !state.currentTrack) return;
  setPlayLoadingState(false);
  setPlayBtnState(false);
  bindLabel($("btn-decoder-pill"), "textContent", () => uiText("音源不可用"));
  if (getTrackVideoUrl(state.currentTrack)) {
    showToast(uiText("该曲目音频流暂不可用，可点击「看视频」在浏览器打开"));
  } else {
    showToast(state.currentTrack.source === "local" ? uiText("无法播放，请检查文件是否存在或重新扫描") : uiText("音源暂不可用，请尝试其他平台"));
  }
});

$("btn-watch-video")?.addEventListener("click", () => {
  const url = getTrackVideoUrl(state.currentTrack);
  if (url) openExternalUrl(url);
});

audio.addEventListener("ended", playNextTrack);
audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  if (state.currentTrack?.end_time && state.currentTrack.end_time > 0 && audio.currentTime >= state.currentTrack.end_time) {
    playNextTrack({ type: "ended" });
    return;
  }
  const curStr = formatTime(audio.currentTime);
  const totStr = formatTime(audio.duration);
  const pct = String((audio.currentTime / audio.duration) * 100);
  $("time-current").textContent = curStr;
  $("time-total").textContent = totStr;
  $("seek-bar").value = pct;
  syncNpRangePct($("seek-bar"));
  if ($("np-time-current")) {
    $("np-time-current").textContent = curStr;
    $("np-time-total").textContent = totStr;
    $("np-seek-bar").value = pct;
    syncNpRangePct($("np-seek-bar"));
  }
  syncActiveLyric(audio.currentTime);
  saveLastPlaybackSession(false);
});

const seekHint = el("output", { id: "seek-hint", className: "hidden", "aria-hidden": "true" });
$("seek-bar").after(seekHint);
$("seek-bar").addEventListener("pointermove", (event) => {
  if (!Number.isFinite(audio.duration)) return;
  const bar = event.currentTarget;
  const bounds = bar.getBoundingClientRect();
  const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
  seekHint.style.left = `${bar.offsetLeft + bounds.width * fraction}px`;
  seekHint.textContent = formatTime(audio.duration * fraction);
  seekHint.classList.remove("hidden");
});
$("seek-bar").addEventListener("pointerleave", () => seekHint.classList.add("hidden"));
audio.addEventListener("volumechange", () => {
  $("volume-bar").value = audio.volume;
  syncNpRangePct($("volume-bar"));
});
$("seek-bar").addEventListener("input", (e) => {
  syncNpRangePct(e.target);
  if (!audio.duration) return;
  audio.currentTime = (Number(e.target.value) / 100) * audio.duration;
});

$("btn-open-video-link")?.addEventListener("click", () => {
  const modal = $("video-link-modal");
  const inp = $("video-link-input");
  const prev = $("video-link-preview");
  if (!modal || !inp) return;
  if (prev) { prev.replaceChildren(); prev.classList.add("hidden"); }
  modal.showModal();
  inp.focus();
  inp.select();
});
export function saveVolumeSetting(v) {
  const num = Math.max(0, Math.min(1, Number(v)));
  if (!Number.isFinite(num)) return;
  try { localStorage.setItem("omni_volume", num.toFixed(2)); } catch {}
}

$("volume-bar").addEventListener("input", (e) => {
  const v = Number(e.target.value);
  audio.volume = v;
  saveVolumeSetting(v);
  if ($("np-volume-bar")) { $("np-volume-bar").value = e.target.value; syncNpRangePct($("np-volume-bar")); }
});
(function restoreSavedVolume() {
  let initVol = 0.85;
  try {
    const raw = localStorage.getItem("omni_volume");
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) initVol = parsed;
    }
  } catch {}
  audio.volume = initVol;
  const s = String(initVol);
  if ($("volume-bar")) $("volume-bar").value = s;
  if ($("np-volume-bar")) { $("np-volume-bar").value = s; syncNpRangePct($("np-volume-bar")); }
})();

document.addEventListener("vinora-language", () => { syncPlayModeUI(); setPlayBtnState(!audio.paused); });
