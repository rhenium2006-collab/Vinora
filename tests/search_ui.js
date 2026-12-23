// Run with node tests/search_ui.js from the project root.
const assert = require("node:assert/strict");

const nodes = {};
const state = { searchCache: new Map(), searchMode: "all" };
const $ = id => nodes[id] ||= {
  addEventListener() {},
  classList: {toggle() {}},
  replaceChildren(...items) { this.items = items; },
  appendChild(child) { this.items.push(child); }
};
const track = (source, title = "晴天", duration = 240) => ({ source, title, duration, artist: "周杰伦" });
const tracks = [track("local"), track("qq", "晴天", 242), track("qq", "晴天 Live"), track("apple", "晴天", 275)];
const dependencies = {
  $, state, setTimeout, clearTimeout,
  document: {querySelectorAll: () => []},
  el: (_, props) => props,
  renderTrackList: (_, items) => state.visibleTracks = items,
  apiGet: async (url) => {
    if (url.includes("q=slow")) await new Promise(resolve => setTimeout(resolve, 30));
    if (url.includes("q=empty")) return {tracks: []};
    if (url.includes("q=near")) return {tracks: [], similar: [track("qq")], related_count: 1};
    return {tracks};
  },
};
(async () => {
  const { createSearch } = await import("../frontend/js/search-controller.js");
  const { runSearch } = createSearch(dependencies);
  await runSearch("sun");
  assert.equal(state.visibleTracks.length, 3);
  const click = label => $("search-counts").items.find(btn => btn.textContent.startsWith(label)).onClick();
  click("Show other");
  assert.equal(state.visibleTracks.length, 4);
  click("QQ Music");
  assert.equal(state.visibleTracks.length, 2);
  const stale = runSearch("slow");
  await runSearch("empty");
  await stale;
  assert.equal(state.visibleTracks.length, 0);
  assert.match($("search-summary").textContent, /No results/);
  await runSearch("near");
  assert.match($("search-summary").textContent, /similar/);
  await runSearch("sun");
  assert.equal(state.visibleTracks.length, 3);
  console.log("Search UI tests passed");
})().catch(err => { console.error(err); process.exitCode = 1; });
