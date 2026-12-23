import { state, audio, $ } from "./core/state.js";
import { toggleMultiSelect } from "./library/tracks.js";
import { saveVolumeSetting } from "./player/controls.js";
import { closeTrackContextMenu } from "./player/queue.js";
import { syncNpRangePct } from "./now-playing/controls.js";

// Global Desktop Keyboard Shortcuts
document.addEventListener("keydown", (e) => {
  const tag = (e.target?.tagName || "").toLowerCase();
  const isTyping = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;

  if (e.defaultPrevented || e.isComposing || document.querySelector("dialog[open]")) return;
  if ((e.metaKey || e.ctrlKey) && ["f", "k"].includes(e.key.toLowerCase())) {
    e.preventDefault();
    if (!$("now-playing-overlay").classList.contains("hidden")) $("btn-np-close").click();
    const inp = $("global-search-input");
    if (inp) {
      inp.focus();
      inp.select();
    }
    return;
  }

  if (e.key === "Escape") {
    closeTrackContextMenu();
    if (state.multiSelectMode) toggleMultiSelect(false);
    return;
  }

  if (isTyping || (tag === "button" && e.code === "Space" && e.target.matches(":focus-visible"))) return;

  if (e.code === "Space") {
    e.preventDefault();
    $("btn-play")?.click();
  } else if (e.key === "ArrowLeft" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    $("btn-prev")?.click();
  } else if (e.key === "ArrowRight" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    $("btn-next")?.click();
  } else if (e.key === "ArrowLeft" && !e.altKey) {
    if (audio.duration) {
      e.preventDefault();
      audio.currentTime = Math.max(0, audio.currentTime - 5);
    }
  } else if (e.key === "ArrowRight" && !e.altKey) {
    if (audio.duration) {
      e.preventDefault();
      audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    const v = Math.min(1, Number(audio.volume || 0) + 0.05);
    audio.volume = v;
    saveVolumeSetting(v);
    if ($("volume-bar")) $("volume-bar").value = v;
    if ($("np-volume-bar")) { $("np-volume-bar").value = v; syncNpRangePct($("np-volume-bar")); }
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    const v = Math.max(0, Number(audio.volume || 0) - 0.05);
    audio.volume = v;
    saveVolumeSetting(v);
    if ($("volume-bar")) $("volume-bar").value = v;
    if ($("np-volume-bar")) { $("np-volume-bar").value = v; syncNpRangePct($("np-volume-bar")); }
  } else if (e.key.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    $($("now-playing-overlay").classList.contains("hidden") ? "btn-open-now-playing" : "btn-np-close").click();
  } else if (e.key.toLowerCase() === "l" && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    $("btn-toggle-drawer").click();
  }
});
