import { state, $ } from "../core/state.js";
import { el, showToast } from "../core/ui.js";
import { apiGet, apiPost } from "../core/api.js";
import { loadLocalTracks } from "./local.js";
import { openTrackInfoEditor } from "./editor.js";
import { updatePlayerSubLinks, saveLastPlaybackSession } from "../player/playback.js";
import { saveTrackLyricOffset, applyLyricsToPlayer } from "../lyrics/sync.js";
import { syncNowPlayingTrackUI } from "../now-playing/controls.js";
import {
  refreshTrackSettings,
  saveOnlineTrackLyricsToLibrary,
} from "./track-settings.js";

export function getSavedMetaList() {
  try {
    const arr = JSON.parse(localStorage.getItem("omni_saved_meta") || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function setSavedMetaList(list) {
  try {
    localStorage.setItem("omni_saved_meta", JSON.stringify(list));
  } catch {}
}

export function saveTrackMetaToLibrary(track, silent = false) {
  if (!track || (!track.album && !track.cover)) {
    if (!silent) showToast("当前曲目暂无可保存的专辑或封面");
    return;
  }
  const list = getSavedMetaList();
  const normAlbum = (track.album || track.title || "").trim().toLowerCase();
  const normCover = (track.cover || "").trim();
  const key = `${normAlbum}::${normCover || track.id || ""}`;
  const entry = {
    id: key,
    title: track.title || "未知歌曲",
    artist: track.artist || "",
    album: track.album || "",
    cover: track.cover || "",
    source: track.source || "online",
    source_label: track.source_label || track.source || "在线来源",
    savedAt: Date.now(),
  };
  const next = [
    entry,
    ...list.filter((x) => {
      const xAlbum = (x.album || x.title || "").trim().toLowerCase();
      const xCover = (x.cover || "").trim();
      if (x.id === key) return false;
      if (normCover && xCover && normCover === xCover) return false;
      if (normAlbum && xAlbum === normAlbum && (!normCover || !xCover || normCover === xCover)) return false;
      return true;
    }),
  ];
  setSavedMetaList(next);
  refreshTrackSettings();
  if (!silent) showToast(`已保存「${entry.album || entry.title}」专辑与封面`);
}

$("btn-drawer-save-meta-item")?.addEventListener("click", () => {
  if (state.currentTrack) saveTrackMetaToLibrary(state.currentTrack);
});
$("btn-np-save-meta-item")?.addEventListener("click", () => {
  if (state.currentTrack) saveTrackMetaToLibrary(state.currentTrack);
});

export function openOnlineMetaPicker(targetTrack, opts = {}) {
  const dlg = $("online-meta-picker-dialog");
  const inp = $("online-meta-search-input");
  const listEl = $("online-meta-results");
  if (!dlg || !inp || !listEl) return;

  const defaultQ = (opts.initialQuery || `${targetTrack?.title || ""} ${targetTrack?.artist || ""}`).trim();
  inp.value = defaultQ;
  dlg.showModal();

  const statusEl = $("online-meta-status");
  if (statusEl) statusEl.textContent = "请选择匹配的歌曲版本：";

  const applyCandidate = async (cand, mode = "cover", triggerBtn = null) => {
    const withCover = mode === "cover" || mode === "both";
    const withLyrics = mode === "lyrics" || mode === "both";
    const origLabel = triggerBtn ? triggerBtn.textContent : "";
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = "处理中...";
    }
    if (statusEl) statusEl.textContent = withLyrics ? `正在拉取「${cand.title}」的歌词...` : `正在应用「${cand.title}」的专辑与封面...`;

    let fetchedLrc = "";
    let fetchedTlyric = "";
    if (withLyrics) {
      try {
        const lres = await apiPost("/api/lyrics/search", {
          title: cand.title || "",
          artist: cand.artist || "",
          source: cand.source || "",
          raw_id: cand.raw_id || "",
        });
        fetchedLrc = lres?.best?.lrc || (lres?.candidates || [])[0]?.lrc || "";
        fetchedTlyric = lres?.best?.tlyric || (lres?.candidates || [])[0]?.tlyric || "";
      } catch {}
      if (!fetchedLrc) {
        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.textContent = origLabel;
        }
        if (statusEl) statusEl.textContent = `「${cand.title}」暂无可用歌词，请换一条结果尝试`;
        if (!withCover) return;
      }
    }

    if (withCover && (cand.album || cand.cover)) saveTrackMetaToLibrary(cand, true);
    if (withLyrics && fetchedLrc) {
      saveOnlineTrackLyricsToLibrary({ ...cand }, fetchedLrc);
    }

    const modeLabel = mode === "both" ? "专辑封面与歌词" : mode === "lyrics" ? "歌词" : "专辑与封面";

    if (opts.intoEditor) {
      if (withCover && cand.album && $("edit-album")) $("edit-album").value = cand.album;
      if (withCover && cand.cover && $("edit-cover-url")) {
        $("edit-cover-url").value = cand.cover;
        state.editingCoverPath = "";
        if ($("edit-cover-preview")) {
          $("edit-cover-preview").src = cand.cover;
          $("edit-cover-preview").classList.add("loaded");
          $("edit-cover-fallback")?.classList.add("hidden");
        }
      }
      if (withLyrics && fetchedLrc && $("edit-lrc")) $("edit-lrc").value = fetchedLrc;
      dlg.close();
      showToast(`已填入「${cand.title}」的${modeLabel}`);
      return;
    }

    const track = targetTrack || state.currentTrack;
    if (!track) {
      dlg.close();
      return;
    }

    try {
      let savedCoverFromApi = "";
      if (track.source === "local" && track.file_path) {
        const res = await apiPost("/api/local/metadata", {
          file_path: track.file_path,
          title: track.title || "",
          artist: track.artist || "",
          album: withCover ? (cand.album || track.album || "") : (track.album || ""),
          genre: track.genre || "",
          cover_source_path: "",
          cover_url: withCover ? (cand.cover || "") : "",
          lrc: withLyrics && fetchedLrc ? fetchedLrc : (state.rawLrc || ""),
        });
        if (!res.ok) throw new Error(res.error || "保存失败");
        savedCoverFromApi = res.cover || "";
      }

      if (withCover) {
        const finalCover = savedCoverFromApi || cand.cover || "";
        if (cand.album) track.album = cand.album;
        if (finalCover) track.cover = finalCover;
        if (state.currentTrack?.id === track.id && $("player-cover") && finalCover) {
          $("player-cover").src = finalCover;
          $("player-cover").classList.add("loaded");
          $("player-cover-fallback")?.classList.add("hidden");
        }
      }
      if (state.currentTrack?.id === track.id) {
        updatePlayerSubLinks(track);
        syncNowPlayingTrackUI(track);
        if (withLyrics && fetchedLrc) {
          saveTrackLyricOffset(track.id, 0);
          applyLyricsToPlayer(fetchedLrc, fetchedTlyric, cand.source_label || cand.source || "在线歌词");
        }
        saveLastPlaybackSession();
      }
      if (track.source === "local") loadLocalTracks();
      refreshTrackSettings();
      dlg.close();
      showToast(`已应用「${cand.title}」的${modeLabel}`);
    } catch (err) {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = origLabel;
      }
      if (statusEl) statusEl.textContent = `应用失败: ${err.message}`;
      showToast(`应用失败: ${err.message}`);
    }
  };

  const runSearch = async () => {
    const q = inp.value.trim();
    if (!q) return;
    listEl.replaceChildren(el("div", { className: "muted", style: "padding:14px;font-size:12px;", textContent: "正在多平台搜索匹配歌曲..." }));
    try {
      const res = await apiGet(`/api/search?q=${encodeURIComponent(q)}&sources=qq,netease,apple&limit=15`);
      const items = res?.tracks?.length ? res.tracks : res?.similar || [];
      if (!items.length) {
        listEl.replaceChildren(el("div", { className: "muted", style: "padding:14px;font-size:12px;", textContent: "未找到匹配歌曲，请修改关键词重试" }));
        return;
      }
      listEl.replaceChildren(
        ...items.map((cand) =>
          el("div", { className: "lrc-export-local-item" }, [
            cand.cover ? el("img", { className: "saved-meta-thumb", src: cand.cover, alt: cand.title || "" }) : null,
            el("div", { style: "min-width:0;flex:1;display:flex;flex-direction:column;gap:2px;" }, [
              el("div", { style: "font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: `${cand.title || "未知歌曲"} - ${cand.artist || "未知歌手"}` }),
              el("div", { className: "muted", style: "font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: `专辑：${cand.album || "-"} · ${cand.source_label || cand.source || ""}` }),
            ]),
            el("div", { className: "btn-row", style: "flex-shrink:0;" }, [
              el("button", {
                type: "button",
                className: "btn btn-ghost btn-sm",
                textContent: "用封面",
                onClick: (ev) => applyCandidate(cand, "cover", ev.currentTarget),
              }),
              el("button", {
                type: "button",
                className: "btn btn-ghost btn-sm",
                textContent: "用歌词",
                onClick: (ev) => applyCandidate(cand, "lyrics", ev.currentTarget),
              }),
              el("button", {
                type: "button",
                className: "btn btn-primary btn-sm",
                textContent: "封面+歌词",
                onClick: (ev) => applyCandidate(cand, "both", ev.currentTarget),
              }),
            ]),
          ])
        )
      );
    } catch (err) {
      listEl.replaceChildren(el("div", { className: "muted", style: "padding:14px;font-size:12px;", textContent: `搜索失败: ${err.message}` }));
    }
  };

  $("btn-online-meta-search").onclick = runSearch;
  inp.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      runSearch();
    }
  };
  if (defaultQ) runSearch();
}

for (const panel of ["drawer", "np"]) {
  $(`btn-${panel}-edit-local`).addEventListener("click", () => {
    if (state.currentTrack?.source === "local") openTrackInfoEditor(state.currentTrack);
  });
  $(`btn-${panel}-fetch-meta`).addEventListener("click", () => {
    if (state.currentTrack) openOnlineMetaPicker(state.currentTrack);
  });
}
