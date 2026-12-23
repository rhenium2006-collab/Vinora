const assert = require("node:assert/strict");

(async () => {
  const { lyricIndex, linePhase } = await import("../frontend/js/lyrics/timing.js");
  const lines = [1, 3, 3, 7].map(time => ({ time }));
  assert.equal(lyricIndex([], 2), -1);
  assert.deepEqual([0, 1, 3, 5, 9, 2].map(t => lyricIndex(lines, t)), [-1, 0, 2, 2, 3, 0]);
  assert.equal(linePhase(lines, -1, 0), 0);
  assert.equal(linePhase(lines, 2, 5), .5);
  assert.equal(linePhase(lines, 3, 8, 9), .5);
  assert.equal(linePhase(lines, 3, 9, NaN), .5);
  assert.equal(linePhase(lines, 3, 100, 9), 1);
  assert.equal(linePhase(lines, 3, 0, 9), 0);
  console.log("Lyric timing tests passed");
})();
