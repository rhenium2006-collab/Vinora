import { uiText } from "../core/i18n.js";
import { apiPost } from "../core/api.js";
import { el } from "../core/ui.js";

export function chooseLyrics(track, apply) {
  const dialog = document.createElement("dialog");
  dialog.className = "lyrics-picker";
  const title = document.createElement("input");
  const artist = document.createElement("input");
  const video = ["bilibili", "youtube"].includes(track.source);
  const name = track.title || "";
  const clean = name.replace(/^\s*\d{1,3}[.、]\s*/, "").replace(/【[^】]*】|\[[^\]]*\]/g, " ").trim();
  const parts = clean.split(/\s+-\s*|\s*[-–—]\s+/);
  const alias = parts[0].match(/[（(]([A-Za-z][^）)]*\s[^）)]*)[）)]/);
  title.value = video ? (clean.match(/《([^》]+)》/)?.[1] || alias?.[1] || parts[0]).trim() : name;
  artist.value = video ? (parts.length === 2 ? parts[1].trim() : "") : track.artist || "";
  for (const [field, label] of [[title,"歌曲名"],[artist,"歌手"]]) {
    field.placeholder = uiText(label);
    field.setAttribute("aria-label", field.placeholder);
  }
  const results = el("section");
  const button = (label, action) => el("button", {className:"btn btn-sm", textContent:uiText(label), onClick:action});
  let sequence = 0;
  async function search(initial) {
    const id = ++sequence;
    const query = {title:title.value.trim(), artist:artist.value.trim()};
    if (!query.title) { results.textContent = uiText("请输入歌曲名"); return; }
    if (initial && ["netease","qq"].includes(track.source)) Object.assign(query,{source:track.source,raw_id:track.raw_id});
    results.textContent = uiText("正在查找歌词…");
    try {
      const {candidates = []} = await apiPost("/api/lyrics/search", query);
      if (sequence !== id || !dialog.open) return;
      results.replaceChildren();
      for (const c of candidates) {
        if (!c.lrc) continue;
        const preview = c.lrc.replace(/\[[^\]]*\]/g,"").split("\n").map(s=>s.trim()).filter(Boolean);
        const sample = preview.filter(s=>! /^(作词|作曲|编曲|制作人|词|曲)\s*[:：]/.test(s));
        results.append(el("article",{},[
          el("strong",{textContent:[c.title,c.artist].filter(Boolean).join(" · ")}),
          button("导入",()=>{dialog.close(); apply(c);}),
          el("small",{textContent:uiText(c.source_label)}),
          el("p",{textContent:(sample.length ? sample : preview).slice(0,4).join("\n")})
        ]));
      }
      if (!results.children.length) results.textContent = uiText("未在线匹配到该曲目歌词");
    } catch {
      if (id === sequence) results.textContent = uiText("请检查连接或文件访问权限后重试。");
    }
  }
  const form = el("form",{},[title,artist,el("button",{type:"submit",className:"btn btn-sm",textContent:uiText("搜索")})]);
  form.onsubmit = event=>{event.preventDefault(); search(false);};
  dialog.append(el("header",{},[el("strong",{textContent:uiText("选择歌词")}),button("关闭",()=>dialog.close())]),el("p",{textContent:name}),form,results);
  dialog.onclose = ()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  search(true);
  return dialog;
}
