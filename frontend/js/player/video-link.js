import { uiText } from "../core/i18n.js";
import { state, $ } from "../core/state.js";
import { el, showToast, formatTime } from "../core/ui.js";
import { parseVideoLink } from "../search.js";
import { playAtIndex } from "./playback.js";
import { renderQueue } from "./queue.js";

(function setupVideoLinkModal() {
  const modal = $("video-link-modal");
  const inp = $("video-link-input");
  const prev = $("video-link-preview");
  const btnPlay = $("btn-video-link-play");
  const btnParse = $("btn-video-link-parse");
  const btnQueue = $("btn-video-link-queue");
  if (!modal || !inp) return;

  const setBusy = (busy) => {
    [btnPlay, btnParse, btnQueue].forEach((b) => { if (b) b.disabled = busy; });
  };

  const renderPreview = (data) => {
    if (!prev) return;
    const tracks = data.tracks || [];
    const al = data.album || {};
    prev.replaceChildren(
      el("div", { style: "display:flex;align-items:center;gap:10px;padding-bottom:6px;" }, [
        al.cover ? el("img", { src: al.cover, alt: "", style: "width:44px;height:44px;border-radius:6px;object-fit:cover;flex-shrink:0;" }) : null,
        el("div", { style: "min-width:0;flex:1;" }, [
          el("div", { textContent: () => al.title || tracks[0]?.title || uiText("视频曲目"), style: "font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" }),
          el("div", { textContent: () => uiText("{0} · 共 {1} 首", al.artist || tracks[0]?.artist || "", tracks.length), className: "muted", style: "font-size:11px;" }),
        ]),
      ]),
      ...tracks.map((t, idx) =>
        el("div", { style: "display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;background:rgba(255,255,255,0.04);" }, [
          el("span", { textContent: `${idx + 1}.`, className: "muted", style: "font-size:11px;min-width:22px;" }),
          el("span", { textContent: t.title, style: "flex:1;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" }),
          el("span", { textContent: formatTime(t.duration || 0), className: "muted", style: "font-size:11px;" }),
          el("button", {
            type: "button",
            className: "btn btn-primary btn-sm",
            textContent: () => uiText("播放"),
            onClick: () => {
              state.queue = tracks.slice();
              renderQueue();
              playAtIndex(idx);
              modal.close();
            },
          }),
          el("button", {
            type: "button",
            className: "btn btn-ghost btn-sm",
            textContent: () => uiText("+队列"),
            onClick: () => {
              state.queue.push(t);
              renderQueue();
              showToast(uiText("已加入队列：{0}", t.title));
            },
          }),
        ])
      )
    );
    prev.classList.remove("hidden");
  };

  const handleAction = async (mode) => {
    const raw = inp.value.trim();
    if (!raw) return showToast(uiText("请先粘贴视频链接"));
    setBusy(true);
    try {
      const data = await parseVideoLink(raw);
      const tracks = data.tracks || [];
      if (!tracks.length) return showToast(uiText("未解析到可播放音频"));
      const startIdx = Math.max(0, Math.min(tracks.length - 1, data.target_index || 0));
      if (mode === "play") {
        state.queue = tracks.slice();
        renderQueue();
        playAtIndex(startIdx);
        modal.close();
        showToast(uiText("正在播放：{0}", tracks[startIdx].title));
      } else if (mode === "queue") {
        state.queue.push(...tracks);
        renderQueue();
        modal.close();
        showToast(uiText("已将 {0} 首曲目加入播放队列", tracks.length));
      } else {
        renderPreview(data);
      }
    } catch (err) {
      showToast(uiText("解析失败"));
    } finally {
      setBusy(false);
    }
  };

  btnPlay?.addEventListener("click", () => handleAction("play"));
  btnParse?.addEventListener("click", () => handleAction("preview"));
  btnQueue?.addEventListener("click", () => handleAction("queue"));
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAction("play");
    }
  });
})();
