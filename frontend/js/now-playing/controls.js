import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { startSpectrum, stopSpectrum } from "./visualizer.js";
import { state, audio, $ } from "../core/state.js";
import { SVG_HEART_EMPTY, SVG_HEART_FULL } from "../core/icons.js";
import { isFav, artHue } from "../library/tracks.js";
import { refreshTitleMarquees, syncPlayModeUI, saveVolumeSetting } from "../player/controls.js";
import { toggleFavorite } from "../player/queue.js";
import { syncActiveLyric } from "../lyrics/sync.js";

// Full-Window Apple Music-style Now Playing Overlay
$("player-cover").addEventListener("error", () => {
  $("player-cover").classList.remove("loaded");
  $("player-cover-fallback").classList.remove("hidden");
});

export function syncNowPlayingTrackUI(track) {
  if (!track) return;
  bindLabel($("np-title"), "textContent", () => track.title || uiText("未在播放"));
  bindLabel($("np-artist"), "textContent", () => artistLabel(track) || "");
  const cover = $("np-cover");
  const coverBox = $("np-cover-box");
  const fb = $("np-cover-fallback");
  const backdrop = $("np-backdrop");
  fb.style.setProperty("--hue", artHue(track));
  $("player-cover-fallback").style.setProperty("--hue", artHue(track));
  cover.onerror = () => {
    cover.classList.remove("loaded");
    fb.classList.remove("hidden");
    backdrop.style.backgroundImage = "";
  };
  const isVideoSource = track.source === "bilibili" || track.source === "youtube" || track.media_type === "video";
  if (coverBox) {
    coverBox.classList.toggle("video-cover", isVideoSource);
    coverBox.style.aspectRatio = "";
  }
  if (track.cover) {
    cover.onload = () => {
      if (!coverBox) return;
      const isDisc = coverBox.classList.contains("mode-vinyl") || coverBox.classList.contains("mode-cd");
      if (!isDisc && (isVideoSource || cover.naturalWidth > cover.naturalHeight * 1.15)) {
        coverBox.classList.add("video-cover");
        coverBox.style.aspectRatio = `${cover.naturalWidth} / ${cover.naturalHeight}`;
      } else {
        if (!isVideoSource) coverBox.classList.remove("video-cover");
        coverBox.style.aspectRatio = "";
      }
    };
    cover.src = track.cover;
    cover.classList.add("loaded");
    fb.classList.add("hidden");
    backdrop.style.backgroundImage = `url("${track.cover}")`;
  } else {
    cover.onload = null;
    cover.classList.remove("loaded");
    fb.classList.remove("hidden");
    backdrop.style.backgroundImage = "";
  }
  $("btn-np-fav").innerHTML = isFav(track) ? SVG_HEART_FULL : SVG_HEART_EMPTY;
}

export function syncNpRangePct(el) {
  if (!el) return;
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const val = Number(el.value || 0);
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
  el.style.setProperty("--pct", `${pct.toFixed(2)}%`);
  if (el.id === "np-volume-bar") {
    const box = $("np-vol-bars-box");
    if (box) box.style.setProperty("--pct", `${pct.toFixed(2)}%`);
    const bars = document.querySelectorAll("#np-vol-bars-box .np-vol-bars span");
    const litCount = val <= 0.005 ? 0 : Math.max(1, Math.round((pct / 100) * bars.length));
    bars.forEach((sp, idx) => {
      const on = idx < litCount;
      sp.classList.toggle("is-on", on);
      if (!on) sp.style.setProperty("--beat", "1");
    });
    const pctEl = $("np-vol-pct");
    if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
    $("btn-np-mute")?.classList.toggle("is-muted", val <= 0.005);
  }
}

$("btn-open-now-playing").addEventListener("click", () => {
  if (state.currentTrack) syncNowPlayingTrackUI(state.currentTrack);
  $("np-volume-bar").value = String(audio.volume);
  syncNpRangePct($("np-volume-bar"));
  showQueue();
  $("now-playing-overlay").classList.remove("hidden");
  syncPlayModeUI();
  refreshTitleMarquees();
  startSpectrum();
  requestAnimationFrame(() => syncActiveLyric(audio.currentTime || state.restoredTime || 0, true));
});

$("btn-np-close").addEventListener("click", () => {
  $("now-playing-overlay").classList.add("hidden");
  stopSpectrum();
});
const queueButton = $("btn-np-toggle-queue");
function setQueueOpen(open) {
  const grid=$("np-grid");
  const animate=!document.documentElement.classList.contains("room-switching") && grid.closest("[data-room=tape]:not(.hidden)") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const parts=animate && open===grid.classList.contains("queue-collapsed")
    ? [...grid.querySelectorAll(".np-lyrics-col,#room-machine")] : [];
  const boxes=parts.map(el=>el.getBoundingClientRect());
  grid.classList.toggle("queue-collapsed", !open);
  parts.forEach((el,i)=>{
    el.getAnimations().filter(a=>a.id==="drawer-layout").forEach(a=>a.cancel());
    const from=boxes[i],to=el.getBoundingClientRect();
    if(!from.width || !to.width)return;
    const dx=from.left+from.width/2-to.left-to.width/2;
    const dy=from.top+from.height/2-to.top-to.height/2;
    el.animate([{transform:"translate("+dx+"px,"+dy+"px) scale("+from.width/to.width+","+from.height/to.height+")"},{transform:"none"}],
      {id:"drawer-layout",duration:320,easing:"cubic-bezier(.22,.7,.25,1)"});
  });
  queueButton.classList.toggle("active", open);
  queueButton.setAttribute("aria-expanded", String(open));
}
const playerShell=$("now-playing-overlay");
function showQueue(){
  document.querySelector('[data-np-right-tab="queue"]:not(.active)')?.click();
  setQueueOpen(true);
}
playerShell.addEventListener("show-queue",showQueue);
queueButton.addEventListener("click", () => {
  if(queueButton.classList.contains("active"))setQueueOpen(false);
  else showQueue();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.isComposing || document.querySelector("dialog[open]")) return;
  if (!$("now-playing-overlay").classList.contains("hidden")) {
    e.preventDefault();
    if (queueButton.classList.contains("active")) {
      setQueueOpen(false);
      queueButton.focus();
    } else $("btn-np-close").click();
  } else if (!$("lyrics-drawer").classList.contains("collapsed")) {
    $("btn-close-drawer").click();
  }
});

$("btn-np-play").addEventListener("click", () => $("btn-play").click());
$("btn-np-prev").addEventListener("click", () => $("btn-prev").click());
$("btn-np-next").addEventListener("click", () => $("btn-next").click());
$("btn-np-mode").addEventListener("click", () => $("btn-mode").click());
$("btn-np-fav").addEventListener("click", () => {
  if (state.currentTrack) {
    toggleFavorite(state.currentTrack, $("btn-np-fav"));
  }
});
$("np-seek-bar").addEventListener("input", (e) => {
  syncNpRangePct(e.target);
  if (!audio.duration) return;
  audio.currentTime = (Number(e.target.value) / 100) * audio.duration;
});
let lastNpNonZeroVol = 0.85;
$("btn-np-mute")?.addEventListener("click", () => {
  if (audio.volume > 0.01) {
    lastNpNonZeroVol = audio.volume;
    audio.volume = 0;
  } else {
    audio.volume = lastNpNonZeroVol || 0.85;
  }
  const v = String(audio.volume);
  saveVolumeSetting(audio.volume);
  if ($("volume-bar")) $("volume-bar").value = v;
  if ($("np-volume-bar")) { $("np-volume-bar").value = v; syncNpRangePct($("np-volume-bar")); }
});
$("np-volume-bar").addEventListener("input", (e) => {
  syncNpRangePct(e.target);
  const num = Number(e.target.value);
  if (num > 0.01) lastNpNonZeroVol = num;
  audio.volume = num;
  saveVolumeSetting(num);
  $("volume-bar").value = e.target.value;
});
(function setupNpVolumePointerScrub() {
  const box = $("np-vol-bars-box");
  if (!box) return;
  let dragging = false;
  const applyFromClientX = (clientX) => {
    const r = box.getBoundingClientRect();
    if (!r.width) return;
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    audio.volume = ratio;
    saveVolumeSetting(ratio);
    if (ratio > 0.01) lastNpNonZeroVol = ratio;
    const v = ratio.toFixed(2);
    if ($("volume-bar")) $("volume-bar").value = v;
    if ($("np-volume-bar")) { $("np-volume-bar").value = v; syncNpRangePct($("np-volume-bar")); }
  };
  box.addEventListener("pointerdown", (e) => {
    dragging = true;
    try { box.setPointerCapture(e.pointerId); } catch {}
    applyFromClientX(e.clientX);
    e.preventDefault();
  });
  box.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    applyFromClientX(e.clientX);
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { box.releasePointerCapture(e.pointerId); } catch {}
  };
  box.addEventListener("pointerup", endDrag);
  box.addEventListener("pointercancel", endDrag);
})();
document.querySelector(".np-vol-meter-wrap")?.addEventListener("wheel", (e) => {
  e.preventDefault();
  const delta = e.deltaY < 0 ? 0.04 : -0.04;
  const next = Math.max(0, Math.min(1, Number(audio.volume || 0) + delta));
  audio.volume = next;
  saveVolumeSetting(next);
  if (next > 0.01) lastNpNonZeroVol = next;
  const v = String(next);
  if ($("volume-bar")) $("volume-bar").value = v;
  if ($("np-volume-bar")) { $("np-volume-bar").value = v; syncNpRangePct($("np-volume-bar")); }
}, { passive: false });

// Resizable 3-column splitters for Now Playing view
(function setupNowPlayingResizers() {
  const grid = $("np-grid");
  const r1 = $("np-resizer-1");
  const r2 = $("np-resizer-2");
  if (!grid || !r1 || !r2) return;

  const savedLeft = localStorage.getItem("omni_np_left_w");
  const savedLyrics = localStorage.getItem("omni_np_lyrics_w");
  const savedRight = localStorage.getItem("omni_np_right_w");
  if (savedLeft) grid.style.setProperty("--np-left-w", `${savedLeft}px`);
  if (savedLyrics) grid.style.setProperty("--np-lyrics-w", `${savedLyrics}px`);
  if (savedRight) grid.style.setProperty("--np-right-w", `${Math.max(392, Number(savedRight) || 392)}px`);

  function attachResizer(handle, side) {
    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      handle.classList.add("dragging");
      document.body.style.cursor = "col-resize";

      const onMove = (ev) => {
        const rect = grid.getBoundingClientRect();
        const isSurround = grid.classList.contains("disc-surround");
        const leftRect = document.querySelector(".np-left")?.getBoundingClientRect();
        if (side === "lyrics") {
          const minLeft = isSurround ? 220 : (Math.round(leftRect?.width || 320) + 120);
          const maxLyricsW = Math.max(240, rect.width - 64 - minLeft);
          const rightInset = parseFloat(getComputedStyle(grid).paddingRight);
          const rawW = Math.round(rect.right - ev.clientX - rightInset - 14);
          const w = Math.max(220, Math.min(maxLyricsW, rawW));
          grid.style.setProperty("--np-lyrics-w", `${w}px`);
          localStorage.setItem("omni_np_lyrics_w", String(w));
        } else {
          const edge = $("np-queue-col").getBoundingClientRect().right;
          const w = Math.max(392, Math.min(rect.width * .75, Math.round(edge - ev.clientX)));
          grid.style.setProperty("--np-right-w", `${w}px`);
          localStorage.setItem("omni_np_right_w", String(w));
        }
      };

      const onUp = () => {
        handle.classList.remove("dragging");
        document.body.style.cursor = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        refreshTitleMarquees();
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  attachResizer(r1, "lyrics");
  attachResizer(r2, "right");
})();

// Fullscreen Now Playing Lyrics Font Size Controls
(() => {
  const col = document.querySelector(".np-lyrics-col");
  if (!col) return;
  let size = Number(localStorage.getItem("omni_np_lyric_size") || 20);
  const applySize = () => {
    size = Math.max(14, Math.min(30, size));
    col.style.setProperty("--np-lyric-size", `${size}px`);
    if ($("np-lyric-size-val")) $("np-lyric-size-val").textContent = `${size}px`;
    localStorage.setItem("omni_np_lyric_size", String(size));
  };
  applySize();
  $("btn-np-lyric-smaller")?.addEventListener("click", () => {
    size -= 2;
    applySize();
  });
  $("btn-np-lyric-larger")?.addEventListener("click", () => {
    size += 2;
    applySize();
  });
})();
