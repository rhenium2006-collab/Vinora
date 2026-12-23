import english from "./english.js";

export const languageKey = "vinora_language";
function storedLanguage() {
  if (globalThis.vinoraLanguage === "zh-CN" || globalThis.vinoraLanguage === "en") return globalThis.vinoraLanguage;
  try {
    return localStorage.getItem(languageKey) === "zh-CN" ? "zh-CN" : "en";
  } catch {
    return "en";
  }
}

export let language = storedLanguage();

export function uiText(source, ...args) {
  const text = language === "en" && Object.prototype.hasOwnProperty.call(english, source) ? english[source] : source;
  if (!args.length) return text;
  return text.replace(/\{(\d+)\}/g, (_, i) => String(args[i]));
}

// Restrict translation to known fallback metadata, never arbitrary artist names.
export function artistLabel(track) {
  const name = track?.artist;
  if (["本地音乐", "本地视频", "未知歌手", "云盘音乐"].includes(name)) return uiText(name);
  return name;
}

export function setLanguage(next) {
  if (next !== "en" && next !== "zh-CN") return;
  localStorage.setItem(languageKey, next);
  language = next;
}

// Weak keys let discarded lists and dialogs release their translation closures.
const bindings = new WeakMap();
export function bindLabel(node, key, render) {
  const fields = bindings.get(node) || new Map();
  bindings.set(node, fields);
  const property = key === "textContent" || key === "data";
  const read = () => property ? node[key] : node.getAttribute(key);
  const update = () => {
    const value = render() ?? "";
    if (property) node[key] = value;
    else node.setAttribute(key, value);
    const previous = read();
    fields.set(key, () => {
      if (read() === previous) update();
      else fields.delete(key);
    });
    return value;
  };
  return update();
}

export function refreshLabels() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const pending = [];
  while (walker.nextNode()) {
    const fields = bindings.get(walker.currentNode);
    if (fields) pending.push(...fields.values());
  }
  for (const update of pending) update();
}
