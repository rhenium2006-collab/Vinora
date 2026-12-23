import { bindLabel, uiText } from "../core/i18n.js";
import { state, audio, $ } from "../core/state.js";
import { SVG_CLOSE, SVG_FOLDER, svgNode } from "../core/icons.js";
import { el, showToast } from "../core/ui.js";
import { apiGet, apiPost } from "../core/api.js";
import { switchView } from "../navigation.js";
import { updateTableHeadSortUI } from "./playlists.js";
import { renderTrackList } from "./tracks.js";
import { playFromList, updatePlayerSubLinks, saveLastPlaybackSession } from "../player/playback.js";
import { setPlayBtnState, syncPlayModeUI } from "../player/controls.js";
import { syncNowPlayingTrackUI } from "../now-playing/controls.js";

// Local Music & Track Info Editor
// Local Videos (for MP4/MOV items inside local folders)
let _currentVideoFile = "";

export function playLocalVideo(v) {
  if (!v || !v.play_url) return;
  if (!audio.paused) {
    audio.pause();
    setPlayBtnState(false);
  }
  _currentVideoFile = v.file_path || "";
  bindLabel($("vid-player-title"), "textContent", () => v.title || uiText("视频播放"));
  const vid = $("video-el");
  vid.src = v.play_url;
  $("video-player-overlay").classList.remove("hidden");
  vid.play().catch(() => {});
}

export function closeVideoPlayer() {
  const vid = $("video-el");
  vid.pause();
  vid.removeAttribute("src");
  vid.load();
  $("video-player-overlay").classList.add("hidden");
}

$("btn-vid-close")?.addEventListener("click", closeVideoPlayer);
$("btn-vid-reveal")?.addEventListener("click", () => {
  if (_currentVideoFile) revealLocalFile(_currentVideoFile);
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("video-player-overlay").classList.contains("hidden")) {
    closeVideoPlayer();
  }
});

export async function revealLocalFile(filePath) {
  if (!filePath) return;
  try {
    await apiPost("/api/local/reveal", { file_path: filePath });
  } catch (err) {
    showToast(uiText("打开目录失败: {0}", uiText("请检查连接或文件访问权限后重试。")));
  }
}

$("btn-reveal-track-file")?.addEventListener("click", () => {
  if (state.editingTrack?.file_path) revealLocalFile(state.editingTrack.file_path);
});

let scanGeneration = 0;
export async function loadLocalTracks() {
  const generation = ++scanGeneration;
  const foldersBar = $("local-folders-bar");
  if (!state.localTracks.length) bindLabel($("library-stats"), "textContent", () => uiText("正在读取音乐库…"));
  try {
    const data = await apiGet("/api/local/scan");
    if (generation !== scanGeneration) return;
    if (data.drive_missing) showToast(uiText("请连接外接磁盘后重新扫描。"));
    state.localTracks = data.tracks || [];
    state.localRoots = data.folders || [];
    if (state.currentTrack?.source === "local") {
      const fresh = state.localTracks.find(
        (t) => t.id === state.currentTrack.id || (state.currentTrack.file_path && t.file_path === state.currentTrack.file_path)
      );
      if (fresh) {
        Object.assign(state.currentTrack, {
          title: fresh.title,
          artist: fresh.artist,
          album: fresh.album,
          genre: fresh.genre,
          cover: fresh.cover,
        });
        $("player-title").textContent = fresh.title;
        updatePlayerSubLinks(state.currentTrack);
        if (fresh.cover && $("player-cover")) {
          $("player-cover").src = fresh.cover;
          $("player-cover").classList.add("loaded");
          $("player-cover-fallback")?.classList.add("hidden");
        }
        syncNowPlayingTrackUI(state.currentTrack);
        saveLastPlaybackSession();
      }
    }
    foldersBar.replaceChildren(
      ...state.localRoots.map((f) =>
        el("span", {
          className: "chip",
          style: "cursor:pointer;",
          onClick: () => {
            state.localViewMode = "folders";
            state.expandedFolders.add(f);
            syncLocalViewTabs();
            renderLocalView();
          },
        }, [svgNode(SVG_FOLDER), document.createTextNode(f)])
      )
    );
    // Auto-expand root folders if there are few so songs are immediately visible
    if (state.expandedFolders.size === 0 && state.localRoots.length > 0) {
      state.expandedFolders.add(state.localRoots[0]);
    }
    renderLocalView();
  } catch (err) {
    if (generation === scanGeneration) bindLabel($("library-stats"), "textContent", () => uiText("读取失败，请重新扫描"));
  }
}

function syncLocalViewTabs() {
  document.querySelectorAll("#local-view-tabs .tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.localView === state.localViewMode);
  });
}

document.querySelectorAll("#local-view-tabs .tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    state.localViewMode = tab.dataset.localView;
    try { localStorage.setItem("omni_local_view", state.localViewMode); } catch {}
    syncLocalViewTabs();
    renderLocalView();
  });
});

function updateLibraryStats(tracks) {
  const count = tracks.length;
  const minutes = Math.round(tracks.reduce((total, t) => total + (Number(t.duration) || 0), 0) / 60);
  const duration = () => minutes >= 60 ? uiText("{0} 小时 {1} 分钟", Math.floor(minutes / 60), minutes % 60) : uiText("{0} 分钟", minutes);
  const filtered = count !== state.localTracks.length;
  bindLabel($("library-stats"), "textContent", () => (filtered ? uiText("已筛选 {0} / {1} 首", count, state.localTracks.length) : uiText("{0} 首歌曲", count)) +
    (minutes ? `  ·  ${duration()}` : ""));
  $("btn-play-all-local").disabled = $("btn-shuffle-local").disabled = !count;
  state.localPlaybackList = tracks;
}

export function renderLocalView() {
  syncLocalViewTabs();
  const isFolders = state.localViewMode === "folders";
  const empty = !state.localTracks.length;
  $("library-empty").classList.toggle("hidden", !empty);
  $("view-local").classList.toggle("is-empty", empty);
  $("local-folders-bar").classList.toggle("hidden", !isFolders || empty);
  $("local-folder-browser").classList.toggle("hidden", !isFolders || empty);
  $("local-tracks").classList.toggle("hidden", isFolders || empty);
  $("btn-multi-local").disabled = empty;
  updateLibraryStats(state.localTracks);
  $("local-filter-bar").classList.toggle("hidden", isFolders || empty);
  $("local-table-head").classList.toggle("hidden", isFolders || empty);

  if (empty) { if (state.view === "local") state.visibleTracks = []; return; }
  if (!isFolders) {
    applyLocalFilterAndSort();
    return;
  }

  $("local-tracks").replaceChildren();
  const browser = $("local-folder-browser");
  if (!state.localRoots.length) {
    browser.replaceChildren(el("p", { className: "muted", textContent: () => uiText("暂未添加本地音乐文件夹，请点击右上角「添加文件夹」") }));
    return;
  }

  const allFolderPaths = new Set(state.localRoots);
  for (const t of state.localTracks) {
    const fp = t.file_path || "";
    for (const root of state.localRoots) {
      if (fp.startsWith(root + "/")) {
        let cur = root;
        const relParts = fp.slice(root.length + 1).split("/");
        for (let i = 0; i < relParts.length - 1; i++) {
          cur += "/" + relParts[i];
          allFolderPaths.add(cur);
        }
      }
    }
  }

  const toolbar = el("div", { className: "folder-breadcrumb", style: "justify-content:space-between;" }, [
    el("span", { className: "muted", textContent: () => uiText("文件夹目录") }),
    el("div", { className: "btn-row" }, [
      el("button", {
        type: "button",
        className: "btn btn-ghost btn-sm",
        textContent: () => uiText("全部展开"),
        onClick: () => {
          allFolderPaths.forEach((p) => state.expandedFolders.add(p));
          renderLocalView();
        },
      }),
      el("button", {
        type: "button",
        className: "btn btn-ghost btn-sm",
        textContent: () => uiText("全部收起"),
        onClick: () => {
          state.expandedFolders.clear();
          renderLocalView();
        },
      }),
    ]),
  ]);

  function buildFolderTree(folderPath, isRoot = false) {
    const prefix = folderPath.endsWith("/") ? folderPath : folderPath + "/";
    const subfolders = new Map();
    const directTracks = [];

    for (const t of state.localTracks) {
      const fp = t.file_path || "";
      if (!fp.startsWith(prefix)) continue;
      const rest = fp.slice(prefix.length);
      if (!rest.includes("/")) {
        directTracks.push(t);
      } else {
        const childName = rest.split("/")[0];
        subfolders.set(childName, (subfolders.get(childName) || 0) + 1);
      }
    }

    const totalCount = directTracks.length + Array.from(subfolders.values()).reduce((a, b) => a + b, 0);
    const isOpen = state.expandedFolders.has(folderPath);
    const folderName = isRoot ? folderPath : (folderPath.split("/").filter(Boolean).pop() || folderPath);

    const row = el("div", {
      className: "folder-row",
      onClick: () => {
        if (state.expandedFolders.has(folderPath)) state.expandedFolders.delete(folderPath);
        else state.expandedFolders.add(folderPath);
        renderLocalView();
      },
    }, [
      el("div", { className: "folder-row-left" }, [
        el("span", { className: `folder-chevron ${isOpen ? "open" : ""}`, textContent: "▸" }),
        el("div", { className: "folder-row-icon" }, [svgNode(SVG_FOLDER)]),
        el("div", { className: "folder-row-name", textContent: folderName }),
        el("div", { className: "folder-row-sub", textContent: () => uiText("{0} 首{1}", totalCount, subfolders.size ? uiText(" · {0} 个目录", subfolders.size) : "") }),
      ]),
      el("div", { className: "btn-row" }, [
        totalCount > 0
          ? el("button", {
              type: "button",
              className: "btn btn-ghost btn-sm",
              style: "padding:3px 9px;font-size:11px;",
              textContent: () => uiText("播放"),
              onClick: (e) => {
                e.stopPropagation();
                const allInFolder = state.localTracks.filter((t) => (t.file_path || "").startsWith(prefix));
                if (allInFolder.length) playFromList(allInFolder, 0);
              },
            })
          : null,
        isRoot
          ? el("button", {
              type: "button",
              className: "icon-btn",
              title: () => uiText("从扫描列表移除此文件夹（不会删除磁盘文件）"),
              onClick: async (e) => {
                e.stopPropagation();
                const cfg = state.config || (await apiGet("/api/config"));
                cfg.local_folders = (cfg.local_folders || []).filter((f) => f !== folderPath);
                state.config = await apiPost("/api/config", cfg);
                loadLocalTracks();
                showToast(uiText("已从扫描列表移除文件夹"));
              },
            }, [svgNode(SVG_CLOSE)])
          : null,
      ]),
    ]);

    if (!isOpen) return row;

    const childrenBox = el("div", { className: "folder-tree-children" });
    Array.from(subfolders.keys())
      .sort((a, b) => a.localeCompare(b, document.documentElement.lang))
      .forEach((childName) => {
        childrenBox.appendChild(buildFolderTree(`${folderPath}/${childName}`, false));
      });

    if (directTracks.length > 0) {
      const trackBox = el("div", { className: "track-list" });
      renderTrackList(trackBox, directTracks, { context: "local" });
      childrenBox.appendChild(trackBox);
    }

    return el("div", {}, [row, childrenBox]);
  }

  browser.replaceChildren(
    toolbar,
    ...state.localRoots.map((r) => buildFolderTree(r, true))
  );
}

export function applyLocalFilterAndSort() {
  let list = [...(state.localTracks || [])];
  const terms = state.localFilterText.normalize("NFKC").toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (terms.length) {
    list = list.filter(t => {
      const text = [t.title, t.artist, t.album].join(" ").normalize("NFKC").toLowerCase();
      return terms.every(term => text.includes(term));
    });
  }
  if (state.localFilterFormat === "has_lrc") {
    list = list.filter((t) => t.has_local_lrc);
  } else if (state.localFilterFormat !== "all") {
    list = list.filter((t) => (t.format || "").toUpperCase() === state.localFilterFormat);
  }

  const cmp = (a, b, key) => (a[key] || "").localeCompare(b[key] || "", document.documentElement.lang);
  if (state.localSortBy === "title_asc") list.sort((a, b) => cmp(a, b, "title"));
  else if (state.localSortBy === "title_desc") list.sort((a, b) => cmp(b, a, "title"));
  else if (state.localSortBy === "artist_asc") list.sort((a, b) => cmp(a, b, "artist"));
  else if (state.localSortBy === "artist_desc") list.sort((a, b) => cmp(b, a, "artist"));
  else if (state.localSortBy === "album_asc") list.sort((a, b) => cmp(a, b, "album"));
  else if (state.localSortBy === "album_desc") list.sort((a, b) => cmp(b, a, "album"));
  else if (state.localSortBy === "format_asc") list.sort((a, b) => cmp(a, b, "format"));
  else if (state.localSortBy === "format_desc") list.sort((a, b) => cmp(b, a, "format"));
  else if (state.localSortBy === "duration_asc") list.sort((a, b) => (a.duration || 0) - (b.duration || 0));
  else if (state.localSortBy === "duration_desc") list.sort((a, b) => (b.duration || 0) - (a.duration || 0));

  updateLibraryStats(list);
  updateTableHeadSortUI("local-table-head", state.localSortBy);
  renderTrackList($("local-tracks"), list, { context: "local" });
}

$("local-filter-input").addEventListener("input", (e) => {
  state.localFilterText = e.target.value;
  applyLocalFilterAndSort();
});

document.querySelectorAll("#local-format-chips .chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll("#local-format-chips .chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    state.localFilterFormat = chip.dataset.fmt;
    applyLocalFilterAndSort();
  });
});

$("local-sort-select").addEventListener("change", (e) => {
  state.localSortBy = e.target.value;
  applyLocalFilterAndSort();
});

function startLibrary(shuffle) {
  const tracks = (state.localPlaybackList || []).filter(t => t.media_type !== "video");
  if (!tracks.length) return showToast(uiText("当前列表没有可播放的歌曲"));
  state.playMode = shuffle ? "shuffle" : "list";
  syncPlayModeUI();
  playFromList(tracks, shuffle ? Math.floor(Math.random() * tracks.length) : 0);
}

$("btn-play-all-local").addEventListener("click", () => startLibrary(false));
$("btn-shuffle-local").addEventListener("click", () => startLibrary(true));
$("empty-import").addEventListener("click", () => $("btn-add-local-folder").click());
$("empty-discover").addEventListener("click", () => switchView("discover"));

async function addLocalFolderPath(folderPath) {
  if (!folderPath || !folderPath.trim()) return;
  const cfg = state.config || (await apiGet("/api/config"));
  cfg.local_folders = Array.from(new Set([...(cfg.local_folders || []), folderPath.trim()]));
  state.config = await apiPost("/api/config", cfg);
  showToast(uiText("已添加本地文件夹"));
  loadLocalTracks();
}

window.onNativeFolderPicked = (p) => addLocalFolderPath(p);

$("btn-rescan-local").addEventListener("click", loadLocalTracks);
$("btn-add-local-folder").addEventListener("click", async () => {
  if (window.webkit?.messageHandlers?.omniNative) {
    window.webkit.messageHandlers.omniNative.postMessage({ action: "pickFolder" });
    return;
  }
  const folder = prompt(uiText("请输入本地音乐文件夹绝对路径（如 /Users/你的用户名/Music）："));
  await addLocalFolderPath(folder);
});
