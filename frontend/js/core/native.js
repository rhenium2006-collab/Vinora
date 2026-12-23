// Keep the title bar and sidebar brand draggable without stealing control clicks.
function handleWindowGesture(event) {
  const bridge = window.webkit?.messageHandlers?.omniNative;
  if (!bridge || event.button !== 0) return;
  const target = event.target;
  if (target.closest("button, input, select, textarea, a, .chip, .tab, .nav-item, .playlist-nav-item")) return;
  const region = target.closest(".drag-region, .sidebar");
  if (!region) return;
  if (region.classList.contains("sidebar") && !target.closest(".brand") && event.clientY > 95) return;
  bridge.postMessage({ action: event.type === "mousedown" ? "startDrag" : "toggleFullscreen" });
}

document.addEventListener("mousedown", handleWindowGesture);
document.addEventListener("dblclick", handleWindowGesture);
