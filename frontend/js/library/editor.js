import { state, $ } from "../core/state.js";
import { el, showToast } from "../core/ui.js";
import { apiGet, apiPost } from "../core/api.js";
import { loadLocalTracks } from "./local.js";
import { shiftLrcTimestamps, applyLyricsToPlayer } from "../lyrics/sync.js";
import { openOnlineMetaPicker } from "./metadata.js";

export async function openTrackInfoEditor(track) {
  state.editingTrack = track;
  state.editingCoverPath = "";
  $("edit-title").value = track.title || "";
  $("edit-artist").value = track.artist || "";
  $("edit-album").value = track.album || "";
  $("edit-genre").value = track.genre || "";
  $("edit-cover-url").value = "";
  $("edit-lrc").value = "";
  const candRow = $("edit-lrc-candidates");
  if (candRow) {
    candRow.replaceChildren();
    candRow.classList.add("hidden");
  }
  $("edit-saved-lyrics-picker")?.classList.add("hidden");

  const prev = $("edit-cover-preview");
  const fb = $("edit-cover-fallback");
  if (track.cover) {
    prev.src = track.cover;
    prev.classList.add("loaded");
    fb.classList.add("hidden");
  } else {
    prev.classList.remove("loaded");
    fb.classList.remove("hidden");
  }

  $("edit-decoder-info").textContent = "正在探测音频解码信息...";
  $("track-info-dialog").showModal();

  // Probe audio decoder + fetch existing lyrics
  if (track.file_path) {
    apiGet(`/api/decoder/probe?path=${encodeURIComponent(track.file_path)}`).then((d) => {
      $("edit-decoder-info").textContent =
        `编码：${d.codec || d.format} · 采样率：${(d.sample_rate / 1000).toFixed(1)} kHz · ` +
        `位深：${d.bit_depth}-bit · 码率：${d.bitrate_kbps} kbps · 大小：${d.size_mb} MB`;
    }).catch(() => {});

    apiPost("/api/lyrics/search", {
      title: track.title,
      artist: track.artist,
      source: "local",
      file_path: track.file_path,
    }).then((res) => {
      const localCand = (res.candidates || []).find((c) => c.source === "local");
      if (localCand) $("edit-lrc").value = localCand.lrc;
    }).catch(() => {});
  }
}

window.onNativeImagePicked = (imgPath) => {
  if (window._pickingThemeBg) {
    window._pickingThemeBg = false;
    window.setAppCustomBgImage && window.setAppCustomBgImage(`/api/local/image?path=${encodeURIComponent(imgPath)}`, imgPath);
    return;
  }
  if (window._pickingDrawerCover) {
    window._pickingDrawerCover = false;
    state.drawerEditingCoverPath = imgPath;
    if ($("drawer-edit-cover-url")) $("drawer-edit-cover-url").value = "";
    if ($("drawer-edit-cover-preview")) {
      $("drawer-edit-cover-preview").src = `/api/local/image?path=${encodeURIComponent(imgPath)}`;
    }
    showToast("已选择新封面，点击保存修改即可生效");
    return;
  }
  if ($("batch-cover-dialog").open) {
    state.batchCoverPath = imgPath;
    $("batch-cover-url").value = `本地已选: ${imgPath}`;
    showToast("已选择批量封面图片，点击应用生效");
    return;
  }
  state.editingCoverPath = imgPath;
  $("edit-cover-url").value = `本地已选: ${imgPath}`;
  showToast("已选择新封面图片，点击保存生效");
};

window.onNativeLrcPicked = async (lrcPath) => {
  try {
    const res = await apiGet(`/api/local/read_lrc?path=${encodeURIComponent(lrcPath)}`);
    $("edit-lrc").value = res.lrc || "";
    showToast("已导入 .lrc 歌词文件");
  } catch (err) {
    showToast(`导入歌词失败: ${err.message}`);
  }
};

$("btn-pick-cover-file").addEventListener("click", () => {
  if (window.webkit?.messageHandlers?.omniNative) {
    window.webkit.messageHandlers.omniNative.postMessage({ action: "pickImage" });
  } else {
    showToast("请在下方输入图片 URL，或在桌面 App 中选择本地图片");
  }
});

export function getSavedLyricsList() {
  try {
    const arr = JSON.parse(localStorage.getItem("omni_saved_lyrics") || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function setSavedLyricsList(list) {
  try {
    localStorage.setItem("omni_saved_lyrics", JSON.stringify(list));
  } catch {}
}

function renderSavedLyricsPicker() {
  const picker = $("edit-saved-lyrics-picker");
  const listEl = $("edit-saved-lyrics-list");
  const filterEl = $("edit-saved-lyrics-filter");
  if (!picker || !listEl) return;

  const draw = (q = "") => {
    const saved = getSavedLyricsList();
    const kw = q.trim().toLowerCase();
    const filtered = kw
      ? saved.filter((item) => `${item.title || ""} ${item.artist || ""} ${item.source_label || ""}`.toLowerCase().includes(kw))
      : saved;

    if (!filtered.length) {
      listEl.replaceChildren(
        el("div", {
          className: "muted",
          style: "padding:12px;font-size:12px;",
          textContent: saved.length ? "没有匹配的已保存歌词" : "暂无已保存歌词，可在在线歌曲右键或歌词栏点击「保存歌词」",
        })
      );
      return;
    }

    const nodes = filtered.map((item) =>
      el("div", { className: "lrc-export-local-item" }, [
        el("div", { style: "min-width:0;flex:1;display:flex;flex-direction:column;gap:2px;" }, [
          el("div", { style: "font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: `${item.title || "未知歌曲"}${item.artist ? ` - ${item.artist}` : ""}` }),
          el("div", { className: "muted", style: "font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;", textContent: `${item.source_label || item.source || "在线歌词"}` }),
        ]),
        el("div", { className: "btn-row", style: "flex-shrink:0;" }, [
          el("button", {
            type: "button",
            className: "btn btn-primary btn-sm",
            textContent: "导入",
            onClick: () => {
              $("edit-lrc").value = item.lrc || "";
              picker.classList.add("hidden");
              showToast(`已导入「${item.title}」的歌词，可微调后保存`);
            },
          }),
          el("button", {
            type: "button",
            className: "btn btn-ghost btn-sm",
            textContent: "删除",
            onClick: () => {
              const next = getSavedLyricsList().filter((x) => x.id !== item.id);
              setSavedLyricsList(next);
              draw(filterEl?.value || "");
            },
          }),
        ]),
      ])
    );
    listEl.replaceChildren(...nodes);
  };

  draw(filterEl?.value || "");
  if (filterEl) filterEl.oninput = (e) => draw(e.target.value);
}

$("btn-import-lrc").addEventListener("click", () => {
  const picker = $("edit-saved-lyrics-picker");
  if (!picker) return;
  const willShow = picker.classList.contains("hidden");
  picker.classList.toggle("hidden", !willShow);
  if (willShow) renderSavedLyricsPicker();
});

$("btn-auto-search-meta")?.addEventListener("click", () => {
  const title = $("edit-title").value.trim() || state.editingTrack?.title || "";
  const artist = $("edit-artist").value.trim() || state.editingTrack?.artist || "";
  openOnlineMetaPicker(state.editingTrack, {
    initialQuery: `${title} ${artist}`.trim(),
    intoEditor: true,
  });
});

$("btn-auto-search-lrc").addEventListener("click", async () => {
  const title = $("edit-title").value.trim();
  const artist = $("edit-artist").value.trim();
  if (!title) return showToast("请先填写歌曲名");
  showToast("正在全网匹配歌词...");
  const candRow = $("edit-lrc-candidates");
  try {
    const res = await apiPost("/api/lyrics/search", { title, artist });
    const cands = (res.candidates || []).filter((c) => c.lrc);
    if (candRow) {
      candRow.replaceChildren();
      if (cands.length) {
        cands.forEach((c, idx) => {
          candRow.appendChild(
            el("button", {
              type: "button",
              className: `chip ${idx === 0 ? "active" : ""}`,
              textContent: c.source_label || c.source || "歌词源",
              onClick: (ev) => {
                candRow.querySelectorAll(".chip").forEach((b) => b.classList.remove("active"));
                ev.currentTarget?.classList?.add("active");
                $("edit-lrc").value = c.lrc;
                showToast(`已切换至 ${c.source_label || c.source} 歌词`);
              },
            })
          );
        });
        candRow.classList.remove("hidden");
      } else {
        candRow.classList.add("hidden");
      }
    }
    if (res.best && res.best.lrc) {
      $("edit-lrc").value = res.best.lrc;
      showToast(`已匹配歌词（${res.best.source_label}），可点击上方来源切换`);
    } else if (cands.length) {
      $("edit-lrc").value = cands[0].lrc;
      showToast(`已匹配歌词（${cands[0].source_label || cands[0].source}）`);
    } else {
      showToast("未匹配到歌词");
    }
  } catch (err) {
    showToast(`匹配失败: ${err.message}`);
  }
});

document.querySelectorAll("[data-edit-lrc-shift]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const delta = Number(btn.dataset.editLrcShift || 0);
    const val = $("edit-lrc").value;
    if (!val.trim()) return showToast("暂无歌词可调整");
    $("edit-lrc").value = shiftLrcTimestamps(val, delta);
    showToast(`歌词时间轴已${delta < 0 ? "提前" : "延后"} ${Math.abs(delta).toFixed(1)}s`);
  });
});

$("btn-save-track-info").addEventListener("click", async () => {
  const track = state.editingTrack;
  if (!track || !track.file_path) return;
  const coverInput = $("edit-cover-url").value.trim();
  const res = await apiPost("/api/local/metadata", {
    file_path: track.file_path,
    title: $("edit-title").value.trim(),
    artist: $("edit-artist").value.trim(),
    album: $("edit-album").value.trim(),
    genre: $("edit-genre").value.trim(),
    cover_source_path: state.editingCoverPath || "",
    cover_url: coverInput.startsWith("http") ? coverInput : "",
    lrc: $("edit-lrc").value,
  });
  if (res.ok) {
    $("track-info-dialog").close();
    showToast("本地曲目信息与歌词已保存");
    loadLocalTracks();
    if (state.currentTrack && state.currentTrack.id === track.id) {
      applyLyricsToPlayer($("edit-lrc").value, "", "本地自定义");
    }
  }
});
