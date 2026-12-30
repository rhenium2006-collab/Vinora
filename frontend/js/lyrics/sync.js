import { bindLabel, uiText } from "../core/i18n.js";
import { focusLyric } from "./motion.js";
import { lyricIndex } from "./timing.js";
import { state, audio, $, reducedMotion } from "../core/state.js";
import { el, showToast } from "../core/ui.js";
import { apiPost } from "../core/api.js";
import { openTrackInLyricsStudio } from "./studio.js";
import {
  renderDrawerTrackSettings,
  refreshTrackSettings,
  saveOnlineTrackLyricsToLibrary,
} from "../library/track-settings.js";

// Collapsible Drawer
document.querySelectorAll("[data-drawer-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("[data-drawer-tab]").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    const target = tab.dataset.drawerTab;
    $("drawer-live-lyrics").classList.toggle("active", target === "live-lyrics");
    $("drawer-queue").classList.toggle("active", target === "queue");
    $("drawer-track-settings")?.classList.toggle("active", target === "track-settings");
    if (target === "track-settings") renderDrawerTrackSettings();
  });
});

export function toggleDrawer(forceOpen = null) {
  const drawer = $("lyrics-drawer");
  if (forceOpen === true) drawer.classList.remove("collapsed");
  else if (forceOpen === false) drawer.classList.add("collapsed");
  else drawer.classList.toggle("collapsed");
  const open = !drawer.classList.contains("collapsed");
  $("btn-toggle-drawer").setAttribute("aria-expanded", String(open));
  drawer.inert = !open;
  if (open) requestAnimationFrame(() => syncActiveLyric(audio.currentTime, true));
  $("drawer-resizer")?.classList.toggle("hidden", !open);
}

$("btn-toggle-drawer").addEventListener("click", () => toggleDrawer());
$("btn-close-drawer").addEventListener("click", () => toggleDrawer(false));

// LRC Parser & Sync
function parseLrc(lrcText, tlyricText = "") {
  const timeRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const transMap = new Map();
  // LRC positive offsets advance the lyrics, unlike the manual delay control.
  const advance = Number(lrcText?.match(/\[offset:\s*([+-]?\d+)\s*\]/i)?.[1] || 0) / 1000;

  for (const line of (tlyricText || "").split("\n")) {
    const matches = [...line.matchAll(timeRe)];
    const content = line.replace(timeRe, "").trim();
    if (!matches.length || !content) continue;
    for (const m of matches) {
      const t = toSeconds(m[1], m[2], m[3]);
      transMap.set(Math.round(t * 10), content);
    }
  }

  const lines = [];
  for (const line of (lrcText || "").split("\n")) {
    const matches = [...line.matchAll(timeRe)];
    const content = line.replace(timeRe, "").trim();
    if (!matches.length) continue;
    for (const m of matches) {
      const t = toSeconds(m[1], m[2], m[3]);
      const key = Math.round(t * 10);
      lines.push({ time: t - advance, text: content || "···", trans: transMap.get(key) || "" });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

function toSeconds(minStr, secStr, msStr) {
  const m = parseInt(minStr, 10) || 0;
  const s = parseInt(secStr, 10) || 0;
  const ms = msStr ? parseInt(msStr.padEnd(3, "0").slice(0, 3), 10) / 1000 : 0;
  return m * 60 + s + ms;
}

export function shiftLrcTimestamps(lrcText, deltaSec) {
  if (!lrcText) return "";
  return lrcText.replace(/\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g, (_, mStr, sStr, msStr) => {
    const shifted = Math.max(0, Math.round((toSeconds(mStr, sStr, msStr) + deltaSec) * 100));
    const mm = String(Math.floor(shifted / 6000)).padStart(2, "0");
    const ss = String(Math.floor(shifted / 100) % 60).padStart(2, "0");
    const cs = String(shifted % 100).padStart(2, "0");
    return `[${mm}:${ss}.${cs}]`;
  });
}

function loadTrackLyricOffset(trackId) {
  if (!trackId) return 0;
  try {
    const map = JSON.parse(localStorage.getItem("omni_lyric_offsets") || "{}");
    return Number(map[trackId] || 0);
  } catch {
    return 0;
  }
}

export function saveTrackLyricOffset(trackId, offsetSec) {
  if (!trackId) return;
  try {
    const map = JSON.parse(localStorage.getItem("omni_lyric_offsets") || "{}");
    if (Math.abs(offsetSec) < 0.05) delete map[trackId];
    else map[trackId] = Number(offsetSec.toFixed(2));
    localStorage.setItem("omni_lyric_offsets", JSON.stringify(map));
  } catch {}
}

function refreshLyricOffsetUI() {
  const off = Number(state.lyricOffset || 0);
  const modified = Math.abs(off) >= 0.05;
  const label = !modified ? "0.0s" : `${off > 0 ? "+" : ""}${off.toFixed(1)}s`;
  if ($("drawer-lrc-offset-val")) {
    $("drawer-lrc-offset-val").textContent = label;
    $("drawer-lrc-offset-val").classList.toggle("is-modified", modified);
  }
  if ($("np-lrc-offset-val")) {
    $("np-lrc-offset-val").textContent = label;
    $("np-lrc-offset-val").classList.toggle("is-modified", modified);
  }
  const isLocal = state.currentTrack?.source === "local" && Boolean(state.currentTrack?.file_path);
  const canSaveOffset = isLocal && state.rawLrc && Math.abs(off) >= 0.05;
  const canSaveLyric = Boolean(state.currentTrack && state.rawLrc);
  $("btn-save-lrc-offset")?.classList.toggle("hidden", !canSaveOffset);
  $("btn-np-save-lrc-offset")?.classList.toggle("hidden", !canSaveOffset);
  $("btn-save-lyric-item")?.classList.toggle("hidden", !canSaveLyric);
  $("btn-np-save-lyric-item")?.classList.toggle("hidden", !canSaveLyric);
  refreshTrackSettings();
}

function refreshTranslateToggleUI() {
  const on = Boolean(state.translationEnabled && state.rawTlyric);
  const label = () => on ? uiText("歌词翻译：开") : uiText("歌词翻译：关");
  ["btn-np-translate-toggle", "btn-drawer-translate-toggle"].forEach((id) => {
    const btn = $(id);
    if (!btn) return;
    bindLabel(btn, "textContent", label);
    btn.classList.toggle("active", on);
  });
}

export function applyLyricsToPlayer(lrc, tlyric = "", sourceLabel = "") {
  clearTimeout(lineTimer);
  state.rawLrc = lrc || "";
  state.rawTlyric = tlyric || "";
  if (!lrc) state.cachedTlyric = "";
  else if (tlyric) state.cachedTlyric = tlyric;
  if (sourceLabel) state.lyricSourceLabel = sourceLabel;
  state.translationEnabled = Boolean(tlyric);
  focusLyric();
  state.lyrics = parseLrc(lrc, tlyric);
  state.lyricOffset = loadTrackLyricOffset(state.currentTrack?.id);
  state.activeLyricIdx = -1;
  refreshLyricOffsetUI();
  refreshTranslateToggleUI();

  $("ly-editor-orig").value = state.rawLrc;
  $("ly-editor-trans").value = state.rawTlyric;

  const meta = $("now-lyrics-meta");
  const scroll = $("lyrics-scroll");
  const npMeta = $("np-lyrics-meta");
  const npScroll = $("np-lyrics-scroll");
  $("np-lyric-actions").classList.toggle("hidden", Boolean(lrc || !state.currentTrack));

  if (!state.lyrics.length && lrc) {
    bindLabel(meta, "textContent", () => uiText("歌词来源：{0}", sourceLabel || uiText("纯文本")));
    if (npMeta) npMeta.textContent = meta.textContent;
    const mkPlain = (cls) =>
      lrc.split("\n").filter(Boolean).map((line) =>
        el("div", { className: cls }, [el("div", { textContent: line })])
      );
    scroll.replaceChildren(...mkPlain("lyric-line"));
    if (npScroll) npScroll.replaceChildren(...mkPlain("np-lyric-line"));
    return;
  }
  if (!state.lyrics.length) {
    bindLabel(meta, "textContent", () => uiText("未找到歌词，可点击「词」或编辑本地曲目添加歌词"));
    if (npMeta) bindLabel(npMeta, "textContent", () => uiText("暂无歌词"));
    scroll.replaceChildren();
    if (npScroll) npScroll.replaceChildren();
    return;
  }

  bindLabel(meta, "textContent", () => uiText("歌词来源：{0}{1}", sourceLabel || uiText("已同步"), tlyric ? uiText(" · 双语") : ""));
  if (npMeta) npMeta.textContent = meta.textContent;

  const mkSynced = (cls, transCls) =>
    state.lyrics.map((item, idx) =>
      el("div", {
        className: cls,
        "data-idx": idx,
        onClick: () => {
          if (!audio.duration) return;
          const pane = cls === "lyric-line" ? scroll : npScroll;
          clearTimeout(lyricScrollTimers.get(pane));
          lyricScrollTimers.delete(pane);
          audio.currentTime = Math.max(0, item.time + (state.lyricOffset || 0));
          syncActiveLyric(audio.currentTime, true);
        },
      }, [
        el("div", { className: "lyric-words", textContent: item.text }),
        item.trans ? el("div", { className: transCls, textContent: item.trans }) : null,
      ])
    );

  scroll.replaceChildren(...mkSynced("lyric-line", "lyric-trans"));
  if (npScroll) npScroll.replaceChildren(...mkSynced("np-lyric-line", "np-lyric-trans"));
  requestAnimationFrame(() => {
    syncActiveLyric(audio.readyState ? audio.currentTime : (state.restoredTime || 0), true);
  });
}

const npLyricsScroll = $("np-lyrics-scroll");
const panes = [$("lyrics-scroll"), npLyricsScroll];
let scrollHideTimer;
function showScrollBriefly() {
  npLyricsScroll.classList.add("is-scrolling");
  clearTimeout(scrollHideTimer);
  scrollHideTimer = setTimeout(() => npLyricsScroll.classList.remove("is-scrolling"), 1100);
}
npLyricsScroll.addEventListener("wheel", showScrollBriefly, { passive: true });
npLyricsScroll.addEventListener("pointerdown", showScrollBriefly);

// Reading ahead temporarily suspends automatic centering, not highlighting.
export const lyricScrollTimers = new Map();
for (const pane of panes) {
  function pauseFollow() {
    clearTimeout(lyricScrollTimers.get(pane));
    lyricScrollTimers.set(pane, setTimeout(() => {
      lyricScrollTimers.delete(pane);
      if (pane.clientHeight) syncActiveLyric(audio.currentTime, true);
    }, 4200));
  }
  pane.addEventListener("wheel", pauseFollow, { passive: true });
  pane.addEventListener("touchmove", pauseFollow, { passive: true });
}

function centerLyric(pane, line, instant) {
  if (!line || !pane.clientHeight || lyricScrollTimers.has(pane)) return;
  // Layout coordinates stay stable during scale and drawer animations.
  const top = line.offsetTop + (line.offsetHeight - pane.clientHeight) / 2;
  pane.scrollTo({ top: Math.max(0, top), behavior: instant || reducedMotion.matches ? "instant" : "smooth" });
}

const lastFocus = new WeakMap();
let resizeFrame;
const paneResize = new ResizeObserver(() => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(centerPanes);
});
function centerPanes() {
  for (const target of panes) {
    if (target.clientHeight) target.style.setProperty("--lyric-inset", Math.round(target.clientHeight / 2) + "px");
  }
  if (panes.some(pane => pane.clientHeight)) syncActiveLyric(audio.currentTime, true);
}
panes.forEach(pane => paneResize.observe(pane, { box: "border-box" }));

// Wake only at the next line boundary. Recheck the media clock after stalls.
let lineTimer;
function scheduleLine() {
  clearTimeout(lineTimer);
  const next = state.lyrics[state.activeLyricIdx + 1];
  if (!next || audio.paused || audio.seeking || audio.playbackRate <= 0 || document.hidden) return;
  const remaining = next.time + (state.lyricOffset || 0) - audio.currentTime;
  lineTimer = setTimeout(() => {
    const before = state.activeLyricIdx;
    syncActiveLyric(audio.currentTime);
    if (before === state.activeLyricIdx) scheduleLine();
  }, Math.max(16, remaining * 1000 / audio.playbackRate));
}
for (const event of ["pause", "waiting", "seeking", "emptied"]) {
  audio.addEventListener(event, () => clearTimeout(lineTimer));
}
function refreshClock() {
  syncActiveLyric(audio.currentTime);
  scheduleLine();
}
for (const event of ["playing", "seeked", "ratechange"]) audio.addEventListener(event, refreshClock);
document.addEventListener("visibilitychange", refreshClock);

export function syncActiveLyric(currentTime, forceScroll = false) {
  if (!state.lyrics.length) return;
  const idx = lyricIndex(state.lyrics, currentTime - (state.lyricOffset || 0));
  if (idx === state.activeLyricIdx && !forceScroll) return;
  state.activeLyricIdx = idx;
  const words = [];
  const targets = [];
  for (const pane of panes) {
    const previous = lastFocus.get(pane) ?? -1;
    // Only the old and new five-line neighborhoods can change state.
    const changes = new Set();
    for (const center of [previous, idx]) {
      if (center >= 0) for (let i = center - 2; i <= center + 2; i++) changes.add(i);
    }
    for (const i of changes) {
      const line = pane.children[i];
      if (!line) continue;
      const distance = idx < 0 ? Infinity : Math.abs(i - idx);
      line.classList.toggle("active", distance === 0);
      line.classList.toggle("is-near-1", distance === 1);
      line.classList.toggle("is-near-2", distance === 2);
    }
    lastFocus.set(pane, idx);
    const line = pane.children[idx];
    if (line?.firstElementChild) words.push(line.firstElementChild);
    targets.push([pane, line || pane.firstElementChild, forceScroll || idx < 0 || Math.abs(idx - previous) > 2]);
  }
  focusLyric(words);
  for (const target of targets) centerLyric(...target);
  scheduleLine();
}

$("np-write-lyrics").addEventListener("click", () => {
  if (!state.currentTrack) return;
  $("btn-np-close").click();
  openTrackInLyricsStudio(state.currentTrack);
});

let lyricRequest = 0;
export async function fetchLyricsForTrack(track, onlineFetch = false) {
  const request = ++lyricRequest;
  applyLyricsToPlayer("", "", "");
  $("np-find-lyrics").disabled = false;
  if (!track) return;
  if (!onlineFetch && track.source !== "local") {
    const hint = () => uiText("暂无歌词");
    bindLabel($("now-lyrics-meta"), "textContent", hint);
    if ($("np-lyrics-meta")) bindLabel($("np-lyrics-meta"), "textContent", hint);
    return;
  }
  $("np-find-lyrics").disabled = onlineFetch;
  const msg = () => onlineFetch ? uiText("正在查找歌词…") : uiText("正在读取本地歌词...");
  bindLabel($("now-lyrics-meta"), "textContent", msg);
  if ($("np-lyrics-meta")) bindLabel($("np-lyrics-meta"), "textContent", msg);
  try {
    const res = await apiPost("/api/lyrics/search", {
      title: track.title,
      artist: track.artist,
      source: track.source,
      raw_id: track.raw_id,
      file_path: track.file_path || "",
      local_only: !onlineFetch,
    });
    if (request !== lyricRequest || state.currentTrack?.id !== track.id) return;
    const best = res.best || {};
    applyLyricsToPlayer(best.lrc || "", best.tlyric || "", uiText(best.source_label) || "");
    if (!best.lrc && !onlineFetch) {
      const hint = () => uiText("暂无歌词");
      bindLabel($("now-lyrics-meta"), "textContent", hint);
      if ($("np-lyrics-meta")) bindLabel($("np-lyrics-meta"), "textContent", hint);
    } else if (!best.lrc && onlineFetch) {
      showToast(uiText("未在线匹配到该曲目歌词"));
    }
  } catch {
    if (request !== lyricRequest || state.currentTrack?.id !== track.id) return;
    applyLyricsToPlayer("", "", "");
  } finally {
    if (request === lyricRequest) $("np-find-lyrics").disabled = false;
  }
}

function findOnlineLyrics() {
  if (!state.currentTrack) return showToast(uiText("请先播放一首歌曲"));
  fetchLyricsForTrack(state.currentTrack, true);
}
for (const id of ["btn-fetch-online-lrc", "btn-np-fetch-online-lrc", "np-find-lyrics"]) {
  $(id).addEventListener("click", findOnlineLyrics);
}

function setLyricOffset(seconds) {
  state.lyricOffset = Number(seconds.toFixed(2));
  saveTrackLyricOffset(state.currentTrack?.id, state.lyricOffset);
  refreshLyricOffsetUI();
  syncActiveLyric(audio.currentTime || 0, true);
}

document.querySelectorAll("[data-lrc-offset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const delta = Number(btn.dataset.lrcOffset || 0);
    setLyricOffset((state.lyricOffset || 0) + delta);
    showToast(uiText("歌词时间已{0} {1}s（当前 {2}{3}s）", delta < 0 ? uiText("提前") : uiText("延后"), Math.abs(delta).toFixed(1), state.lyricOffset > 0 ? "+" : "", state.lyricOffset.toFixed(1)));
  });
});

document.querySelectorAll("[data-lrc-offset-reset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!state.lyricOffset) return;
    setLyricOffset(0);
    showToast(uiText("已重置歌词时间偏移为 0.0s"));
  });
});

$("btn-save-lrc-offset")?.addEventListener("click", async () => {
  const track = state.currentTrack;
  if (!track || track.source !== "local" || !track.file_path || !state.rawLrc) return;
  const shiftedLrc = shiftLrcTimestamps(state.rawLrc, state.lyricOffset || 0);
  try {
    const res = await apiPost("/api/local/metadata", {
      file_path: track.file_path,
      title: track.title || "",
      artist: track.artist || "",
      album: track.album || "",
      genre: track.genre || "",
      cover_source_path: "",
      cover_url: "",
      lrc: shiftedLrc,
    });
    if (res.ok) {
      saveTrackLyricOffset(track.id, 0);
      applyLyricsToPlayer(shiftedLrc, "", uiText("本地自定义"));
      showToast(uiText("已将调整后的歌词时间轴保存到本地 .lrc"));
    }
  } catch (err) {
    showToast(uiText("保存失败: {0}", uiText("请检查连接或文件访问权限后重试。")));
  }
});

$("btn-np-save-lrc-offset")?.addEventListener("click", () => {
  $("btn-save-lrc-offset")?.click();
});

for (const id of ["btn-save-lyric-item", "btn-np-save-lyric-item"]) {
  $(id).addEventListener("click", () => {
    if (state.currentTrack) saveOnlineTrackLyricsToLibrary(state.currentTrack, state.rawLrc);
  });
}
