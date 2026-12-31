import { state, $ } from "./core/state.js";
import { openAlbumView, openPlaylistView } from "./library/playlists.js";
import { renderSearchFiltered } from "./search.js";
import { loadRecommendations } from "./discover.js";
import { updateBatchBar } from "./library/tracks.js";
import { loadLocalTracks } from "./library/local.js";
import { loadCloudTracks } from "./library/cloud.js";
import { renderRecent } from "./library/recent.js";
import { renderFavoriteAlbums, renderFavorites } from "./player/queue.js";
import { loadSettingsIntoView } from "./settings/accounts.js";

// Navigation
function updateGlobalBackBtn() {
  const btn = $("btn-global-back");
  if (btn) btn.disabled = state.viewHistory.length === 0;
}

export function goBack() {
  const prev = state.viewHistory.pop();
  updateGlobalBackBtn();
  if (!prev) return;
  if (prev.view === "playlist" && prev.playlistId) {
    openPlaylistView(prev.playlistId, { isBack: true });
  } else if (prev.view === "album" && prev.albumTrack) {
    const loading = openAlbumView(prev.albumTrack, { isBack: true });
    state.currentNavEntry.loaded = loading;
  } else {
    switchView(prev.view || "local", { isBack: true });
  }
  const entry = state.currentNavEntry;
  const restore = () => {
    if (state.currentNavEntry === entry) $("content-area").scrollTop = prev.scroll || 0;
  };
  requestAnimationFrame(restore);
  entry.loaded?.then(restore);
}

$("btn-global-back")?.addEventListener("click", goBack);
document.addEventListener("keydown", (e) => {
  if ((e.metaKey && e.key === "[") || (e.altKey && e.key === "ArrowLeft")) {
    const tag = (e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;
    e.preventDefault();
    goBack();
  }
});

export function switchView(viewName, opts = {}) {
  const bridge = window.webkit?.messageHandlers?.omniNative;
  if (viewName === "settings" && bridge && !opts.authenticated) {
    window.vinoraOpenSettings = () => {
      delete window.vinoraOpenSettings;
      switchView(viewName, {...opts, authenticated:true});
    };
    bridge.postMessage({action:"settings"});
    return;
  }
  const cur = state.currentNavEntry;
  const nextPlId = viewName === "playlist" ? state.activePlaylistId : null;
  const nextAlTitle = viewName === "album" ? (opts.albumTrack?.album || state.currentAlbum?.title || null) : null;
  const isDifferent =
    !cur ||
    cur.view !== viewName ||
    (viewName === "playlist" && cur.playlistId !== nextPlId) ||
    (viewName === "album" && cur.albumTrack?.album !== nextAlTitle);

  if (!opts.isBack && isDifferent && cur) {
    state.viewHistory.push({ view: cur.view, playlistId: cur.playlistId, albumTrack: cur.albumTrack, scroll: $("content-area").scrollTop });
    if (state.viewHistory.length > 40) state.viewHistory.shift();
  }
  state.currentNavEntry = {
    view: viewName,
    playlistId: nextPlId,
    albumTrack: viewName === "album" ? (opts.albumTrack || cur?.albumTrack || null) : null,
  };
  updateGlobalBackBtn();

  if (isDifferent) {
    state.visibleTracks = [];
    if (state.multiSelectMode) {
      state.multiSelectMode = false;
      state.selectedTracks.clear();
      updateBatchBar();
    }
  }
  if (viewName !== "album") state.lastNonAlbumView = viewName;
  if (viewName !== "settings") state.lastNonSettingsView = viewName;
  state.view = viewName;
  if ($("btn-open-settings")) {
    $("btn-open-settings").classList.toggle("mode-active", viewName === "settings");
  }
  if (viewName !== "playlist") state.activePlaylistId = null;
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === viewName);
  });
  document.querySelectorAll(".playlist-nav-item").forEach((b) => {
    b.classList.toggle("active", viewName === "playlist" && b.dataset.plId === state.activePlaylistId);
  });
  document.querySelectorAll(".view").forEach((v) => {
    v.classList.toggle("active", v.id === `view-${viewName}`);
  });
  if (isDifferent) $("content-area").scrollTop = 0;
  if (viewName === "local") state.currentNavEntry.loaded = loadLocalTracks();
  if (viewName === "cloud") state.currentNavEntry.loaded = loadCloudTracks();
  if (viewName === "recent") renderRecent();
  if (viewName === "search" && opts.isBack) renderSearchFiltered();
  if (viewName === "favorites") renderFavorites();
  if (viewName === "albums") renderFavoriteAlbums();
  if (viewName === "discover") state.currentNavEntry.loaded = loadRecommendations();
  if (viewName === "settings") loadSettingsIntoView();
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});
