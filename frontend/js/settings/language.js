import { language, setLanguage, uiText, bindLabel, refreshLabels } from "../core/i18n.js";

// Only bind original UI nodes. Never scan rendered songs, lyrics or user input.
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  const original = node.data;
  const label = original.trim();
  if (/[\u4e00-\u9fff]/.test(label)) {
    bindLabel(node, "data", () => original.replace(label, () => uiText(label)));
  }
}
for (const attr of ["title", "aria-label", "placeholder", "alt"]) {
  for (const node of document.querySelectorAll(`[${attr}]`)) {
    const label = node.getAttribute(attr);
    bindLabel(node, attr, () => uiText(label));
  }
}
if (language === "en") {
  document.getElementById("ly-gen-lang").value = "English";
  document.getElementById("ly-translate-lang").value = "en";
}

const picker = document.getElementById("ui-language");
function applyLanguage() {
  picker.value = language;
  document.documentElement.lang = language;
  window.webkit?.messageHandlers?.omniNative?.postMessage({ action: "setLanguage", language });
}
applyLanguage();
document.body.style.removeProperty("visibility");
picker.addEventListener("change", () => {
  try {
    setLanguage(picker.value);
  } catch {
    picker.value = language;
    alert(uiText("请允许本地存储以保存语言设置。"));
    return;
  }
  applyLanguage();
  refreshLabels();
  document.dispatchEvent(new Event("vinora-language"));
});
