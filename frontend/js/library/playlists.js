import { bindLabel, uiText } from "../core/i18n.js";
import { state, $ } from "../core/state.js";
import { SVG_NOTE, SVG_HEART_EMPTY, SVG_HEART_FULL, svgNode } from "../core/icons.js";
import { openInputDialog, el, showToast } from "../core/ui.js";
import { apiGet, apiPost } from "../core/api.js";
import { goBack, switchView } from "../navigation.js";
import { toggleMultiSelect, renderTrackList } from "./tracks.js";
import { applyLocalFilterAndSort } from "./local.js";
import { playFromList } from "../player/playback.js";
import { renderFavoriteAlbums, renderFavorites } from "../player/queue.js";

// Playlists (Apple Music style)
export function renderSidebarPlaylists() {
  const listEl = $("sidebar-playlist-list");
  const playlists = state.library.playlists || [];
  listEl.replaceChildren(
    ...playlists.map((pl) =>
      el("button", {
        className: `playlist-nav-item ${state.view === "playlist" && state.activePlaylistId === pl.id ? "active" : ""}`,
        "data-pl-id": pl.id,
        onClick: () => openPlaylistView(pl.id),
      }, [
        el("span", { style: "display:inline-flex;align-items:center;gap:7px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" }, [
          svgNode(SVG_NOTE),
          el("span", { textContent: () => playlistName(pl) }),
        ]),
        el("span", { className: "muted", textContent: String((pl.tracks || []).length) }),
      ])
    )
  );
}

function isAlbumFav(albumObj) {
  if (!albumObj) return false;
  return (state.library.favorite_albums || []).some((a) => a.id === albumObj.id);
}

function updateAlbumFavBtn() {
  const btn = $("btn-al-fav");
  if (!btn) return;
  const fav = isAlbumFav(state.currentAlbum);
  btn.classList.toggle("mode-active", fav);
  btn.replaceChildren(
    svgNode(fav ? SVG_HEART_FULL : SVG_HEART_EMPTY),
    document.createTextNode(fav ? uiText("已收藏专辑") : uiText("收藏专辑"))
  );
}

export async function openAlbumView(track, opts = {}) {
  if (!track || !track.album) return;
  const prevView = state.view === "album" ? state.lastNonAlbumView : state.view;
  state.lastNonAlbumView = prevView;
  switchView("album", { ...opts, albumTrack: track });
  const entry = state.currentNavEntry;
  state.albumTracks = [];

  const alKey = `${track.source}_${track.album_id || track.album}`;
  state.currentAlbum = {
    id: alKey,
    source: track.source,
    source_label: track.source_label || track.source,
    album_id: track.album_id || "",
    title: track.album,
    artist: track.artist || "",
    cover: track.cover || "",
  };
  updateAlbumFavBtn();

  $("al-hero-title").textContent = track.album;
  bindLabel($("al-hero-sub"), "textContent", () => uiText("{0} · 正在加载专辑曲目...", track.artist || ""));
  $("al-hero-desc").textContent = "";
  const heroCover = $("al-hero-cover");
  if (track.cover) {
    heroCover.replaceChildren(el("img", { src: track.cover, alt: track.album }));
  } else {
    heroCover.replaceChildren(svgNode(SVG_NOTE));
  }
  $("album-tracks").replaceChildren(el("p", { className: "muted", textContent: () => uiText("正在加载专辑内容...") }));

  try {
    const res = await apiGet(
      `/api/album?source=${encodeURIComponent(track.source)}&album_id=${encodeURIComponent(track.album_id || "")}&album=${encodeURIComponent(track.album)}`
    );
    if (state.currentNavEntry !== entry) return;
    const al = res.album || {};
    const tracks = res.tracks || [];
    state.albumTracks = tracks;
    state.currentAlbum.title = al.title || track.album;
    state.currentAlbum.artist = al.artist || track.artist || "";
    state.currentAlbum.cover = al.cover || track.cover || "";
    state.currentAlbum.track_count = tracks.length;
    updateAlbumFavBtn();

    $("al-hero-title").textContent = state.currentAlbum.title;
    const metaParts = () => [state.currentAlbum.artist, al.date, uiText("{0} 首歌曲", tracks.length)].filter(Boolean);
    bindLabel($("al-hero-sub"), "textContent", () => metaParts().join(" · "));
    $("al-hero-desc").textContent = al.desc || "";
    if (state.currentAlbum.cover) heroCover.replaceChildren(el("img", { src: state.currentAlbum.cover, alt: state.currentAlbum.title }));
    renderTrackList($("album-tracks"), tracks, { context: "album" });
  } catch (err) {
    if (state.currentNavEntry !== entry) return;
    $("album-tracks").replaceChildren(el("p", { className: "muted", textContent: () => uiText("加载专辑失败: {0}", uiText("请检查连接或文件访问权限后重试。")) }));
  }
}

$("btn-al-back")?.addEventListener("click", () => state.viewHistory.length ? goBack() : switchView("local"));
$("btn-al-play-all")?.addEventListener("click", () => {
  if (state.albumTracks.length) playFromList(state.albumTracks, 0);
});
export function updateAlbumCountBadge() {
  if ($("sidebar-album-count")) {
    $("sidebar-album-count").textContent = String((state.library.favorite_albums || []).length);
  }
}

$("btn-al-fav")?.addEventListener("click", async () => {
  const al = state.currentAlbum;
  if (!al) return;
  state.library.favorite_albums = state.library.favorite_albums || [];
  if (isAlbumFav(al)) {
    state.library.favorite_albums = state.library.favorite_albums.filter((a) => a.id !== al.id);
    showToast(uiText("已取消收藏专辑：{0}", al.title));
  } else {
    state.library.favorite_albums = [al, ...state.library.favorite_albums];
    showToast(uiText("已收藏专辑：{0}", al.title));
  }
  updateAlbumFavBtn();
  updateAlbumCountBadge();
  await apiPost("/api/library", state.library);
  if (state.view === "favorites") renderFavorites();
  if (state.view === "albums") renderFavoriteAlbums();
});

export function openPlaylistView(plId, opts = {}) {
  state.activePlaylistId = plId;
  switchView("playlist", opts);
  const pl = (state.library.playlists || []).find((p) => p.id === plId);
  if (!pl) return;
  bindLabel($("pl-hero-title"), "textContent", () => playlistName(pl));
  const tracks = pl.tracks || [];
  const createdStr = () => pl.created_at ? uiText("{0} 创建 · ", pl.created_at) : "";
  bindLabel($("pl-hero-sub"), "textContent", () => uiText("{0}{1} 首歌曲", createdStr(), tracks.length));
  bindLabel($("pl-hero-desc"), "textContent", () => pl.description || uiText("点击右上角「编辑」可完善歌单名称、封面与简介"));
  if ($("pl-tab-count")) $("pl-tab-count").textContent = String(tracks.length);

  const heroCover = $("pl-hero-cover");
  const customCover = pl.cover || tracks.find((t) => t.cover)?.cover;
  if (customCover) {
    heroCover.replaceChildren(el("img", { src: customCover, alt: () => playlistName(pl) }));
  } else {
    heroCover.replaceChildren(svgNode(SVG_NOTE));
  }

  applyPlaylistFilterAndSort();
}

function applyPlaylistFilterAndSort() {
  const pl = (state.library.playlists || []).find((p) => p.id === state.activePlaylistId);
  if (!pl) return;
  let list = [...(pl.tracks || [])];
  const q = ($("pl-filter-input")?.value || "").trim().toLowerCase();
  if (q) {
    list = list.filter((t) =>
      (t.title || "").toLowerCase().includes(q) ||
      (t.artist || "").toLowerCase().includes(q) ||
      (t.album || "").toLowerCase().includes(q)
    );
  }
  const sortBy = state.plSortBy || $("pl-sort-select")?.value || "default";
  const cmp = (a, b, key) => (a[key] || "").localeCompare(b[key] || "", document.documentElement.lang);
  if (sortBy === "title_asc") list.sort((a, b) => cmp(a, b, "title"));
  else if (sortBy === "title_desc") list.sort((a, b) => cmp(b, a, "title"));
  else if (sortBy === "artist_asc") list.sort((a, b) => cmp(a, b, "artist"));
  else if (sortBy === "artist_desc") list.sort((a, b) => cmp(b, a, "artist"));
  else if (sortBy === "album_asc") list.sort((a, b) => cmp(a, b, "album"));
  else if (sortBy === "album_desc") list.sort((a, b) => cmp(b, a, "album"));
  else if (sortBy === "source_asc") list.sort((a, b) => cmp(a, b, "source_label"));
  else if (sortBy === "source_desc") list.sort((a, b) => cmp(b, a, "source_label"));
  else if (sortBy === "duration_asc") list.sort((a, b) => (a.duration || 0) - (b.duration || 0));
  else if (sortBy === "duration_desc") list.sort((a, b) => (b.duration || 0) - (a.duration || 0));

  updateTableHeadSortUI("pl-table-head", sortBy);
  renderTrackList($("playlist-tracks"), list, { playlistId: pl.id });
}

$("pl-filter-input")?.addEventListener("input", applyPlaylistFilterAndSort);
$("pl-sort-select")?.addEventListener("change", (e) => {
  state.plSortBy = e.target.value;
  applyPlaylistFilterAndSort();
});

export function updateTableHeadSortUI(headId, sortVal) {
  const head = $(headId);
  if (!head) return;
  const [key, dir] = sortVal === "default" ? ["", ""] : sortVal.split("_");
  head.querySelectorAll(".th-sort").forEach((btn) => {
    const k = btn.dataset.sortKey;
    const baseLabel = btn.dataset.baseLabel || btn.textContent.replace(/[↑↓\s]+$/g, "");
    btn.dataset.baseLabel = baseLabel;
    if (k === key) {
      btn.classList.add("active");
      btn.textContent = `${baseLabel} ${dir === "asc" ? "↑" : "↓"}`;
    } else {
      btn.classList.remove("active");
      btn.textContent = baseLabel;
    }
  });
}

document.querySelectorAll(".th-sort").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.sortTarget;
    const key = btn.dataset.sortKey;
    const cur = target === "local" ? state.localSortBy : state.plSortBy;
    let next = `${key}_asc`;
    if (cur === `${key}_asc`) next = `${key}_desc`;
    else if (cur === `${key}_desc`) next = "default";

    if (target === "local") {
      state.localSortBy = next;
      if ($("local-sort-select")) $("local-sort-select").value = next;
      applyLocalFilterAndSort();
    } else {
      state.plSortBy = next;
      if ($("pl-sort-select")) $("pl-sort-select").value = next;
      applyPlaylistFilterAndSort();
    }
  });
});

$("btn-new-playlist").addEventListener("click", async () => {
  const name = await openInputDialog(uiText("新建播放列表"), "", uiText("例如：深夜循环、车载精选"));
  if (!name) return;
  const today = new Date().toISOString().slice(0, 10);
  const pl = { id: `pl_${Date.now()}`, name, created_at: today, description: "", cover: "", tracks: [] };
  state.library.playlists = [...(state.library.playlists || []), pl];
  await apiPost("/api/library", state.library);
  renderSidebarPlaylists();
  openPlaylistView(pl.id);
  showToast(uiText("已创建播放列表「{0}」", playlistName(pl)));
});

$("btn-pl-play-all").addEventListener("click", () => {
  const pl = (state.library.playlists || []).find((p) => p.id === state.activePlaylistId);
  if (pl && pl.tracks?.length) playFromList(pl.tracks, 0);
});

$("btn-multi-local").addEventListener("click", () => toggleMultiSelect());
$("btn-multi-playlist").addEventListener("click", () => toggleMultiSelect());

$("btn-pl-edit").addEventListener("click", () => {
  const pl = (state.library.playlists || []).find((p) => p.id === state.activePlaylistId);
  if (!pl) return;
  $("pl-edit-name").value = pl.name || "";
  $("pl-edit-desc").value = pl.description || "";
  $("pl-edit-cover").value = pl.cover || "";
  $("playlist-edit-dialog").showModal();
});

$("btn-save-pl-edit").addEventListener("click", async () => {
  const pl = (state.library.playlists || []).find((p) => p.id === state.activePlaylistId);
  if (!pl) return;
  const newName = $("pl-edit-name").value.trim();
  if (!newName) return showToast(uiText("歌单名称不能为空"));
  pl.name = newName;
  pl.description = $("pl-edit-desc").value.trim();
  pl.cover = $("pl-edit-cover").value.trim();
  await apiPost("/api/library", state.library);
  $("playlist-edit-dialog").close();
  renderSidebarPlaylists();
  openPlaylistView(pl.id);
  showToast(uiText("歌单信息已更新"));
});

$("btn-pl-delete").addEventListener("click", async () => {
  const pl = (state.library.playlists || []).find((p) => p.id === state.activePlaylistId);
  if (!pl) return;
  state.library.playlists = state.library.playlists.filter((p) => p.id !== pl.id);
  await apiPost("/api/library", state.library);
  renderSidebarPlaylists();
  switchView("local");
  showToast(uiText("已删除播放列表「{0}」", playlistName(pl)));
});

export function openPlaylistPicker(tracksOrTrack) {
  if (!tracksOrTrack) return;
  const arr = Array.isArray(tracksOrTrack) ? tracksOrTrack : [tracksOrTrack];
  if (!arr.length) return;
  state.pickerTracks = arr;
  const listEl = $("picker-playlist-list");
  const playlists = state.library.playlists || [];
  listEl.replaceChildren(
    ...playlists.map((pl) =>
      el("div", {
        className: "candidate-item",
        onClick: async () => {
          await addTracksToPlaylist(pl.id, state.pickerTracks);
          $("playlist-picker-dialog").close();
        },
      }, [
        el("div", {}, [
          el("div", { className: "track-name", textContent: () => playlistName(pl) }),
          el("div", { className: "track-artist", textContent: () => uiText("{0} 首歌曲", (pl.tracks || []).length) }),
        ]),
        el("span", { className: "btn btn-ghost btn-sm", textContent: () => uiText("添加") }),
      ])
    )
  );
  $("picker-new-pl-name").value = "";
  $("playlist-picker-dialog").showModal();
}

async function addTracksToPlaylist(plId, tracks) {
  const pl = (state.library.playlists || []).find((p) => p.id === plId);
  if (!pl) return;
  pl.tracks = pl.tracks || [];
  let added = 0;
  for (const track of tracks) {
    if (!pl.tracks.some((t) => t.id === track.id)) {
      pl.tracks.push(track);
      added++;
    }
  }
  if (added > 0) {
    await apiPost("/api/library", state.library);
    renderSidebarPlaylists();
    showToast(uiText("已添加 {0} 首曲目到「{1}」", added, playlistName(pl)));
  } else {
    showToast(uiText("「{0}」中已包含所选曲目", playlistName(pl)));
  }
}

$("btn-picker-create-pl").addEventListener("click", async () => {
  const name = $("picker-new-pl-name").value.trim();
  if (!name) return showToast(uiText("请输入播放列表名称"));
  const pl = { id: `pl_${Date.now()}`, name, tracks: [...state.pickerTracks] };
  state.library.playlists = [...(state.library.playlists || []), pl];
  await apiPost("/api/library", state.library);
  renderSidebarPlaylists();
  $("playlist-picker-dialog").close();
  showToast(uiText("已新建「{0}」并添加 {1} 首曲目", name, state.pickerTracks.length));
});

$("btn-add-current-pl").addEventListener("click", () => {
  if (state.currentTrack) openPlaylistPicker(state.currentTrack);
});


function playlistName(pl) {
  return pl.id === "pl_default" && pl.name === "我喜欢的音乐" ? uiText(pl.name) : pl.name;
}
