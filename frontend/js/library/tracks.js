import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { state, $ } from "../core/state.js";
import {
  SVG_PLAY,
  SVG_NOTE,
  SVG_EDIT,
  SVG_PLUS,
  SVG_HEART_EMPTY,
  SVG_HEART_FULL,
  SVG_CLOSE,
  SVG_FOLDER,
  SVG_FLAME,
  SVG_VIDEO,
  svgNode,
} from "../core/icons.js";
import { openConfirmDialog, el, showToast, formatTime, sourceBadge } from "../core/ui.js";
import { apiPost } from "../core/api.js";
import { renderSidebarPlaylists, openAlbumView, openPlaylistView, openPlaylistPicker } from "./playlists.js";
import { playLocalVideo, revealLocalFile, loadLocalTracks, renderLocalView } from "./local.js";
import { openTrackInfoEditor } from "./editor.js";
import { playFromList } from "../player/playback.js";
import { getTrackVideoUrl, openExternalUrl } from "../player/controls.js";
import { toggleFavorite, renderFavorites, openTrackContextMenu } from "../player/queue.js";

export function isFav(track) {
  return state.library.favorites.some((t) => t.id === track.id);
}

export function toggleMultiSelect(forceVal = null) {
  state.multiSelectMode = forceVal !== null ? forceVal : !state.multiSelectMode;
  if (!state.multiSelectMode) state.selectedTracks.clear();
  updateBatchBar();
  // Re-render active list
  if (state.view === "local") renderLocalView();
  else if (state.view === "playlist" && state.activePlaylistId) openPlaylistView(state.activePlaylistId);
  else if (state.view === "favorites") renderFavorites();
}

export function updateBatchBar() {
  const bar = $("batch-bar");
  const count = state.selectedTracks.size;
  if (!state.multiSelectMode && count === 0) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");
  bindLabel($("batch-count"), "textContent", () => uiText("已选 {0} 首", count));
  const hasLocal = Array.from(state.selectedTracks.values()).some((t) => t.source === "local");
  $("btn-batch-cover").disabled = !hasLocal;
  $("btn-batch-cover").style.opacity = hasLocal ? "1" : "0.45";
}

function buildTrackListHeader() {
  function attachColDrag(resizerEl, which) {
    resizerEl.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      resizerEl.classList.add("dragging");
      document.body.style.cursor = "col-resize";
      const startX = e.clientX;
      const rootStyle = document.documentElement.style;
      const startAlbumW = parseFloat(rootStyle.getPropertyValue("--col-album-w")) || 200;
      const startSourceW = parseFloat(rootStyle.getPropertyValue("--col-source-w")) || 104;
      const startTimeW = parseFloat(rootStyle.getPropertyValue("--col-time-w")) || 60;
      const startActionsW = parseFloat(rootStyle.getPropertyValue("--col-actions-w")) || 168;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        if (which === "title") {
          const nextAlbum = Math.max(80, Math.min(420, Math.round(startAlbumW - dx)));
          rootStyle.setProperty("--col-album-w", `${nextAlbum}px`);
          localStorage.setItem("omni_col_album_w", String(nextAlbum));
        } else if (which === "album") {
          const clampedDx = Math.max(80 - startAlbumW, Math.min(startSourceW - 72, dx));
          const nextAlbum = Math.max(80, Math.min(420, Math.round(startAlbumW + clampedDx)));
          const nextSource = Math.max(72, Math.min(220, Math.round(startSourceW - clampedDx)));
          rootStyle.setProperty("--col-album-w", `${nextAlbum}px`);
          rootStyle.setProperty("--col-source-w", `${nextSource}px`);
          localStorage.setItem("omni_col_album_w", String(nextAlbum));
          localStorage.setItem("omni_col_source_w", String(nextSource));
        } else if (which === "source") {
          const clampedDx = Math.max(72 - startSourceW, Math.min(startTimeW - 44, dx));
          const nextSource = Math.max(72, Math.min(220, Math.round(startSourceW + clampedDx)));
          const nextTime = Math.max(44, Math.min(120, Math.round(startTimeW - clampedDx)));
          rootStyle.setProperty("--col-source-w", `${nextSource}px`);
          rootStyle.setProperty("--col-time-w", `${nextTime}px`);
          localStorage.setItem("omni_col_source_w", String(nextSource));
          localStorage.setItem("omni_col_time_w", String(nextTime));
        } else if (which === "time") {
          const clampedDx = Math.max(44 - startTimeW, Math.min(startActionsW - 110, dx));
          const nextTime = Math.max(44, Math.min(180, Math.round(startTimeW + clampedDx)));
          const nextActions = Math.max(110, Math.min(260, Math.round(startActionsW - clampedDx)));
          rootStyle.setProperty("--col-time-w", `${nextTime}px`);
          rootStyle.setProperty("--col-actions-w", `${nextActions}px`);
          localStorage.setItem("omni_col_time_w", String(nextTime));
          localStorage.setItem("omni_col_actions_w", String(nextActions));
        }
      };

      const onUp = () => {
        resizerEl.classList.remove("dragging");
        document.body.style.cursor = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  const rTitle = el("div", { className: "col-resizer", title: () => uiText("拖动调整曲名列宽") });
  const rAlbum = el("div", { className: "col-resizer", title: () => uiText("拖动调整专辑列宽") });
  const rSource = el("div", { className: "col-resizer", title: () => uiText("拖动调整来源列宽") });
  const rTime = el("div", { className: "col-resizer", title: () => uiText("拖动调整时长列宽") });
  attachColDrag(rTitle, "title");
  attachColDrag(rAlbum, "album");
  attachColDrag(rSource, "source");
  attachColDrag(rTime, "time");

  return el("div", { className: "track-list-header" }, [
    el("div", { textContent: "" }),
    el("div", { className: "track-header-cell" }, [el("span", { textContent: () => uiText("曲目 / 歌手") }), rTitle]),
    el("div", { className: "track-header-cell" }, [el("span", { textContent: () => uiText("专辑 / 合集") }), rAlbum]),
    el("div", { className: "track-header-cell" }, [el("span", { textContent: () => uiText("来源") }), rSource]),
    el("div", { className: "track-header-cell" }, [el("span", { textContent: () => uiText("时长") }), rTime]),
    el("div", { textContent: () => uiText("操作"), style: "text-align:right;padding-right:6px;" }),
  ]);
}

export function artHue(track) {
  const seed = String(track.artist || "") + track.title;
  return Array.from(seed).reduce((v, c) => (v * 31 + c.codePointAt(0)) % 360, 220);
}

function fallbackArt(track) {
  const art = el("div", { className: "track-thumb" }, [svgNode(track.media_type === "video" ? SVG_VIDEO : SVG_NOTE)]);
  art.style.setProperty("--hue", artHue(track));
  return art;
}

export function renderTrackList(container, tracks, opts = {}) {
  if (!container.closest(".view:not(.active)")) {
    state.visibleTracks = tracks || [];
    state.visibleContext = { type: opts.playlistId ? "playlist" : (opts.context || state.view), playlistId: opts.playlistId || null };
  }

  if (!tracks || tracks.length === 0) {
    container.replaceChildren(el("p", { className: "muted", textContent: () => uiText("暂无曲目") }));
    return;
  }
  container.replaceChildren(
    container.id === "local-tracks" ? document.createDocumentFragment() : buildTrackListHeader(),
    ...tracks.map((track, idx) => {
      const isSelected = state.selectedTracks.has(track.id);
      const chk = state.multiSelectMode
        ? el("input", {
            type: "checkbox",
            className: "track-checkbox",
            checked: isSelected ? "checked" : null,
            onClick: (e) => {
              e.stopPropagation();
              if (e.target.checked) state.selectedTracks.set(track.id, track);
              else state.selectedTracks.delete(track.id);
              rowNode.classList.toggle("selected", e.target.checked);
              updateBatchBar();
            },
          })
        : null;
      if (chk) chk.checked = isSelected;

      const thumbInner = track.cover
        ? el("img", { className: "track-thumb", src: track.cover, alt: track.title, loading: "lazy",
            onError: event => event.target.replaceWith(fallbackArt(track)) })
        : fallbackArt(track);
      const thumbBtn = el("button", {
        type: "button",
        className: "track-thumb-btn",
        "aria-label": () => uiText("播放 {0} · {1}", track.title, artistLabel(track) || ""),
        title: () => track.media_type === "video" ? uiText("点击播放视频") : uiText("点击封面播放"),
        onClick: (e) => {
          e.stopPropagation();
          if (track.media_type === "video") playLocalVideo(track);
          else playFromList(tracks, idx);
        },
      }, [
        thumbInner,
        el("span", { className: "track-thumb-overlay" }, [svgNode(SVG_PLAY)]),
      ]);

      const titleText = track.is_preview ? uiText("{0} (试听 30s)", track.title) : track.title;
      const revealBtn = track.source === "local" && track.file_path
        ? el("button", {
            className: "icon-btn",
            title: () => uiText("在访达中打开所在目录"),
            onClick: (e) => {
              e.stopPropagation();
              revealLocalFile(track.file_path);
            },
          }, [svgNode(SVG_FOLDER)])
        : null;

      const editBtn = track.source === "local"
        ? el("button", {
            className: "icon-btn",
            title: () => uiText("编辑歌曲名称、封面与歌词（仅本地音乐）"),
            onClick: (e) => {
              e.stopPropagation();
              openTrackInfoEditor(track);
            },
          }, [svgNode(SVG_EDIT)])
        : null;

      const plBtn = el("button", {
        className: "icon-btn",
        title: () => uiText("添加到播放列表"),
        onClick: (e) => {
          e.stopPropagation();
          openPlaylistPicker(track);
        },
      }, [svgNode(SVG_PLUS)]);

      const videoUrl = getTrackVideoUrl(track);
      const watchVideoBtn = videoUrl
        ? el("button", {
            className: "icon-btn",
            title: () => uiText("在浏览器中看视频"),
            "aria-label": () => uiText("在浏览器中看视频"),
            onClick: (e) => {
              e.stopPropagation();
              openExternalUrl(videoUrl);
            },
          }, [svgNode(SVG_VIDEO)])
        : null;

      const favBtn = el("button", {
        className: "icon-btn",
        title: () => uiText("收藏"),
        onClick: (e) => {
          e.stopPropagation();
          toggleFavorite(track, favBtn);
        },
      }, [svgNode(isFav(track) ? SVG_HEART_FULL : SVG_HEART_EMPTY)]);

      const removeBtn = opts.playlistId
        ? el("button", {
            className: "icon-btn",
            title: () => uiText("从播放列表移除"),
            onClick: async (e) => {
              e.stopPropagation();
              const pl = state.library.playlists.find((p) => p.id === opts.playlistId);
              if (!pl) return;
              pl.tracks = pl.tracks.filter((t) => t.id !== track.id);
              await apiPost("/api/library", state.library);
              renderSidebarPlaylists();
              openPlaylistView(pl.id);
            },
          }, [svgNode(SVG_CLOSE)])
        : null;

      const badgeText = () =>
        track.media_type === "video"
          ? uiText("视频 · {0}", track.format || "MP4")
          : (track.source === "local" && track.format ? uiText("本地 · {0}", track.format) : uiText(track.source_label));
      const isPlaying = state.currentTrack && state.currentTrack.id === track.id;
      const popNode = track.popularity > 0
        ? el("span", { className: "pop-pill", style: "display:inline-flex;align-items:center;gap:3px;" }, [
            svgNode(SVG_FLAME),
            document.createTextNode(String(Math.round(track.popularity))),
          ])
        : null;

      let vipNode = null;
      if (track.vip_status === "vip") {
        vipNode = el("span", { className: "vip-pill vip-pill-vip", textContent: "VIP" });
      } else if (track.vip_status === "paid") {
        vipNode = el("span", { className: "vip-pill vip-pill-vip", textContent: () => uiText("付费") });
      } else if (track.vip_status === "free" && track.source !== "bilibili") {
        vipNode = el("span", { className: "vip-pill vip-pill-free", textContent: () => uiText("免费") });
      }

      const rowNode = el("div", {
        "data-song": track.id,
        className: `track-row ${isPlaying ? "playing" : ""} ${state.multiSelectMode ? "multi-mode" : ""} ${isSelected ? "selected" : ""}`,
        onClick: () => {
          if (state.multiSelectMode) {
            if (state.selectedTracks.has(track.id)) state.selectedTracks.delete(track.id);
            else state.selectedTracks.set(track.id, track);
            if (chk) chk.checked = state.selectedTracks.has(track.id);
            rowNode.classList.toggle("selected", state.selectedTracks.has(track.id));
            updateBatchBar();
          } else {
            container.querySelectorAll(".track-row.selected").forEach((r) => r.classList.remove("selected"));
            rowNode.classList.add("selected");
          }
        },
        onDblClick: (event) => {
          if (state.multiSelectMode || event.target.closest("button, input, .track-album-link")) return;
          if (track.media_type === "video") return playLocalVideo(track);
          playFromList(tracks, idx);
        },
        onContextMenu: (e) => {
          if (state.multiSelectMode) return;
          e.preventDefault();
          container.querySelectorAll(".track-row.selected").forEach((r) => r.classList.remove("selected"));
          rowNode.classList.add("selected");
          openTrackContextMenu(e, track, tracks, idx);
        },
      }, [
        chk,
        thumbBtn,
        el("div", { className: "track-title-col" }, [
          el("div", { className: "track-name", style: "display:flex;align-items:center;" }, [
            el("span", { textContent: titleText, style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" }),
            vipNode,
            popNode,
          ]),
          el("div", { className: "track-artist", textContent: () => artistLabel(track) }),
        ]),
        el("div", {
          className: `track-album ${track.album && track.album !== "Unknown Album" ? "track-album-link" : ""}`,
          textContent: track.album || "-",
          title: () => track.album && track.album !== "Unknown Album" ? uiText("查看专辑：{0}", track.album) : "",
          onClick: (e) => {
            if (state.multiSelectMode) return;
            if (track.album && track.album !== "Unknown Album") {
              e.stopPropagation();
              openAlbumView(track);
            }
          },
        }),
        sourceBadge(track.source, badgeText),
        el("div", { className: "time-text time-col", textContent: formatTime(track.duration) }),
        el("div", { className: "track-actions" }, [revealBtn, editBtn, watchVideoBtn, plBtn, favBtn, removeBtn]),
      ]);
      return rowNode;
    })
  );
}

// Batch Action Bar Handlers
$("btn-batch-done").addEventListener("click", () => toggleMultiSelect(false));
$("btn-batch-select-all").addEventListener("click", () => {
  state.visibleTracks.forEach((t) => state.selectedTracks.set(t.id, t));
  updateBatchBar();
  renderTrackList(
    state.view === "playlist" ? $("playlist-tracks") : state.view === "favorites" ? $("favorites-tracks") : $("local-tracks"),
    state.visibleTracks,
    state.visibleContext
  );
});

$("btn-batch-add-pl").addEventListener("click", () => {
  const arr = Array.from(state.selectedTracks.values());
  if (!arr.length) return showToast(uiText("请先选择歌曲"));
  openPlaylistPicker(arr);
});

$("btn-batch-cover").addEventListener("click", () => {
  const localSelected = Array.from(state.selectedTracks.values()).filter((t) => t.source === "local" && t.file_path);
  if (!localSelected.length) {
    return showToast(uiText("仅支持更改本地音乐的专辑封面"));
  }
  state.batchCoverPath = "";
  $("batch-cover-url").value = "";
  bindLabel($("batch-cover-hint"), "textContent", () => uiText("将为选中的 {0} 首本地音乐统一更换封面（非本地曲目已自动忽略）", localSelected.length));
  $("batch-cover-dialog").showModal();
});

$("btn-batch-pick-cover").addEventListener("click", () => {
  if (window.webkit?.messageHandlers?.omniNative) {
    window.webkit.messageHandlers.omniNative.postMessage({ action: "pickImage" });
  } else {
    showToast(uiText("请在下方输入图片 URL"));
  }
});

$("btn-save-batch-cover").addEventListener("click", async () => {
  const localPaths = Array.from(state.selectedTracks.values())
    .filter((t) => t.source === "local" && t.file_path)
    .map((t) => t.file_path);
  const url = $("batch-cover-url").value.trim();
  const res = await apiPost("/api/local/batch_cover", {
    file_paths: localPaths,
    cover_source_path: state.batchCoverPath || "",
    cover_url: url.startsWith("http") ? url : "",
  });
  $("batch-cover-dialog").close();
  if (res.ok) {
    showToast(uiText("已为 {0} 首本地音乐更新封面", res.updated));
    toggleMultiSelect(false);
    loadLocalTracks();
  }
});

$("btn-batch-delete").addEventListener("click", async () => {
  const arr = Array.from(state.selectedTracks.values());
  if (!arr.length) return showToast(uiText("请先选择要删除的歌曲"));

  if (state.view === "playlist" && state.activePlaylistId) {
    const pl = state.library.playlists.find((p) => p.id === state.activePlaylistId);
    if (!pl) return;
    const ids = new Set(arr.map((t) => t.id));
    pl.tracks = pl.tracks.filter((t) => !ids.has(t.id));
    await apiPost("/api/library", state.library);
    toggleMultiSelect(false);
    renderSidebarPlaylists();
    openPlaylistView(pl.id);
    showToast(uiText("已从播放列表移除 {0} 首曲目", arr.length));
    return;
  }

  if (state.view === "favorites") {
    const ids = new Set(arr.map((t) => t.id));
    state.library.favorites = state.library.favorites.filter((t) => !ids.has(t.id));
    await apiPost("/api/library", state.library);
    toggleMultiSelect(false);
    renderFavorites();
    showToast(uiText("已取消收藏 {0} 首曲目", arr.length));
    return;
  }

  const localPaths = arr.filter((t) => t.source === "local" && t.file_path).map((t) => t.file_path);
  if (!localPaths.length) return showToast(uiText("当前仅支持删除本地音乐文件或歌单内曲目"));
  const ok = await openConfirmDialog(uiText("删除本地歌曲"), uiText("确定将选中的 {0} 首本地音乐移至废纸篓吗？", localPaths.length));
  if (!ok) return;
  const res = await apiPost("/api/local/delete", { file_paths: localPaths });
  if (res.ok) {
    toggleMultiSelect(false);
    loadLocalTracks();
    showToast(res.deleted === localPaths.length
      ? uiText("已将 {0} 首歌曲移至废纸篓", res.deleted)
      : uiText("部分文件未移至废纸篓。请检查访达权限。"));
  }
});
