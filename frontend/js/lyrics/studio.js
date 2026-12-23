import { state, $ } from "../core/state.js";
import { el, showToast } from "../core/ui.js";
import { apiPost } from "../core/api.js";
import { switchView } from "../navigation.js";
import { applyLyricsToPlayer } from "./sync.js";

// Lyrics Studio
export function openTrackInLyricsStudio(track) {
  $("ly-search-title").value = track.title || "";
  $("ly-search-artist").value = track.artist || "";
  $("ly-gen-title").value = track.title || "";
  $("ly-gen-artist").value = track.artist || "";
  switchView("lyrics");
}

$("btn-open-ly-studio").addEventListener("click", () => {
  if (state.currentTrack) openTrackInLyricsStudio(state.currentTrack);
  else switchView("lyrics");
});

$("btn-ly-search").addEventListener("click", async () => {
  const title = $("ly-search-title").value.trim();
  const artist = $("ly-search-artist").value.trim();
  if (!title) return showToast("请输入歌曲名");
  const candEl = $("ly-candidates");
  candEl.replaceChildren(el("p", { className: "muted", textContent: "正在全网搜词..." }));
  try {
    const res = await apiPost("/api/lyrics/search", { title, artist });
    const list = res.candidates || [];
    if (!list.length) {
      candEl.replaceChildren(el("p", { className: "muted", textContent: "未找到歌词，可使用右侧 AI 生成歌词" }));
      return;
    }
    candEl.replaceChildren(
      ...list.map((c) =>
        el("div", {
          className: "candidate-item",
          onClick: () => {
            applyLyricsToPlayer(c.lrc, c.tlyric, c.source_label);
            showToast(`已加载 ${c.source_label}`);
          },
        }, [
          el("div", {}, [
            el("div", { className: "track-name", textContent: `${c.title} - ${c.artist}` }),
            el("div", { className: "track-artist", textContent: `${c.source_label}${c.tlyric ? " · 含双语翻译" : ""}` }),
          ]),
          el("span", { className: "btn btn-ghost btn-sm", textContent: "使用" }),
        ])
      )
    );
    if (res.best && res.best.lrc) applyLyricsToPlayer(res.best.lrc, res.best.tlyric, res.best.source_label);
  } catch (err) {
    candEl.replaceChildren(el("p", { className: "muted", textContent: `搜词失败: ${err.message}` }));
  }
});

$("btn-ly-generate").addEventListener("click", async () => {
  const title = $("ly-gen-title").value.trim() || "夜色旋律";
  const artist = $("ly-gen-artist").value.trim();
  showToast("正在生成歌词...");
  try {
    const res = await apiPost("/api/lyrics/generate", {
      title,
      artist,
      style: $("ly-gen-style").value,
      mood: $("ly-gen-mood").value,
      language: $("ly-gen-lang").value,
      duration: state.currentTrack?.duration || 180,
    });
    $("ly-editor-orig").value = res.lrc || "";
    applyLyricsToPlayer(res.lrc || "", "", res.mode === "ai" ? "AI 创作" : "智能模板");
    showToast(res.mode === "ai" ? "AI 歌词生成完成！" : "已生成带时间轴歌词模板");
  } catch (err) {
    showToast(`生成失败: ${err.message}`);
  }
});

async function translateCurrentLyrics() {
  const lrc = $("ly-editor-orig").value.trim() || state.rawLrc;
  if (!lrc) return showToast("暂无可翻译的歌词");
  showToast("正在翻译歌词...");
  try {
    const res = await apiPost("/api/lyrics/translate", { lrc, target_lang: $("ly-translate-lang").value });
    if (res.tlyric) {
      $("ly-editor-trans").value = res.tlyric;
      applyLyricsToPlayer(lrc, res.tlyric, res.mode === "ai" ? "AI 翻译" : "双语翻译");
      showToast("歌词翻译完成！");
    } else {
      showToast("翻译返回为空");
    }
  } catch (err) {
    showToast(`翻译失败: ${err.message}`);
  }
}

function toggleLyricsTranslation() {
  if (!state.rawLrc) return showToast("当前暂无可翻译的歌词");
  if (state.translationEnabled && state.rawTlyric) {
    applyLyricsToPlayer(state.rawLrc, "", state.lyricSourceLabel || "已同步");
    showToast("已关闭歌词翻译");
  } else if (state.cachedTlyric) {
    applyLyricsToPlayer(state.rawLrc, state.cachedTlyric, state.lyricSourceLabel || "双语翻译");
    showToast("已开启歌词翻译");
  } else {
    translateCurrentLyrics();
  }
}

$("btn-ly-translate").addEventListener("click", translateCurrentLyrics);
$("btn-drawer-translate-toggle")?.addEventListener("click", toggleLyricsTranslation);
$("btn-np-translate-toggle")?.addEventListener("click", toggleLyricsTranslation);
$("btn-ly-apply-player").addEventListener("click", () => {
  applyLyricsToPlayer($("ly-editor-orig").value, $("ly-editor-trans").value, "自定义编辑");
  showToast("已同步到播放器");
});
$("btn-ly-download").addEventListener("click", () => {
  const content = $("ly-editor-orig").value.trim();
  if (!content) return showToast("歌词为空");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${state.currentTrack?.title || "lyrics"}.lrc`;
  a.click();
});
