import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { state, audio, $ } from "../core/state.js";
import { SVG_PLAY, SVG_NOTE, SVG_HEART_EMPTY, SVG_HEART_FULL, svgNode } from "../core/icons.js";
import { el, showToast } from "../core/ui.js";
import { apiPost } from "../core/api.js";
import { renderSidebarPlaylists, openAlbumView, openPlaylistView, openPlaylistPicker } from "../library/playlists.js";
import { isFav, renderTrackList } from "../library/tracks.js";
import { revealLocalFile } from "../library/local.js";
import { openTrackInfoEditor } from "../library/editor.js";
import { playFromList, playAtIndex, saveLastPlaybackSession } from "./playback.js";
import { getTrackVideoUrl, openExternalUrl } from "./controls.js";
import { saveTrackMetaToLibrary } from "../library/metadata.js";
import { saveOnlineTrackLyricsToLibrary } from "../library/track-settings.js";

// Queue & Favorites
function removeFromQueue(idx) {
  if (idx < 0 || idx >= state.queue.length) return;
  const [removed] = state.queue.splice(idx, 1);
  if (!state.queue.length) {
    state.currentIndex = -1;
    renderQueue();
    saveLastPlaybackSession(true);
    showToast(uiText("已从队列移除：{0}", removed?.title || uiText("曲目")));
    return;
  }
  if (idx < state.currentIndex) {
    state.currentIndex -= 1;
  } else if (idx === state.currentIndex) {
    const nextIdx = Math.min(idx, state.queue.length - 1);
    if (!audio.paused) {
      playAtIndex(nextIdx);
      showToast(uiText("已从队列移除：{0}", removed?.title || uiText("曲目")));
      return;
    }
    state.currentIndex = nextIdx;
  }
  renderQueue();
  saveLastPlaybackSession(true);
  showToast(uiText("已从队列移除：{0}", removed?.title || uiText("曲目")));
}

export function renderQueue() {
  const qEl = $("queue-list");
  const npQEl = $("np-queue-list");
  if ($("np-queue-count")) bindLabel($("np-queue-count"), "textContent", () => uiText("{0} 首", state.queue.length));

  const buildItems = () =>
    state.queue.map((t, i) =>
      el("div", {
        className: `candidate-item ${i === state.currentIndex ? "playing" : ""}`,
        onClick: () => playAtIndex(i),
      }, [
        el("div", { style: "min-width:0;flex:1;" }, [
          el("div", { className: "track-name", textContent: t.title }),
          el("div", { className: "track-artist", textContent: () => `${artistLabel(t)} · ${uiText(t.source_label) || t.source}` }),
        ]),
        i === state.currentIndex ? svgNode(SVG_PLAY) : null,
        el("button", {
          type: "button",
          className: "icon-btn queue-remove-btn",
          title: () => uiText("从播放队列移除"),
          "aria-label": () => uiText("从播放队列移除"),
          textContent: "×",
          onClick: (e) => {
            e.stopPropagation();
            removeFromQueue(i);
          },
        }),
      ])
    );

  if (!state.queue.length) {
    qEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("播放队列为空") }));
    if (npQEl) npQEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("播放队列为空") }));
    return;
  }
  qEl.replaceChildren(...buildItems());
  if (npQEl) npQEl.replaceChildren(...buildItems());
}

export async function toggleFavorite(track, btnNode = null) {
  if (!track) return;
  const exists = isFav(track);
  const defPl = (state.library.playlists || []).find((p) => p.id === "pl_default");
  if (exists) {
    state.library.favorites = state.library.favorites.filter((t) => t.id !== track.id);
    if (defPl) defPl.tracks = (defPl.tracks || []).filter((t) => t.id !== track.id);
    showToast(uiText("已取消收藏: {0}", track.title));
  } else {
    state.library.favorites = [track, ...state.library.favorites];
    if (defPl && !(defPl.tracks || []).some((t) => t.id === track.id)) {
      defPl.tracks = [track, ...(defPl.tracks || [])];
    }
    showToast(uiText("已收藏到「我的收藏」与「我喜欢的音乐」"));
  }
  const favNow = isFav(track);
  if (btnNode) {
    btnNode.innerHTML = favNow ? SVG_HEART_FULL : SVG_HEART_EMPTY;
    btnNode.classList.toggle("mode-active", favNow);
  }
  if (state.currentTrack && state.currentTrack.id === track.id) {
    $("btn-fav-current").innerHTML = favNow ? SVG_HEART_FULL : SVG_HEART_EMPTY;
    $("btn-fav-current").classList.toggle("mode-active", favNow);
    if ($("btn-np-fav")) {
      $("btn-np-fav").innerHTML = favNow ? SVG_HEART_FULL : SVG_HEART_EMPTY;
      $("btn-np-fav").classList.toggle("mode-active", favNow);
    }
  }
  renderSidebarPlaylists();
  await apiPost("/api/library", state.library);
  if (state.view === "favorites") renderFavorites();
  if (state.view === "playlist" && state.activePlaylistId === "pl_default") openPlaylistView("pl_default");
}

$("btn-fav-current").addEventListener("click", () => {
  if (state.currentTrack) toggleFavorite(state.currentTrack);
});

document.querySelectorAll("#favorites-tabs .tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("#favorites-tabs .tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.favTab = tab.dataset.favTab;
    renderFavorites();
  });
});

function renderAlbumCardsInto(container) {
  const albums = state.library.favorite_albums || [];
  if (!albums.length) {
    container.replaceChildren(el("p", { className: "muted", textContent: () => uiText("暂无收藏的专辑，点击任意专辑进入详情页即可收藏") }));
    return;
  }
  container.replaceChildren(
    ...albums.map((al) => {
      const coverNode = al.cover
        ? el("img", { src: al.cover, alt: al.title, loading: "lazy" })
        : svgNode(SVG_NOTE);
      return el("div", {
        className: "music-card",
        onClick: () => openAlbumView({
          source: al.source,
          source_label: al.source_label,
          album_id: al.album_id,
          album: al.title,
          artist: al.artist,
          cover: al.cover,
        }),
      }, [
        el("div", { className: "card-cover-wrap" }, [coverNode]),
        el("div", { className: "card-title", textContent: al.title }),
        el("div", { className: "card-sub", textContent: () => `${al.artist || uiText("未知歌手")} · ${uiText(al.source_label) || al.source}` }),
      ]);
    })
  );
}

export function renderFavoriteAlbums() {
  renderAlbumCardsInto($("albums-grid"));
}

export function renderFavorites() {
  const isTracks = state.favTab !== "albums";
  $("favorites-tracks").classList.toggle("hidden", !isTracks);
  $("favorites-albums").classList.toggle("hidden", isTracks);
  if (isTracks) {
    renderTrackList($("favorites-tracks"), state.library.favorites || []);
  } else {
    renderAlbumCardsInto($("favorites-albums"));
  }
}
// Queue Helper: Play Next + Right-Click Track Context Menu
function playNextInQueue(track) {
  if (!track) return;
  if (!state.queue.length || state.currentIndex < 0) {
    playFromList([track], 0);
    return;
  }
  const insertAt = Math.min(state.queue.length, state.currentIndex + 1);
  // Remove existing upcoming duplicate to avoid clutter
  for (let i = state.queue.length - 1; i >= insertAt; i--) {
    if (state.queue[i]?.id === track.id) state.queue.splice(i, 1);
  }
  state.queue.splice(insertAt, 0, track);
  renderQueue();
  showToast(uiText("已设为下一首播放：{0}", track.title));
}

let activeContextMenuEl = null;
export function closeTrackContextMenu() {
  if (activeContextMenuEl) {
    activeContextMenuEl.remove();
    activeContextMenuEl = null;
  }
}
document.addEventListener("click", closeTrackContextMenu);
document.addEventListener("scroll", closeTrackContextMenu, true);

export function openTrackContextMenu(e, track, tracks, idx) {
  closeTrackContextMenu();
  const menu = el("div", { className: "track-context-menu" });
  const addItem = (label, onSelect) => {
    menu.appendChild(
      el("button", {
        type: "button",
        className: "track-context-item",
        textContent: label,
        onClick: (ev) => {
          ev.stopPropagation();
          closeTrackContextMenu();
          onSelect();
        },
      })
    );
  };

  addItem(uiText("立即播放"), () => playFromList(tracks, idx));
  addItem(uiText("下一首播放"), () => playNextInQueue(track));
  addItem(uiText("添加到歌单"), () => openPlaylistPicker(track));

  const videoUrl = getTrackVideoUrl(track);
  if (videoUrl || (track.source === "local" && track.file_path)) {
    menu.appendChild(el("div", { className: "track-context-sep" }));
  }
  if (videoUrl) {
    addItem(uiText("在浏览器中查看原视频"), () => openExternalUrl(videoUrl));
  }
  if (track.source !== "local") {
    addItem(uiText("保存歌词到已保存列表"), () => saveOnlineTrackLyricsToLibrary(track));
    if (track.album || track.cover) {
      addItem(uiText("保存专辑与封面到库"), () => saveTrackMetaToLibrary(track));
    }
  }
  if (track.source === "local" && track.file_path) {
    addItem(uiText("在访达中显示"), () => revealLocalFile(track.file_path));
    addItem(uiText("编辑歌曲信息"), () => openTrackInfoEditor(track));
  }

  document.body.appendChild(menu);
  activeContextMenuEl = menu;
  const rect = menu.getBoundingClientRect();
  const x = Math.min(window.innerWidth - rect.width - 10, Math.max(8, e.clientX));
  const y = Math.min(window.innerHeight - rect.height - 10, Math.max(8, e.clientY));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}
