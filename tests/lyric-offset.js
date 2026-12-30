const assert = require("node:assert/strict");
(async () => {
  const {loadOffset, storeOffset, stamp} = await import("../frontend/js/lyrics/offset.js");
  let data = '{"local_7":-0.5}';
  global.localStorage = {getItem: () => data, setItem: (_, value) => { data = value; }};
  assert.equal(loadOffset({id:"local_7"}), -.5);
  for (const track of [{id:0}, {file_path:"demo.wav"}, {source:"test",raw_id:2}]) {
    assert.equal(storeOffset(track,.1), true);
    assert.equal(loadOffset({...track}), .1);
    assert.equal(loadOffset({id:"local_7"}), -.5);
    assert.equal(storeOffset(track,0), true);
    assert.equal(loadOffset(track), 0);
  }
  assert.equal(stamp(59.99), "1:00.0");
  assert.equal(stamp(-.1), "0:00.0");
  localStorage.setItem = () => { throw Error("quota"); };
  assert.equal(storeOffset({id:"local_7"},.5), false);
  assert.equal(loadOffset({id:"local_7"}), -.5);
  console.log("Lyric offset tests passed");
})();
