// Keep the native range for keyboard and assistive technology. Mouse and
// touch gestures start from the current gain, regardless of the grab point.
const clamp = value => Math.max(0, Math.min(100, value));

export function startTurn(x, y, radius, volume) {
  const inner = radius * .46;
  let mode = Math.hypot(x, y) < inner ? "center" : "arc";
  return (nextX, nextY, fine) => {
    if (mode === "center") {
      const dx = Math.abs(nextX - x), dy = Math.abs(nextY - y);
      if (Math.max(dx, dy) < 3) return volume;
      mode = dx > dy ? "horizontal" : "vertical";
    }
    let change = 0;
    if (mode === "arc") {
      // Signed shortest angle across the ±π boundary. Re-anchor after
      // crossing the spindle, where tiny movements would turn into jumps.
      if (Math.hypot(x, y) >= inner && Math.hypot(nextX, nextY) >= inner) {
        const angle = Math.atan2(x * nextY - y * nextX, x * nextX + y * nextY);
        if (Math.abs(angle) < Math.PI / 2 + .001) change = angle * 100 / (1.5 * Math.PI);
      }
    } else {
      change = (mode === "vertical" ? y - nextY : nextX - x) / 1.8;
    }
    x = nextX;
    y = nextY;
    volume = clamp(volume + change * (fine ? .2 : 1));
    return volume;
  };
}

export function bindKnob(dial) {
  const input = dial.querySelector("input");
  function setVolume(value) {
    const rounded = Math.round(clamp(value));
    if (rounded === input.valueAsNumber) return;
    input.valueAsNumber = rounded;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  const restoreFocusRing = () => dial.classList.remove("pointer-focus");
  input.addEventListener("keydown", restoreFocusRing);
  input.addEventListener("blur", restoreFocusRing);
  let drag;
  dial.addEventListener("pointerdown", e => {
    if (drag || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    const rect = dial.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const turn = startTurn(e.clientX - cx, e.clientY - cy, rect.width / 2, input.valueAsNumber);
    dial.setPointerCapture(e.pointerId);
    drag = { id:e.pointerId, cx, cy, turn };
    dial.classList.add("turning", "pointer-focus");
    input.focus({ preventScroll:true });
  });
  dial.addEventListener("pointermove", e => {
    if (drag?.id !== e.pointerId) return;
    setVolume(drag.turn(e.clientX - drag.cx, e.clientY - drag.cy, e.shiftKey));
  });
  function finish(e) {
    if (e.pointerId !== drag?.id) return;
    drag = null;
    dial.classList.remove("turning");
  }
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    dial.addEventListener(event, finish);
  }
  let remainder = 0, lastWheel = -Infinity;
  dial.addEventListener("wheel", e => {
    if (e.ctrlKey || drag) return;
    const delta = e.deltaY || (e.shiftKey ? e.deltaX : 0);
    if (!delta) return;
    e.preventDefault();
    if (e.timeStamp - lastWheel > 200) remainder = 0;
    lastWheel = e.timeStamp;
    const pixels = delta * (e.deltaMode === 0 ? 1 : 32);
    remainder -= Math.sign(delta) * Math.min(e.shiftKey ? 1 : 3, Math.abs(pixels) / (e.shiftKey ? 80 : 24));
    const steps = Math.trunc(remainder);
    remainder -= steps;
    setVolume(input.valueAsNumber + steps);
  }, { passive:false });
}
