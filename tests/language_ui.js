const assert = require("node:assert/strict");
const fs = require("node:fs");

(async () => {
  const { default: catalog } = await import("../frontend/js/core/english.js");
  const { uiText, language } = await import("../frontend/js/core/i18n.js");
  assert.equal(language, "en");
  assert.equal(uiText("设置"), "Settings");
  assert.equal(uiText("歌词时间轴已{0} {1}s", "earlier", 2), "Lyrics moved 2s earlier.");
  assert.equal(uiText("已创建播放列表「{0}」", "夜曲 {1}"), "Created “夜曲 {1}”.");
  for (const [source, translation] of Object.entries(catalog)) {
    const slots = text => (text.match(/\{\d+\}/g) || []).sort();
    assert.deepEqual(slots(source), slots(translation), source);
    assert.doesNotMatch(translation, /[一-龥]/);
  }
  const html = fs.readFileSync("frontend/index.html", "utf8").replace(/<!--[\s\S]*?-->/g, "");
  for (const match of html.matchAll(/>([^<>]+)<|(?:placeholder|title|alt|aria-label)="([^"]+)"/g)) {
    const label = (match[1] || match[2]).trim();
    if (label !== "简体中文" && /[一-龥]/.test(label)) assert.ok(catalog[label], label);
  }

  const picker = { addEventListener(_, fn) { this.change = fn; } };
  const nodes = { "ui-language": picker, "ly-gen-lang": {}, "ly-translate-lang": {} };
  const heading = { data: "设置" };
  global.window = {};
  global.NodeFilter = { SHOW_TEXT: 4 };
  global.document = {
    documentElement: {}, dispatchEvent() {},
    body: { style: { removeProperty() {} } },
    createTreeWalker: () => ({ currentNode: null, nextNode() {
      if (this.currentNode) return null;
      return this.currentNode = heading;
    } }),
    querySelectorAll: () => [],
    getElementById: id => nodes[id],
  };
  const storage = new Map();
  Object.defineProperty(global, "localStorage", { value: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) } });
  let reloads = 0;
  global.location = { reload: () => reloads++ };
  await import("../frontend/js/settings/language.js");
  assert.equal(heading.data, "Settings");
  assert.equal(picker.value, "en");
  picker.value = "zh-CN";
  picker.change();
  assert.equal(reloads, 0);
  assert.equal(heading.data, "设置");
  assert.equal(document.documentElement.lang, "zh-CN");
  const zh = await import("../frontend/js/core/i18n.js?reload");
  assert.equal(zh.language, "zh-CN");
  assert.equal(zh.uiText("设置"), "设置");
  assert.equal(zh.uiText("已选 {0} 首", 3), "已选 3 首");
  console.log("Language tests passed");
})();
