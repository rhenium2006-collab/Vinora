import { uiText } from "../core/i18n.js";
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
  if (!title) return showToast(uiText("请输入歌曲名"));
  const candEl = $("ly-candidates");
  candEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("正在全网搜词...") }));
  try {
    const res = await apiPost("/api/lyrics/search", { title, artist });
    const list = res.candidates || [];
    if (!list.length) {
      candEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("未找到歌词，可使用右侧 AI 生成歌词") }));
      return;
    }
    candEl.replaceChildren(
      ...list.map((c) =>
        el("div", {
          className: "candidate-item",
          onClick: () => {
            applyLyricsToPlayer(c.lrc, c.tlyric, uiText(c.source_label));
            showToast(uiText("已加载 {0}", uiText(c.source_label)));
          },
        }, [
          el("div", {}, [
            el("div", { className: "track-name", textContent: `${c.title} - ${c.artist}` }),
            el("div", { className: "track-artist", textContent: () => `${uiText(c.source_label)}${c.tlyric ? uiText(" · 含翻译") : ""}` }),
          ]),
          el("span", { className: "btn btn-ghost btn-sm", textContent: () => uiText("使用") }),
        ])
      )
    );
  } catch (err) {
    candEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("搜词失败: {0}", uiText("请检查连接或文件访问权限后重试。")) }));
  }
});

$("btn-ly-generate").addEventListener("click", async () => {
  const title = $("ly-gen-title").value.trim() || uiText("夜色旋律");
  const artist = $("ly-gen-artist").value.trim();
  showToast(uiText("正在生成歌词..."));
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
    applyLyricsToPlayer(res.lrc || "", "", res.mode === "ai" ? uiText("AI 创作") : uiText("智能模板"));
    showToast(res.mode === "ai" ? uiText("AI 歌词生成完成！") : uiText("已生成带时间轴歌词模板"));
  } catch (err) {
    showToast(uiText("生成失败: {0}", uiText("请检查连接或文件访问权限后重试。")));
  }
});

async function translateCurrentLyrics(player = false) {
  const track = state.currentTrack;
  const original = state.rawLrc;
  const lrc = player ? original : $("ly-editor-orig").value.trim() || original;
  if (!lrc) return showToast(uiText("暂无可翻译的歌词"));
  showToast(uiText("正在翻译歌词..."));
  try {
    const res = await apiPost("/api/lyrics/translate", { lrc, target_lang: $("ly-translate-lang").value });
    if (track !== state.currentTrack || original !== state.rawLrc) return;
    if (res.tlyric) {
      $("ly-editor-trans").value = res.tlyric;
      applyLyricsToPlayer(lrc, res.tlyric, state.lyricSourceLabel || uiText("已同步"));
      showToast(uiText(state.translationEnabled ? "歌词翻译完成！" : "没有不同的译文"));
    } else {
      showToast(uiText("翻译返回为空"));
    }
  } catch (err) {
    showToast(uiText("翻译失败: {0}", uiText("请检查连接或文件访问权限后重试。")));
  }
}

function toggleLyricsTranslation() {
  if (!state.rawLrc) return showToast(uiText("当前暂无可翻译的歌词"));
  if (state.translationEnabled && state.rawTlyric) {
    applyLyricsToPlayer(state.rawLrc, "", state.lyricSourceLabel || uiText("已同步"));
    showToast(uiText("已关闭歌词翻译"));
  } else if (state.cachedTlyric) {
    applyLyricsToPlayer(state.rawLrc, state.cachedTlyric, state.lyricSourceLabel || uiText("翻译"));
    showToast(uiText("已开启歌词翻译"));
  } else {
    translateCurrentLyrics(true);
  }
}

$("btn-ly-translate").addEventListener("click", () => translateCurrentLyrics());
$("btn-drawer-translate-toggle")?.addEventListener("click", toggleLyricsTranslation);
$("btn-np-translate-toggle")?.addEventListener("click", toggleLyricsTranslation);
$("btn-ly-apply-player").addEventListener("click", () => {
  applyLyricsToPlayer($("ly-editor-orig").value, $("ly-editor-trans").value, uiText("自定义编辑"));
  showToast(uiText("已同步到播放器"));
});
$("btn-ly-download").addEventListener("click", () => {
  const content = $("ly-editor-orig").value.trim();
  if (!content) return showToast(uiText("歌词为空"));
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${state.currentTrack?.title || "lyrics"}.lrc`;
  a.click();
});
