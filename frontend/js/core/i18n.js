import english from "./english.js";

export const languageKey = "vinora_language";
function storedLanguage() {
  try {
    return localStorage.getItem(languageKey) === "zh-CN" ? "zh-CN" : "en";
  } catch {
    return "en";
  }
}

export const language = storedLanguage();

export function uiText(source, ...args) {
  const text = language === "en" && Object.hasOwn(english, source) ? english[source] : source;
  if (!args.length) return text;
  return text.replace(/\{(\d+)\}/g, (_, i) => String(args[i]));
}

// Restrict translation to known fallback metadata, never arbitrary artist names.
export function artistLabel(track) {
  const name = track?.artist;
  if (["本地音乐", "本地视频", "未知歌手", "云盘音乐"].includes(name)) return uiText(name);
  return name;
}
