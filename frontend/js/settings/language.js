import { language, languageKey, uiText } from "../core/i18n.js";

// Translate the initial shell before any user content is inserted.
document.documentElement.lang = language;
if (language === "en") {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const label = node.data.trim();
    if (label) node.data = node.data.replace(label, () => uiText(label));
  }
  for (const attr of ["title", "aria-label", "placeholder", "alt"]) {
    for (const node of document.querySelectorAll(`[${attr}]`)) {
      node.setAttribute(attr, uiText(node.getAttribute(attr)));
    }
  }
  document.getElementById("ly-gen-lang").value = "English";
  document.getElementById("ly-translate-lang").value = "en";
}

document.body.style.removeProperty("visibility");
window.webkit?.messageHandlers?.omniNative?.postMessage({ action: "setLanguage", language });
const picker = document.getElementById("ui-language");
picker.value = language;
picker.addEventListener("change", () => {
  try {
    localStorage.setItem(languageKey, picker.value);
  } catch {
    picker.value = language;
    alert(language === "en" ? "Enable local storage to save your language." : "请允许本地存储以保存语言设置。");
    return;
  }
  location.reload();
});
