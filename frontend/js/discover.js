import { artistLabel, uiText } from "./core/i18n.js";
import { state, $ } from "./core/state.js";
import { SVG_PLAY, SVG_NOTE, svgNode } from "./core/icons.js";
import { el, sourceBadge } from "./core/ui.js";
import { apiGet } from "./core/api.js";
import { renderTrackList } from "./library/tracks.js";
import { playFromList } from "./player/playback.js";

// Discover & Recommendations
const BOARDS_BY_SOURCE = {
  netease: [
    { id: "hot", label: "热歌榜" },
    { id: "new", label: "新歌榜" },
    { id: "soar", label: "飙升榜" },
    { id: "original", label: "原创榜" },
  ],
  qq: [
    { id: "hot", label: "热歌榜" },
    { id: "new", label: "新歌榜" },
    { id: "trend", label: "流行指数榜" },
  ],
};

document.querySelectorAll("#discover-source-tabs .tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("#discover-source-tabs .tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.recSource = tab.dataset.recSource;
    state.recBoard = "hot";
    renderBoardTabs();
    loadRecommendations();
  });
});

function renderBoardTabs() {
  const bar = $("discover-board-bar");
  const boards = BOARDS_BY_SOURCE[state.recSource];
  if (!boards) {
    bar.classList.add("hidden");
    bar.replaceChildren();
    return;
  }
  bar.classList.remove("hidden");
  bar.replaceChildren(
    ...boards.map((b) =>
      el("button", {
        className: `chip ${state.recBoard === b.id ? "active" : ""}`,
        textContent: () => uiText(b.label),
        onClick: () => {
          state.recBoard = b.id;
          renderBoardTabs();
          loadRecommendations();
        },
      })
    )
  );
}

export async function loadRecommendations() {
  const container = $("discover-container");
  container.replaceChildren(el("p", { className: "muted", textContent: () => uiText("正在加载各平台推荐音乐...") }));
  try {
    const data = await apiGet(`/api/recommendations?source=${encodeURIComponent(state.recSource)}&board=${encodeURIComponent(state.recBoard)}`);
    container.replaceChildren();

    if (data.sections) {
      for (const sec of data.sections) {
        if (!sec.tracks || sec.tracks.length === 0) continue;
        const grid = el("div", { className: "card-grid" });
        sec.tracks.forEach((track, idx) => grid.appendChild(buildMusicCard(track, sec.tracks, idx)));
        container.appendChild(
          el("div", { className: "rec-section" }, [
            el("h2", { className: "rec-section-title" }, [sourceBadge(sec.source, () => uiText(sec.title))]),
            grid,
          ])
        );
      }
    } else {
      renderTrackList(container, data.tracks || []);
    }
  } catch (err) {
    container.replaceChildren(el("p", { className: "muted", textContent: () => uiText("加载推荐失败: {0}", uiText("请检查连接或文件访问权限后重试。")) }));
  }
}

function buildMusicCard(track, listRef, idx) {
  const coverNode = track.cover
    ? el("img", { src: track.cover, alt: track.title, loading: "lazy" })
    : svgNode(SVG_NOTE);

  const playFab = el("button", {
    className: "card-play-fab",
    title: () => uiText("播放"),
    onClick: (e) => {
      e.stopPropagation();
      playFromList(listRef, idx);
    },
  }, [svgNode(SVG_PLAY)]);

  return el("div", {
    className: "music-card",
    onClick: () => playFromList(listRef, idx),
  }, [
    el("div", { className: "card-cover-wrap" }, [coverNode, playFab]),
    el("div", { className: "card-title", textContent: track.title }),
    el("div", { className: "card-sub", textContent: () => artistLabel(track) }),
  ]);
}
