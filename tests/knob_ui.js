const assert = require("node:assert/strict");

(async () => {
  const { startTurn } = await import("../frontend/js/now-playing/knob.js");
  const arc = startTurn(0, -50, 50, 30);
  assert.equal(arc(0, -50), 30);
  assert.equal(Math.round(arc(50, 0)), 63);
  assert.equal(Math.round(arc(0, 50)), 97);
  assert.equal(arc(-50, 0), 100);
  assert.equal(Math.round(arc(0, 50)), 67);
  const wrap = startTurn(-50, 1, 50, 50);
  assert.equal(Math.round(wrap(-50, -1)), 51);
  const across = startTurn(-50, 0, 50, 40);
  assert.equal(across(0, 0), 40);
  assert.equal(across(50, 0), 40);
  const center = startTurn(0, 0, 50, 40);
  assert.equal(center(1, 1), 40);
  assert.equal(center(0, -18), 50);
  assert.equal(center(0, -36, true), 52);
  assert.equal(center(0, 200), 0);
  assert.equal(startTurn(0, 0, 50, 40)(36, 1), 60);
  console.log("Knob gesture tests passed");
})();
