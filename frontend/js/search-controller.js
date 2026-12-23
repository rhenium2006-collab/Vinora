import { bindLabel, uiText } from "./core/i18n.js";
export function createSearch({
  state, $, SVG_NOTE, svgNode, el, showToast, apiGet, switchView, openAlbumView, renderTrackList, document,
}) {
  $("global-search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("global-search-input").value.trim();
    if (!q) return showToast(uiText("请输入搜索关键词"));
    switchView("search");
    runSearch(q);
  });

  let _searchSeq = 0;
  document.addEventListener?.("vinora-language", () => {
    if (state.searchResultsAll || state.searchAlbumsAll) renderSearchFiltered();
  });
  const searchSourceNames = () => ({ all: uiText("全部"), netease: uiText("网易云"), qq: uiText("QQ音乐"), apple: "Apple", spotify: "Spotify", youtube: "YouTube", bilibili: "Bilibili", local: uiText("本地"), cloud: uiText("云盘") });

  function collapseSources(tracks) {
    const groups = new Map();
    const normalize = (value) => (value || "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
    return tracks.filter((track) => {
      const artist = normalize(track.artist);
      const title = normalize(track.title);
      if (!title || !artist || !track.duration || ["未知歌手", "本地音乐", "unknown"].includes(artist)) return true;
      const key = JSON.stringify([title, artist]);
      const versions = groups.get(key) || [];
      const match = versions.find((v) =>
        !v.sources.has(track.source) && Math.abs(v.duration - track.duration) <= 3);
      if (match) {
        match.sources.add(track.source);
        return false;
      }
      versions.push({ duration: track.duration, sources: new Set([track.source]) });
      groups.set(key, versions);
      return true;
    });
  }

  function rememberSearch(key, data) {
    if (state.searchCache.size >= 60) state.searchCache.delete(state.searchCache.keys().next().value);
    state.searchCache.set(key, { ...data, expires: Date.now() + 120000 });
  }

  function renderSearchFiltered() {
    const container = $("search-results");
    const albumsBox = $("search-albums");
    const countsEl = $("search-counts");
    const isAlbum = state.searchMode === "album";
    container.classList.toggle("hidden", isAlbum);
    albumsBox.classList.toggle("hidden", !isAlbum);

    const allItems = isAlbum ? state.searchAlbumsAll : state.searchResultsAll;
    const counts = {};
    for (const item of allItems) counts[item.source] = (counts[item.source] || 0) + 1;
    if (!counts[state.searchSource]) state.searchSource = "all";
    const scoped = state.searchSource === "all"
      ? allItems
      : allItems.filter((t) => t.source === state.searchSource);
    const unique = isAlbum || state.searchSource !== "all" ? scoped : collapseSources(scoped);
    const filtered = state.showAllSources ? scoped : unique;
    const entries = state.searchMode === "bilibili" || Object.keys(counts).length < 2
      ? []
      : [["all", allItems.length], ...Object.entries(counts)];
    countsEl.replaceChildren(
      ...entries.map(([src, cnt]) =>
        el("button", {
          type: "button",
          className: `chip ${state.searchSource === src ? "active" : ""}`,
          textContent: `${searchSourceNames()[src] || src} (${cnt})`,
          onClick: () => {
            state.searchSource = src;
            renderSearchFiltered();
          },
        })
      )
    );

    if (unique.length < scoped.length) {
      countsEl.appendChild(el("button", {
        type: "button", className: "chip",
        textContent: state.showAllSources ? uiText("合并同曲音源") : uiText("展开其他音源 (+{0})", scoped.length - unique.length),
        onClick: () => {
          state.showAllSources = !state.showAllSources;
          renderSearchFiltered();
        },
      }));
    }

    if (isAlbum) {
      if (!filtered.length) {
        albumsBox.replaceChildren(el("p", { className: "muted", textContent: uiText("未找到相关专辑") }));
        return;
      }
      albumsBox.replaceChildren(
        ...filtered.map((al) => {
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
            el("div", { className: "card-sub", textContent: `${al.artist || uiText("未知歌手")} · ${uiText(al.source_label) || al.source}` }),
          ]);
        })
      );
    } else {
      renderTrackList(container, filtered);
    }
  }

  document.querySelectorAll("#search-mode-tabs .pl-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll("#search-mode-tabs .pl-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.searchMode = tab.dataset.searchMode;
      const q = $("global-search-input").value.trim();
      if (q) runSearch(q);
    });
  });

  function looksLikeVideoLink(q) {
    const s = (q || "").trim();
    if (!s) return false;
    if (/(bilibili\.com|b23\.tv|bili2233\.cn|youtube\.com\/watch|youtu\.be\/|youtube\.com\/shorts\/)/i.test(s)) return true;
    if (/^BV[0-9A-Za-z]{10}$/.test(s) || /^av\d+$/i.test(s)) return true;
    if (/^https?:\/\/\S+\.(mp3|m4a|mp4|flac|wav|ogg|aac|webm)(\?\S*)?$/i.test(s)) return true;
    return false;
  }

  async function parseVideoLink(rawUrl) {
    const res = await fetch("/api/parse_video_url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: rawUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(uiText(data.error) || uiText("解析视频链接失败"));
    }
    return data;
  }

  async function runSearch(query, opts = {}) {
    const seq = ++_searchSeq;
    $("content-area").scrollTop = 0;
    state.showAllSources = false;
    state.visibleTracks = [];
    const container = $("search-results");
    const albumsBox = $("search-albums");
    const countsEl = $("search-counts");
    const biliOnly = state.searchMode === "bilibili";
    const srcScope = biliOnly ? "bilibili" : opts.sources || "all";
    const apiMode = biliOnly ? "all" : state.searchMode;
    state.searchSource = srcScope;

    const videoLink = looksLikeVideoLink(query);
    container.classList.toggle("hidden", apiMode === "album" && !videoLink);
    albumsBox.classList.toggle("hidden", apiMode !== "album" || videoLink);
    if (videoLink) {
      bindLabel($("search-summary"), "textContent", () => uiText("正在解析视频链接为可播放曲目..."));
      container.replaceChildren();
      countsEl.replaceChildren();
      try {
        const data = await parseVideoLink(query);
        if (seq !== _searchSeq) return;
        const tracks = data.tracks || [];
        state.searchMode = "all";
        state.searchSource = "all";
        document.querySelectorAll("#search-mode-tabs .pl-tab").forEach((tab) => {
          tab.classList.toggle("active", tab.dataset.searchMode === "all");
        });
        state.searchResultsAll = tracks;
        bindLabel($("search-summary"), "textContent", () => uiText("已从视频链接解析 {0} 首曲目（点击即可播放）", tracks.length));
        renderSearchFiltered();
        showToast(uiText("已解析视频链接为可播放曲目"));
      } catch (err) {
        if (seq !== _searchSeq) return;
        bindLabel($("search-summary"), "textContent", () => uiText("视频链接解析失败"));
        showToast(uiText("视频链接解析失败"));
      }
      return;
    }

    const cacheKey = `${query.trim().toLowerCase()}::${state.searchMode}::${srcScope}`;
    if (state.searchCache.get(cacheKey)?.expires > Date.now()) {
      const cached = state.searchCache.get(cacheKey);
      if (state.searchMode === "album") {
        state.searchAlbumsAll = cached.albums || [];
        bindLabel($("search-summary"), "textContent", () => uiText("“{0}” 共找到 {1} 张专辑", query, state.searchAlbumsAll.length));
      } else {
        state.searchResultsAll = cached.items || [];
        bindLabel($("search-summary"), "textContent", () => cached.summary?.() || uiText("“{0}” 共找到 {1} 首曲目", query, state.searchResultsAll.length));
      }
      renderSearchFiltered();
      return;
    }

    const modeLabel = () =>
      biliOnly ? "Bilibili " :
      state.searchMode === "title" ? uiText("按曲名") :
      state.searchMode === "album" ? uiText("按专辑") :
      state.searchMode === "artist" ? uiText("按作者") : uiText("综合");
    bindLabel($("search-summary"), "textContent", () => uiText("正在{0}搜索 “{1}” ...", modeLabel(), query));
    container.replaceChildren();
    albumsBox.replaceChildren();
    countsEl.replaceChildren();

    const searchUrl = (source) =>
      `/api/search?q=${encodeURIComponent(query)}&sources=${encodeURIComponent(source)}&mode=${encodeURIComponent(apiMode)}`;
    // Skip the preview for fast aggregate responses. The backend shares Bilibili work.
    let finished = false;
    let previewTimer;
    let previewTracks = null;
    if (apiMode === "all" && srcScope === "all") {
      previewTimer = setTimeout(async () => {
        if (seq !== _searchSeq || finished) return;
        try {
          const preview = await apiGet(searchUrl("bilibili"));
          if (seq !== _searchSeq || finished) return;
          previewTracks = preview.tracks?.length ? preview.tracks : preview.similar;
          if (!previewTracks?.length) return;
          state.searchResultsAll = previewTracks;
          bindLabel($("search-summary"), "textContent", () => uiText("已找到 {0} 首 Bilibili 曲目，正在搜索其他平台…", preview.tracks.length));
          renderSearchFiltered();
        } catch {
          // The aggregate request still owns the final results and error message.
        }
      }, 300);
    }

    try {
      const data = await apiGet(searchUrl(srcScope));
      if (seq !== _searchSeq) return; // Ignore stale responses
      const missing = data.unavailable || [];
      const missingLabel = () => missing.map(src => searchSourceNames()[src] || src).join(", ");
      if (state.searchMode === "album") {
        const albums = data.albums || [];
        state.searchAlbumsAll = albums;
        bindLabel($("search-summary"), "textContent", () => uiText("“{0}” 共找到 {1} 张专辑", query, albums.length) +
          (missing.length ? uiText(" · {0} 暂未响应", missingLabel()) : ""));
        if (albums.length && !missing.length) rememberSearch(cacheKey, { albums });
        renderSearchFiltered();
        return;
      }

      const direct = data.tracks || [];
      const items = direct.length ? [...direct] : [...(data.similar || [])];
      if (previewTracks && !items.some((t) => t.source === "bilibili")) {
        items.push(...previewTracks);
      }
      state.searchResultsAll = items;
      const matched = Math.max(0, direct.length - (data.related_count || 0));
      const related = items.length - matched;
      const summary = () => (matched
        ? uiText("“{0}” 匹配 {1} 条", query, matched) + (related ? uiText("，另有 {0} 条相关结果", related) : "")
        : items.length ? uiText("未直接匹配“{0}”，以下是 {1} 条相近结果", query, items.length)
        : uiText("未找到“{0}”，试试缩短关键词或切换搜索方式", query)) + (missing.length ? uiText(" · {0} 暂未响应", missingLabel()) : "");
      bindLabel($("search-summary"), "textContent", summary);
      if (items.length && !missing.length) rememberSearch(cacheKey, { items, summary });

      renderSearchFiltered();
    } catch (err) {
      if (seq !== _searchSeq) return;
      if (previewTracks?.length) {
        bindLabel($("search-summary"), "textContent", () => uiText("其他平台搜索失败，已保留 Bilibili 结果"));
        return;
      }
      bindLabel($("search-summary"), "textContent", () => uiText("搜索失败"));
      (apiMode === "album" ? albumsBox : container).replaceChildren(el("p", { className: "muted", textContent: uiText("搜索出错: {0}", uiText("请检查连接或文件访问权限后重试。")) }));
    } finally {
      finished = true;
      clearTimeout(previewTimer);
    }
  }

  return { runSearch, renderSearchFiltered, parseVideoLink };
}
