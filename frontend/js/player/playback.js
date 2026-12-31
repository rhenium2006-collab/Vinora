import { exchangeDisc } from "../now-playing/cd-tray.js";
import { exchangeTape } from "../now-playing/tape-transfer.js";
import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { state, audio, $, reducedMotion } from "../core/state.js";
import { SVG_HEART_EMPTY, SVG_HEART_FULL, svgNode, SOURCE_ICONS } from "../core/icons.js";
import { showToast, formatTime } from "../core/ui.js";
import { apiGet } from "../core/api.js";
import { ensureAudioGraph } from "./equalizer.js";
import { switchView } from "../navigation.js";
import { openAlbumView } from "../library/playlists.js";
import { runSearch } from "../search.js";
import { isFav } from "../library/tracks.js";
import { closeVideoPlayer } from "../library/local.js";
import {
  setPlayBtnState,
  setPlayLoadingState,
  refreshTitleMarquees,
  syncPlayModeUI,
  syncWatchVideoBtn,
} from "./controls.js";
import { renderQueue } from "./queue.js";
import { lyricScrollTimers, syncActiveLyric, fetchLyricsForTrack } from "../lyrics/sync.js";
import { syncNowPlayingTrackUI, syncNpRangePct } from "../now-playing/controls.js";

// Playback Engine
function playbackUrl(track) {
  let playUrl = track.play_url || "";
  if (track.source === "local" && state.forceCoreAudio) {
    playUrl += (playUrl.includes("?") ? "&" : "?") + "decode=wav";
  } else if (playUrl.startsWith("/api/proxy/audio")) {
    playUrl += `&title=${encodeURIComponent(track.title || "")}&artist=${encodeURIComponent(track.artist || "")}`;
  }

  return playUrl;
}

let restoredSource = false;
function resetDecoder() {
  restoredSource = false;
  if (window._pendingMetaHandler) {
    audio.removeEventListener("loadedmetadata", window._pendingMetaHandler);
    window._pendingMetaHandler = null;
  }
  audio.pause();
  // A pending pre-metadata seek can survive load() on the same element.
  if (!audio.readyState && audio.currentTime > 0) audio.currentTime = 0;
  audio.removeAttribute("src");
  audio.load();
}

function prepareOutput() {
  const overlay = $("now-playing-overlay");
  const meters = overlay?.dataset.room && !overlay.classList.contains("hidden") && !reducedMotion.matches;
  ensureAudioGraph(Boolean(meters));
}

// Set the default playback position before decoding starts. Some media engines
// need the metadata fallback, which must never seek a replacement source.
function loadSource(url, seconds) {
  audio.src = url;
  if (!(seconds > 0 && Number.isFinite(seconds))) return;
  const onMeta = () => {
    if (window._pendingMetaHandler !== onMeta) return;
    window._pendingMetaHandler = null;
    const target = seconds < audio.duration ? seconds : 0;
    if (Math.abs(audio.currentTime - target) > .1 && !audio.seeking) audio.currentTime = target;
    syncActiveLyric(target, true);
  };
  window._pendingMetaHandler = onMeta;
  audio.addEventListener("loadedmetadata", onMeta, {once:true});
  try { audio.currentTime = seconds; } catch { /* Retry when metadata arrives. */ }
}

export async function playFromList(tracks, idx) {
  const track = tracks?.[idx];
  window._expandSeq = (window._expandSeq || 0) + 1;
  const expandSeq = window._expandSeq;

  const isUnexpandedBiliCollection =
    track &&
    track.source === "bilibili" &&
    track.album_id &&
    !track.start_time &&
    !track.end_time &&
    !/_p\d+$/.test(track.id || "") &&
    !(track.raw_id || "").includes("::cid=") &&
    ((track.duration || 0) >= 900 || /\d+\s*P|合集|全集|OST|原声|音乐集|精选集|歌单/i.test(track.title || ""));

  if (isUnexpandedBiliCollection) {
    setPlayLoadingState(true);
    try {
      const res = await apiGet(
        `/api/album?source=bilibili&album_id=${encodeURIComponent(track.album_id)}&album=${encodeURIComponent(track.album || track.title || "")}`
      );
      if (expandSeq !== window._expandSeq) return;
      if (res?.tracks && res.tracks.length > 1) {
        state.queue = res.tracks;
        showToast(uiText("已展开合集，共 {0} 首曲目", res.tracks.length));
        playAtIndex(0);
        return;
      }
    } catch {
      if (expandSeq !== window._expandSeq) return;
    }
  }

  if (!track?.play_url) {
    setPlayLoadingState(false);
    return showToast(uiText("该曲目暂无可播放音频流"));
  }
  state.queue = [...tracks];
  playAtIndex(idx);
}

export async function playAtIndex(idx, { autoplay = true, tapeDrop = false } = {}) {
  if (idx < 0 || idx >= state.queue.length) return;
  const track = state.queue[idx];
  if (!track?.play_url) {
    setPlayLoadingState(false);
    showToast(uiText("该曲目暂无可播放音频流"));
    return;
  }
  const previous=state.currentTrack, oldIndex=state.currentIndex;
  state.currentIndex = idx;
  state.currentTrack = track;
  audio.dispatchEvent(new Event("vinora-track"));
  state.restoredTime = 0;
  fetchLyricsForTrack(track);
  for (const timer of lyricScrollTimers.values()) clearTimeout(timer);
  lyricScrollTimers.clear();
  document.querySelectorAll(".track-row[data-song]").forEach(row => {
    row.classList.toggle("playing", row.dataset.song === String(track.id));
  });
  if (!reducedMotion.matches) {
    $("btn-open-now-playing").animate([{ opacity: .42, transform: "scale(.9)" }, { opacity: 1, transform: "scale(1)" }], {duration: 280, easing: "ease-out"});
  }
  state.decoderInfo = null;
  setPlayLoadingState(true);

  $("player-title").textContent = track.title;
  updatePlayerSubLinks(track);
  const badge = $("player-source-badge");
  badge.className = `badge badge-${track.source}`;
  badge.replaceChildren(
    SOURCE_ICONS[track.source] ? svgNode(SOURCE_ICONS[track.source]) : null,
    sourceText(track)
  );
  badge.classList.remove("hidden");

  const cover = $("player-cover");
  const fallback = $("player-cover-fallback");
  if (track.cover) {
    cover.src = track.cover;
    cover.classList.add("loaded");
    fallback.classList.add("hidden");
  } else {
    cover.classList.remove("loaded");
    fallback.classList.remove("hidden");
  }

  $("btn-fav-current").innerHTML = isFav(track) ? SVG_HEART_FULL : SVG_HEART_EMPTY;
  $("btn-fav-current").classList.toggle("mode-active", isFav(track));
  syncNowPlayingTrackUI(track);
  refreshTitleMarquees();

  // Immediately show known track duration before audio metadata finishes buffering
  $("time-current").textContent = "0:00";
  $("time-total").textContent = formatTime(track.duration || 0);
  $("seek-bar").value = "0";
  syncNpRangePct($("seek-bar"));
  if ($("np-time-current")) {
    $("np-time-current").textContent = "0:00";
    $("np-time-total").textContent = formatTime(track.duration || 0);
    $("np-seek-bar").value = "0";
    syncNpRangePct($("np-seek-bar"));
  }

  window._playSeq = (window._playSeq || 0) + 1;
  const seq = window._playSeq;
  if ($("video-el") && !$("video-el").paused) {
    closeVideoPlayer();
  }

  const playUrl = playbackUrl(track);
  prepareOutput();
  if (window._bufferWatchdog) {
    clearTimeout(window._bufferWatchdog);
    window._bufferWatchdog = null;
  }
  resetDecoder();
  const changing=exchangeDisc(previous,oldIndex,idx,autoplay) || exchangeTape(previous,oldIndex,idx,autoplay,tapeDrop);
  audio.preload=autoplay?"auto":"metadata";
  loadSource(playUrl, Number(track.start_time));
  if (track.source !== "local") {
    const expectedId = track.id;
    const clearWatchdog = () => {
      if (window._bufferWatchdog) {
        clearTimeout(window._bufferWatchdog);
        window._bufferWatchdog = null;
      }
    };
    const onProgress = () => {
      if (audio.buffered.length > 0 || audio.readyState >= 2) clearWatchdog();
    };
    audio.addEventListener("loadeddata", clearWatchdog, { once: true });
    audio.addEventListener("canplay", clearWatchdog, { once: true });
    audio.addEventListener("playing", () => {
      clearWatchdog();
      if (state.currentTrack?.id === expectedId && track.source !== "local") {
        bindLabel($("btn-decoder-pill"), "textContent", () => uiText("在线流媒体"));
      }
    }, { once: true });
    audio.addEventListener("error", clearWatchdog, { once: true });
    audio.addEventListener("progress", onProgress);
    const timeoutMs = (track.duration || 0) > 1200 ? 15000 : 9000;
    window._bufferWatchdog = setTimeout(() => {
      audio.removeEventListener("progress", onProgress);
      if (state.currentTrack?.id === expectedId && audio.readyState < 2 && audio.buffered.length === 0 && !audio.paused) {
        if ((track.source === "bilibili" || track.source === "youtube") && track.external_url) {
          showToast(uiText("音频缓冲较慢，可点击右下角「看视频」在浏览器打开"));
        } else {
          showToast(uiText("音源缓冲较慢，可尝试切换其他平台或检查网络"));
        }
      }
    }, timeoutMs);
  }
  bindLabel($("btn-decoder-pill"), "textContent", () => uiText("正在缓冲音源..."));
  syncWatchVideoBtn(track);

  if(changing){
    const proceed=await changing;
    if(seq!==window._playSeq)return;
    audio.preload="metadata";
    if(!proceed){
      setPlayLoadingState(false);
      setPlayBtnState(!audio.paused);
      return;
    }
  }
  if (!autoplay) {
    setPlayLoadingState(false);
    setPlayBtnState(false);
    bindLabel($("btn-decoder-pill"), "textContent", () => uiText(track.source_label) || track.source);
  } else try {
    await audio.play();
    if (seq !== window._playSeq) return;
    setPlayBtnState(true);
  } catch (err) {
    if (seq !== window._playSeq) return;
    // AbortError or NotAllowedError during rapid switching/buffering is benign; real failures trigger audio 'error' event
    if (err.name !== "AbortError") {
      setPlayBtnState(false);
    }
  }
  if (seq !== window._playSeq) return;

  // Probe decoder info for local tracks
  if (track.source === "local" && track.file_path) {
    apiGet(`/api/decoder/probe?path=${encodeURIComponent(track.file_path)}`).then((d) => {
      if (seq !== window._playSeq) return;
      state.decoderInfo = d;
      const format = d.codec || d.format || track.format || uiText("本地音频");
      $("btn-decoder-pill").textContent = d.sample_rate ? `${format} · ${(d.sample_rate / 1000).toFixed(1)} kHz` : format;
    }).catch(() => {});
  } else {
    bindLabel($("btn-decoder-pill"), "textContent", () => uiText("在线流媒体"));
  }

  renderQueue();
  saveLastPlaybackSession();
}

export function updatePlayerSubLinks(track) {
  const artistBtn = $("player-artist");
  const albumBtn = $("player-album");
  const sep = $("player-sub-sep");
  if (!track) return;
  bindLabel(artistBtn, "textContent", () => artistLabel(track) || uiText("未知歌手"));
  if (track.album && track.album !== "Unknown Album") {
    albumBtn.textContent = track.album;
    albumBtn.classList.remove("hidden");
    sep.classList.remove("hidden");
  } else {
    albumBtn.textContent = "";
    albumBtn.classList.add("hidden");
    sep.classList.add("hidden");
  }
}

$("player-artist")?.addEventListener("click", () => {
  const t = state.currentTrack;
  if (!t || !t.artist || t.artist === "本地音乐" || t.artist === "未知歌手") return;
  state.searchMode = "artist";
  document.querySelectorAll("#search-mode-tabs .pl-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.searchMode === "artist");
  });
  $("global-search-input").value = t.artist;
  switchView("search");
  const targetSources = (t.source === "bilibili" || t.source === "youtube") ? t.source : "all";
  runSearch(t.artist, { sources: targetSources });
});

$("player-album")?.addEventListener("click", () => {
  const t = state.currentTrack;
  if (!t || !t.album || t.album === "Unknown Album") return;
  openAlbumView(t);
});

let _lastSessionSaveTs = 0;
export function saveLastPlaybackSession(force = true) {
  if (!state.currentTrack) return;
  const now = Date.now();
  if (!force) {
    if (now - _lastSessionSaveTs < 10000) return;
    _lastSessionSaveTs = now;
    try {
      localStorage.setItem("omni_last_time", String(Number.isFinite(audio.currentTime) ? Math.floor(audio.currentTime) : 0));
    } catch {}
    return;
  }
  _lastSessionSaveTs = now;
  try {
    localStorage.removeItem("omni_last_time");
    localStorage.setItem("omni_last_session", JSON.stringify({
      track: state.currentTrack,
      queue: (state.queue || []).slice(0, 120),
      currentIndex: state.currentIndex,
      currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
      playMode: state.playMode,
      volume: audio.volume,
    }));
  } catch {}
}

export function restoreLastPlaybackSession() {
  try {
    const raw = localStorage.getItem("omni_last_session");
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!saved || !saved.track) return;

    state.queue = Array.isArray(saved.queue) && saved.queue.length ? saved.queue : [saved.track];
    state.currentIndex = typeof saved.currentIndex === "number" ? saved.currentIndex : 0;
    state.currentTrack = saved.track;
    audio.dispatchEvent(new Event("vinora-track"));
    if (saved.playMode) {
      state.playMode = saved.playMode;
      syncPlayModeUI();
    }
    if (localStorage.getItem("omni_volume") === null && typeof saved.volume === "number") {
      audio.volume = saved.volume;
      $("volume-bar").value = String(saved.volume);
      if ($("np-volume-bar")) { $("np-volume-bar").value = String(saved.volume); syncNpRangePct($("np-volume-bar")); }
    }

    const track = saved.track;
    $("player-title").textContent = track.title;
    updatePlayerSubLinks(track);
    const badge = $("player-source-badge");
    badge.className = `badge badge-${track.source}`;
    badge.replaceChildren(
      SOURCE_ICONS[track.source] ? svgNode(SOURCE_ICONS[track.source]) : null,
      sourceText(track)
    );
    badge.classList.remove("hidden");

    const cover = $("player-cover");
    const fallback = $("player-cover-fallback");
    if (track.cover) {
      cover.src = track.cover;
      cover.classList.add("loaded");
      fallback.classList.add("hidden");
    } else {
      cover.classList.remove("loaded");
      fallback.classList.remove("hidden");
    }

    $("btn-fav-current").innerHTML = isFav(track) ? SVG_HEART_FULL : SVG_HEART_EMPTY;
    $("btn-fav-current").classList.toggle("mode-active", isFav(track));
    syncWatchVideoBtn(track);
    syncNowPlayingTrackUI(track);
    refreshTitleMarquees();

    const playUrl = playbackUrl(track);
    const resume = Number(localStorage.getItem("omni_last_time") ?? saved.currentTime);
    const start = Number(track.start_time) || 0;
    const end = Number(track.end_time) || Number(track.duration) || Infinity;
    state.restoredTime = Number.isFinite(resume) && resume >= start && resume < end ? resume : start;
    if (playUrl) {
      audio.preload = "metadata";
      loadSource(playUrl, state.restoredTime);
      restoredSource = true;
    }

    $("time-current").textContent = formatTime(state.restoredTime);
    $("time-total").textContent = formatTime(track.duration || 0);
    if (track.duration > 0 && state.restoredTime > 0) {
      $("seek-bar").value = String(Math.min(100, (state.restoredTime / track.duration) * 100));
    }
    setPlayBtnState(false);
    renderQueue();
    fetchLyricsForTrack(track);
  } catch {}
}

$("btn-play").addEventListener("click", () => {
  if (!audio.src) {
    if (state.queue.length) return playAtIndex(Math.max(0, state.currentIndex));
    const songs = (state.view === "local" ? state.localPlaybackList : state.visibleTracks) || [];
    const playable = songs.filter(t => t.media_type !== "video" && t.play_url);
    if (playable.length) return playFromList(playable, 0);
    return showToast(uiText("请先选择一首歌曲"));
  }
  if (audio.paused) {
    prepareOutput();
    audio.preload = "auto";
    // Do not start playback on the decoder used for startup metadata.
    // Keep any position selected by the user while the session was paused.
    if (restoredSource && state.currentTrack) {
      const position = audio.readyState ? audio.currentTime : state.restoredTime;
      const url = playbackUrl(state.currentTrack);
      resetDecoder();
      loadSource(url, position);
    }
    if (audio.error && state.currentTrack) {
      playAtIndex(state.currentIndex);
      return;
    }
    audio.play().catch((error) => {
      if (error.name !== "AbortError" && state.currentTrack) playAtIndex(state.currentIndex);
    });
    setPlayBtnState(true);
  } else {
    audio.pause();
    setPlayBtnState(false);
  }
});

$("btn-prev").addEventListener("click", () => {
  if (!state.queue.length) return;
  playAtIndex((state.currentIndex - 1 + state.queue.length) % state.queue.length);
});

$("btn-next").addEventListener("click", () => playNextTrack());

export function playNextTrack(event) {
  if (!state.queue.length) return;
  if (state.playMode === "single" && event?.type === "ended") {
    audio.currentTime = state.currentTrack?.start_time || 0;
    audio.play().catch(() => setPlayBtnState(false));
    return;
  }
  if (state.playMode === "shuffle") {
    const offset = 1 + Math.floor(Math.random() * (state.queue.length - 1));
    playAtIndex((state.currentIndex + offset) % state.queue.length);
    return;
  }
  playAtIndex((state.currentIndex + 1) % state.queue.length);
}

function sourceText(track) {
  const node = document.createTextNode("");
  bindLabel(node, "data", () => uiText(track.source_label) || track.source);
  return node;
}
