import { uiText } from "./core/i18n.js";
import { showToast } from "./core/ui.js";
import "./settings/language.js";
import { state, $ } from "./core/state.js";
import "./core/icons.js";
import { apiGet } from "./core/api.js";
import "./core/native.js";
import "./player/equalizer.js";
import "./navigation.js";
import { renderSidebarPlaylists, updateAlbumCountBadge } from "./library/playlists.js";
import "./search.js";
import "./discover.js";
import "./library/tracks.js";
import { loadLocalTracks } from "./library/local.js";
import "./library/editor.js";
import "./library/cloud.js";
import { restoreLastPlaybackSession } from "./player/playback.js";
import "./player/controls.js";
import "./library/recent.js";
import "./player/video-link.js";
import "./player/queue.js";
import { toggleDrawer } from "./lyrics/sync.js";
import "./lyrics/studio.js";
import "./settings/accounts.js";
import { syncNpRangePct } from "./now-playing/controls.js";
import "./now-playing/appearance.js";
import "./now-playing/room.js";
import "./settings/layout.js";
import "./settings/theme.js";
import "./shortcuts.js";
import "./library/metadata.js";
import "./library/track-settings.js";

import "./now-playing/collection.js";
import "./player/system.js";

// Init
async function init() {
  toggleDrawer(false);
  try { if (localStorage.getItem("omni_local_view") === "folders") state.localViewMode = "folders"; } catch {}
  try {
    const [cfg, lib] = await Promise.all([apiGet("/api/config"), apiGet("/api/library")]);
    state.config = cfg;
    state.library = lib;
    renderSidebarPlaylists();
    updateAlbumCountBadge();
  } catch (e) {
    showToast(uiText("无法读取设置，请检查数据目录和磁盘连接后重试。"));
  }
  if (!state.currentTrack) restoreLastPlaybackSession();
  syncNpRangePct($("seek-bar"));
  syncNpRangePct($("volume-bar"));
  loadLocalTracks();
}

init();
// The shell can be used while the library and playback session load.
requestAnimationFrame(() => window.webkit?.messageHandlers?.omniNative?.postMessage({action:"homeReady"}));
