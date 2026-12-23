import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { state, $ } from "../core/state.js";
import { el, showToast } from "../core/ui.js";
import { apiPost } from "../core/api.js";
import { loadLocalTracks } from "./local.js";
import { getSavedLyricsList, setSavedLyricsList } from "./editor.js";
import { updatePlayerSubLinks, saveLastPlaybackSession } from "../player/playback.js";
import { shiftLrcTimestamps, saveTrackLyricOffset, applyLyricsToPlayer } from "../lyrics/sync.js";
import { syncNowPlayingTrackUI } from "../now-playing/controls.js";
import { getSavedMetaList, setSavedMetaList } from "./metadata.js";

export function refreshTrackSettings() {
  if ($("drawer-track-settings")?.classList.contains("active")) renderDrawerTrackSettings();
  if (!$("np-track-settings-pane")?.classList.contains("hidden")) renderNpTrackSettings();
}

document.querySelectorAll("[data-np-right-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("[data-np-right-tab]").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    const mode = tab.dataset.npRightTab || "queue";
    $("np-queue-list")?.classList.toggle("hidden", mode !== "queue");
    $("np-queue-count")?.classList.toggle("hidden", mode !== "queue");
    $("np-track-settings-pane")?.classList.toggle("hidden", mode !== "settings");
    $("np-visual-settings-pane")?.classList.toggle("hidden", mode !== "visual");
    if (mode === "settings") renderNpTrackSettings();
  });
});

const libraryMode = { drawer: "lyrics", np: "lyrics" };
for (const {panel, attribute, render} of [
  { panel: "drawer", attribute: "data-ts-lib-tab", render: renderDrawerTrackSettings },
  { panel: "np", attribute: "data-np-lib-tab", render: renderNpTrackSettings },
]) {
  const tabs = document.querySelectorAll(`[${attribute}]`);
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      tabs.forEach(item => item.classList.toggle("active", item === tab));
      libraryMode[panel] = tab.getAttribute(attribute) || "lyrics";
      render();
    });
  }
}

export function renderDrawerTrackSettings() {
  const track = state.currentTrack;
  const isLocal = Boolean(track && track.source === "local" && track.file_path);
  $("drawer-ts-local-editor")?.classList.toggle("hidden", !isLocal);
  $("btn-drawer-save-meta-item")?.classList.toggle("hidden", !(track && !isLocal && (track.album || track.cover)));
  if (isLocal) {
    state.drawerEditingCoverPath = "";
    if ($("drawer-edit-title")) $("drawer-edit-title").value = track.title || "";
    if ($("drawer-edit-artist")) $("drawer-edit-artist").value = track.artist || "";
    if ($("drawer-edit-album")) $("drawer-edit-album").value = track.album || "";
    if ($("drawer-edit-cover-url")) $("drawer-edit-cover-url").value = "";
    if ($("drawer-edit-cover-preview")) $("drawer-edit-cover-preview").src = track.cover || "";
    if ($("drawer-edit-lrc")) $("drawer-edit-lrc").value = state.rawLrc || "";
  }
  renderTrackSettingsInto({
    titleEl: $("drawer-ts-track-name"),
    subEl: $("drawer-ts-track-sub"),
    editBtn: $("btn-drawer-edit-local"),
    fetchMetaBtn: $("btn-drawer-fetch-meta"),
    listEl: $("drawer-saved-lyrics-list"),
    filterEl: $("drawer-saved-lyrics-filter"),
    mode: libraryMode.drawer,
  });
}

$("btn-drawer-pick-cover")?.addEventListener("click", () => {
  if (window.webkit?.messageHandlers?.omniNative) {
    window._pickingDrawerCover = true;
    window.webkit.messageHandlers.omniNative.postMessage({ action: "pickImage" });
  } else {
    showToast(uiText("请在下方输入封面图片 URL"));
  }
});

$("btn-drawer-match-lrc")?.addEventListener("click", async () => {
  const title = $("drawer-edit-title")?.value.trim() || state.currentTrack?.title || "";
  const artist = $("drawer-edit-artist")?.value.trim() || state.currentTrack?.artist || "";
  if (!title) return showToast(uiText("请先填写歌曲名"));
  showToast(uiText("正在在线匹配歌词..."));
  try {
    const res = await apiPost("/api/lyrics/search", { title, artist });
    if (res?.best?.lrc) {
      if ($("drawer-edit-lrc")) $("drawer-edit-lrc").value = res.best.lrc;
      showToast(uiText("已匹配歌词（{0}），点击保存修改生效", uiText(res.best.source_label) || res.best.source));
    } else {
      showToast(uiText("未匹配到歌词"));
    }
  } catch (err) {
    showToast(uiText("匹配失败: {0}", uiText("请检查连接或文件访问权限后重试。")));
  }
});

document.querySelectorAll("[data-drawer-lrc-shift]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const delta = Number(btn.dataset.drawerLrcShift || 0);
    const ta = $("drawer-edit-lrc");
    if (!ta || !ta.value.trim()) return showToast(uiText("暂无歌词可调整"));
    ta.value = shiftLrcTimestamps(ta.value, delta);
    showToast(uiText("已调整时间轴 {0}{1}s", delta > 0 ? "+" : "", delta.toFixed(1)));
  });
});

$("btn-drawer-save-local")?.addEventListener("click", async () => {
  const track = state.currentTrack;
  if (!track || track.source !== "local" || !track.file_path) return;
  const title = $("drawer-edit-title")?.value.trim() || track.title || "";
  const artist = $("drawer-edit-artist")?.value.trim() || track.artist || "";
  const album = $("drawer-edit-album")?.value.trim() || track.album || "";
  const coverInput = $("drawer-edit-cover-url")?.value.trim() || "";
  const lrc = $("drawer-edit-lrc")?.value ?? "";
  try {
    const res = await apiPost("/api/local/metadata", {
      file_path: track.file_path,
      title,
      artist,
      album,
      genre: track.genre || "",
      cover_source_path: state.drawerEditingCoverPath || "",
      cover_url: coverInput.startsWith("http") ? coverInput : "",
      lrc,
    });
    if (res.ok) {
      track.title = title;
      track.artist = artist;
      track.album = album;
      if (state.drawerEditingCoverPath) {
        track.cover = `/api/local/image?path=${encodeURIComponent(state.drawerEditingCoverPath)}`;
      } else if (coverInput.startsWith("http")) {
        track.cover = coverInput;
      }
      $("player-title").textContent = title;
      updatePlayerSubLinks(track);
      if (track.cover && $("player-cover")) {
        $("player-cover").src = track.cover;
        $("player-cover").classList.add("loaded");
        $("player-cover-fallback")?.classList.add("hidden");
      }
      syncNowPlayingTrackUI(track);
      saveLastPlaybackSession();
      saveTrackLyricOffset(track.id, 0);
      applyLyricsToPlayer(lrc, "", lrc.trim() ? uiText("本地自定义") : "");
      loadLocalTracks();
      showToast(uiText("本地曲目信息与歌词已保存"));
    }
  } catch (err) {
    showToast(uiText("保存失败: {0}", uiText("请检查连接或文件访问权限后重试。")));
  }
});

function renderNpTrackSettings() {
  const track = state.currentTrack;
  $("btn-np-save-meta-item")?.classList.toggle("hidden", !(track && track.source !== "local" && (track.album || track.cover)));
  renderTrackSettingsInto({
    titleEl: $("np-ts-track-name"),
    subEl: $("np-ts-track-sub"),
    editBtn: $("btn-np-edit-local"),
    fetchMetaBtn: $("btn-np-fetch-meta"),
    listEl: $("np-saved-lyrics-list"),
    filterEl: $("np-saved-lyrics-filter"),
    mode: libraryMode.np,
  });
}

function renderTrackSettingsInto({ titleEl, subEl, editBtn, fetchMetaBtn, listEl, filterEl, mode = "lyrics" }) {
  const track = state.currentTrack;
  if (titleEl) bindLabel(titleEl, "textContent", () => track ? `${track.title || uiText("未知歌曲")}` : uiText("未播放歌曲"));
  if (subEl) {
    bindLabel(subEl, "textContent", () => track
      ? `${artistLabel(track) || uiText("未知歌手")} · ${uiText(track.source_label) || track.source || ""}`
      : uiText("选择一首歌曲后可在此管理其歌词与信息"));
  }
  editBtn?.classList.toggle("hidden", !(track && track.source === "local"));
  fetchMetaBtn?.classList.toggle("hidden", !(track && track.source === "local"));
  if (!listEl) return;

  const draw = (q = "") => {
    const kw = q.trim().toLowerCase();
    if (mode === "meta") {
      const savedMeta = getSavedMetaList();
      const filteredMeta = kw
        ? savedMeta.filter((m) => `${m.title || ""} ${m.artist || ""} ${m.album || ""} ${uiText(m.source_label) || ""}`.toLowerCase().includes(kw))
        : savedMeta;
      if (!filteredMeta.length) {
        listEl.replaceChildren(
          el("div", {
            className: "muted",
            style: "padding:14px;font-size:12px;line-height:1.5;",
            textContent: () => savedMeta.length ? uiText("没有匹配的已保存专辑/封面") : uiText("暂无已保存专辑或封面。可在在线歌曲右键或点击「保存专辑与封面」添加到这里。"),
          })
        );
        return;
      }
      const nodes = filteredMeta.map((item) => {
        const isApplied = Boolean(
          state.currentTrack &&
          ((item.album && state.currentTrack.album === item.album) || (item.cover && state.currentTrack.cover === item.cover))
        );
        return el("div", { className: `lrc-export-local-item ${isApplied ? "active" : ""}` }, [
          item.cover ? el("img", { className: "saved-meta-thumb", src: item.cover, alt: item.album || item.title }) : null,
          el("div", { style: "min-width:0;flex:1;display:flex;flex-direction:column;gap:2px;" }, [
            el("div", { style: "display:flex;align-items:center;gap:6px;min-width:0;" }, [
              el("span", { style: "font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: () => `${item.album || item.title || uiText("未知专辑")}` }),
              isApplied ? el("span", { className: "badge badge-qq", textContent: () => uiText("已应用 ✓") }) : null,
            ]),
            el("div", { className: "muted", style: "font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: () => `${item.title || ""} · ${item.artist || ""} · ${uiText(item.source_label) || ""}` }),
          ]),
          el("div", { className: "btn-row", style: "flex-shrink:0;" }, [
            el("button", {
              type: "button",
              className: isApplied ? "btn btn-ghost btn-sm" : "btn btn-primary btn-sm",
              textContent: () => isApplied ? uiText("重新应用") : uiText("应用"),
              onClick: async () => {
                if (!state.currentTrack) return showToast(uiText("请先播放一首歌曲"));
                if (item.album) state.currentTrack.album = item.album;
                if (item.cover) state.currentTrack.cover = item.cover;
                if (item.cover && $("player-cover")) {
                  $("player-cover").src = item.cover;
                  $("player-cover").classList.add("loaded");
                  $("player-cover-fallback")?.classList.add("hidden");
                }
                updatePlayerSubLinks(state.currentTrack);
                syncNowPlayingTrackUI(state.currentTrack);
                saveLastPlaybackSession();
                if (state.currentTrack.source === "local" && state.currentTrack.file_path) {
                  try {
                    const metaRes = await apiPost("/api/local/metadata", {
                      file_path: state.currentTrack.file_path,
                      title: state.currentTrack.title || "",
                      artist: state.currentTrack.artist || "",
                      album: item.album || state.currentTrack.album || "",
                      genre: state.currentTrack.genre || "",
                      cover_source_path: "",
                      cover_url: item.cover || "",
                      lrc: state.rawLrc || "",
                    });
                    if (metaRes?.cover) {
                      state.currentTrack.cover = metaRes.cover;
                      if ($("player-cover")) $("player-cover").src = metaRes.cover;
                      syncNowPlayingTrackUI(state.currentTrack);
                      saveLastPlaybackSession();
                    }
                    loadLocalTracks();
                    showToast(uiText("已将「{0}」专辑与封面保存到本地", item.album || item.title));
                  } catch {
                    showToast(uiText("已应用「{0}」专辑与封面", item.album || item.title));
                  }
                } else {
                  showToast(uiText("已应用「{0}」专辑与封面", item.album || item.title));
                }
                draw(filterEl?.value || "");
              },
            }),
            el("button", {
              type: "button",
              className: "btn btn-ghost btn-sm",
              textContent: () => uiText("删除"),
              onClick: () => {
                setSavedMetaList(getSavedMetaList().filter((x) => x.id !== item.id));
                draw(filterEl?.value || "");
              },
            }),
          ]),
        ]);
      });
      listEl.replaceChildren(...nodes);
      return;
    }

    const saved = getSavedLyricsList();
    const filtered = kw
      ? saved.filter((item) => `${item.title || ""} ${item.artist || ""} ${uiText(item.source_label) || ""}`.toLowerCase().includes(kw))
      : saved;

    if (!filtered.length) {
      listEl.replaceChildren(
        el("div", {
          className: "muted",
          style: "padding:14px;font-size:12px;line-height:1.5;",
          textContent: () => saved.length ? uiText("没有匹配的已保存歌词") : uiText("暂无已保存歌词。可在任意在线歌曲右键或实时歌词栏点击「保存歌词」添加到这里。"),
        })
      );
      return;
    }

    let appliedMap = {};
    try { appliedMap = JSON.parse(localStorage.getItem("omni_applied_lyrics_map") || "{}"); } catch {}
    const curLrcTrim = (state.rawLrc || "").trim();

    const nodes = filtered.map((item) => {
      const isApplied = Boolean(
        state.currentTrack &&
        ((appliedMap[state.currentTrack.id] && appliedMap[state.currentTrack.id] === item.id && curLrcTrim) ||
          (curLrcTrim && item.lrc && curLrcTrim === item.lrc.trim()))
      );
      return el("div", { className: `lrc-export-local-item ${isApplied ? "active" : ""}` }, [
        el("div", { style: "min-width:0;flex:1;display:flex;flex-direction:column;gap:2px;" }, [
          el("div", { style: "display:flex;align-items:center;gap:6px;min-width:0;" }, [
            el("span", { style: "font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: () => `${item.title || uiText("未知歌曲")}${item.artist ? ` - ${item.artist}` : ""}` }),
            isApplied ? el("span", { className: "badge badge-qq", textContent: () => uiText("已应用 ✓") }) : null,
          ]),
          el("div", { className: "muted", style: "font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: () => `${uiText(item.source_label) || item.source || uiText("在线歌词")}` }),
        ]),
        el("div", { className: "btn-row", style: "flex-shrink:0;" }, [
          el("button", {
            type: "button",
            className: isApplied ? "btn btn-ghost btn-sm" : "btn btn-primary btn-sm",
            textContent: () => isApplied ? uiText("重新应用") : uiText("应用"),
            onClick: async () => {
              if (!state.currentTrack) return showToast(uiText("请先播放一首歌曲"));
              try {
                const map = JSON.parse(localStorage.getItem("omni_applied_lyrics_map") || "{}");
                map[state.currentTrack.id] = item.id;
                localStorage.setItem("omni_applied_lyrics_map", JSON.stringify(map));
              } catch {}
              saveTrackLyricOffset(state.currentTrack.id, 0);
              applyLyricsToPlayer(item.lrc || "", item.tlyric || "", uiText(item.source_label) || uiText("已保存歌词"));
              if (state.currentTrack.source === "local" && state.currentTrack.file_path) {
                try {
                  await apiPost("/api/local/metadata", {
                    file_path: state.currentTrack.file_path,
                    title: state.currentTrack.title || "",
                    artist: state.currentTrack.artist || "",
                    album: state.currentTrack.album || "",
                    genre: state.currentTrack.genre || "",
                    cover_source_path: "",
                    cover_url: "",
                    lrc: item.lrc || "",
                  });
                  showToast(uiText("已将「{0}」歌词应用并保存到本地 .lrc", item.title));
                } catch {
                  showToast(uiText("已应用「{0}」歌词", item.title));
                }
              } else {
                showToast(uiText("已应用「{0}」歌词", item.title));
              }
              draw(filterEl?.value || "");
            },
          }),
          el("button", {
            type: "button",
            className: "btn btn-ghost btn-sm",
            textContent: () => uiText("删除"),
            onClick: () => {
              const next = getSavedLyricsList().filter((x) => x.id !== item.id);
              setSavedLyricsList(next);
              draw(filterEl?.value || "");
            },
          }),
        ]),
      ]);
    });
    listEl.replaceChildren(...nodes);
  };

  draw(filterEl?.value || "");
  if (filterEl) filterEl.oninput = (e) => draw(e.target.value);
}

export async function saveOnlineTrackLyricsToLibrary(sourceTrack, preloadedLrc = "") {
  let lrcText = preloadedLrc || "";
  if (!lrcText && state.currentTrack?.id === sourceTrack.id && state.rawLrc) {
    lrcText = state.rawLrc;
  }
  if (!lrcText) {
    showToast(uiText("正在获取歌词内容..."));
    try {
      const res = await apiPost("/api/lyrics/search", {
        title: sourceTrack.title || "",
        artist: sourceTrack.artist || "",
        source: sourceTrack.source || "",
        raw_id: sourceTrack.raw_id || "",
      });
      lrcText = res?.best?.lrc || (res?.candidates || [])[0]?.lrc || "";
    } catch {}
  }
  if (!lrcText || !lrcText.trim()) {
    showToast(uiText("该歌曲暂无可保存的歌词"));
    return;
  }

  const list = getSavedLyricsList();
  const key = `${sourceTrack.source || "online"}_${sourceTrack.raw_id || sourceTrack.id || sourceTrack.title}`;
  const entry = {
    id: key,
    title: sourceTrack.title || uiText("未知歌曲"),
    artist: sourceTrack.artist || "",
    source: sourceTrack.source || "online",
    source_label: sourceTrack.source_label || sourceTrack.source || uiText("在线歌词"),
    lrc: lrcText,
    savedAt: Date.now(),
  };
  const next = [entry, ...list.filter((x) => x.id !== key)];
  setSavedLyricsList(next);
  refreshTrackSettings();
  showToast(uiText("已保存「{0}」的歌词到已保存列表", entry.title));
}
