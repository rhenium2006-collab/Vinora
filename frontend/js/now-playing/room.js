import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { bindKnob } from "./knob.js";
import { $, audio, state } from "../core/state.js";
import { el, formatTime, showToast } from "../core/ui.js";
import { SVG_NOTE, SVG_PLAY, SVG_PAUSE, SVG_SPINNER } from "../core/icons.js";
import { startSpectrum, stopSpectrum } from "./visualizer.js";
import { syncActiveLyric } from "../lyrics/sync.js";

const rooms = [
  ["classic", "经典频谱", "封面与实时声场"],
  ["vinyl", "胡桃木唱机", "拨动开关 · 唱针落下"],
  ["tape", "银色随身听", "按下琴键 · 磁带转动"],
  ["radio", "暮色电台", "滑动刻度 · 调整进度"],
];
const overlay = $("now-playing-overlay");
const face = $("machine-face");
const seek = $("room-seek");
let current = "classic";
let stored = false;

function machineMarkup(key) {
  const dial = `<label class="room-volume" title="${uiText("外圈旋转 · 中心上下或左右拖动 · 滚轮调节 · 按住 Shift 微调")}">
    <span class="room-knob"></span><input type="range" min="0" max="100" step="1" aria-label="${uiText("音量")}">
    <span class="vol-legend">VOL <output></output></span></label>`;
  const skip = (kind, label) => `<button type="button" data-key="${kind}" aria-label="${label}" title="${label}">${$("btn-"+kind).innerHTML}</button>`;
  const keys = `<div class="deck-keys">${skip("prev",uiText("上一首"))}<button type="button" data-key="play"><span class="deck-icon"></span></button>${skip("next",uiText("下一首"))}</div>`;
  const screws = '<i class="screw"></i>'.repeat(4);
  return {
    vinyl: `<div class="wood-bed">
      <div class="platter"><div class="grooves"><div class="paper-label"><div class="disc-image"></div><i></i></div></div></div>
      <div class="arm-pivot"><div class="arm-wand"><i></i></div></div>
      <div class="plate-name"><b>Vinora</b> MODEL 33</div>
      <div class="deck-keys"><button type="button" data-key="play" class="flip-switch"><i class="deck-icon"></i><span>START / STOP</span></button>
        ${skip("prev",uiText("上一首"))}${skip("next",uiText("下一首"))}</div>
      ${dial}<div class="speed-text">33⅓ &nbsp; • &nbsp; STEREO</div></div>`,
    tape: `<div class="silver-body">
      <div class="deck-heading"><b>VINORA</b><span>STEREO CASSETTE PLAYER &nbsp; / &nbsp; T–80</span><i class="deck-led"></i></div>
      <div class="cassette-door"><div class="cassette">${screws}
        <div class="cassette-label"><strong>A</strong><em class="tape-song"></em><b>90</b></div>
        <div class="tape-window"><div class="reel"><i></i></div><div class="tape-scale">│││││││││││</div><div class="reel"><i></i></div></div>
        <div class="tape-stripe"></div><div class="tape-edge"><i></i><i></i></div>
      </div></div>
      <div class="tape-grille"></div>${keys}${dial}</div>`,
    radio: `<div class="radio-case"><div class="radio-panel">
      <div class="speaker-grille"><div class="radio-brand">Vinora<span>STEREO</span></div></div>
      <div class="tuner"><div class="station"><i class="deck-led"></i> ON AIR <b>FM</b></div>
        <div class="radio-title"></div>
        <div class="tuning-glass"><div class="tuning-labels"><span>88</span><span>92</span><span>96</span><span>100</span><span>104</span><span>108</span></div>
          <div class="tuning-ruler"></div><i class="needle"></i>
          <input class="radio-seek" type="range" min="0" max="100" step=".05" aria-label="${uiText("调谐 · 播放进度")}" title="${uiText("拖动刻度调整进度")}"></div>
        <div class="tuning-caption">TUNING &nbsp; • &nbsp; TRACK POSITION</div>
      </div>${keys}${dial}
    </div></div>`
  }[key] || "";
}

function syncMetadata() {
  if (!overlay.dataset.room) return;
  const track = state.currentTrack;
  overlay.classList.toggle("room-empty", !track);
  const title = track?.title || uiText("选择一首歌");
  $("room-title").textContent = title;
  bindLabel($("room-artist"), "textContent", () => artistLabel(track) || uiText("按播放键开始聆听，或返回曲库选歌"));
  for (const node of face.querySelectorAll(".tape-song,.radio-title")) node.textContent = title;
  for (const holder of [$("room-art"), face.querySelector(".disc-image")]) {
    if (!holder) continue;
    holder.innerHTML = SVG_NOTE;
    if (track?.cover) {
      const img = el("img", { src: track.cover, alt: "", onError: () => img.remove() });
      holder.append(img);
    }
  }
  syncOptions();
}

function syncOptions() {
  for (const id of ["mode", "fav"]) {
    const source = $(id === "mode" ? "btn-mode" : "btn-fav-current");
    const target = $("room-" + id);
    target.innerHTML = source.innerHTML;
    target.title = source.title;
    target.setAttribute("aria-label", source.title);
    target.classList.toggle("active", source.classList.contains("mode-active"));
  }
}

function syncSwitch() {
  const key = face.querySelector('[data-key="play"]');
  if (!key) return;
  const loading = $("btn-play").classList.contains("is-loading");
  const playing = !audio.paused && !audio.ended && !audio.error;
  face.classList.toggle("engaged", playing && !loading);
  face.classList.toggle("buffering", loading);
  bindLabel(key, "title", () => playing ? uiText("暂停") : uiText("播放"));
  key.setAttribute("aria-label", key.title);
  key.setAttribute("aria-pressed", String(playing));
  const icon = key.querySelector(".deck-icon");
  if (icon) icon.innerHTML = loading ? SVG_SPINNER : playing ? SVG_PAUSE : SVG_PLAY;
}

function syncTime() {
  if (!overlay.dataset.room || overlay.classList.contains("hidden")) return;
  const duration = Number.isFinite(audio.duration) ? audio.duration : state.currentTrack?.duration || 0;
  const pos = audio.readyState ? audio.currentTime : (state.restoredTime || 0);
  const ratio = duration ? Math.min(1, pos / duration) : 0;
  $("room-elapsed").textContent = formatTime(pos);
  $("room-total").textContent = formatTime(duration);
  seek.value = String(ratio * 100);
  seek.style.setProperty("--played", ratio * 100 + "%");
  face.style.setProperty("--progress", String(ratio));
  const tuner = face.querySelector(".radio-seek");
  if (tuner) tuner.value = seek.value;
}

function syncVolume() {
  const slider = face.querySelector(".room-volume input");
  if (!slider) return;
  slider.value = String(Math.round(audio.volume * 100));
  slider.setAttribute("aria-valuetext", slider.value + "%");
  face.querySelector("output").textContent = slider.value;
  face.style.setProperty("--rotation", (audio.volume * 270 - 135) + "deg");
}

function jump(input) {
  if (!Number.isFinite(audio.duration)) return;
  audio.currentTime = audio.duration * Number(input.value) / 100;
  syncTime();
}

function setRoom(key, persist = true) {
  current = key;
  const physical = key !== "classic";
  $("room-machine").hidden = !physical;
  if (physical) {
    overlay.dataset.room = key;
    document.documentElement.dataset.room = key;
    stopSpectrum();
  } else {
    delete overlay.dataset.room;
    delete document.documentElement.dataset.room;
    startSpectrum();
  }
  if (persist) {
    stored = true;
    try { localStorage.setItem("omni_room", key); } catch {}
  }
  for (const button of document.querySelectorAll("[data-room-choice]")) {
    button.setAttribute("aria-pressed", String(button.dataset.roomChoice === key));
  }
  face.innerHTML = machineMarkup(key);
  if (physical) bindKnob(face.querySelector(".room-volume"));
  syncMetadata();
  syncSwitch();
  syncTime();
  syncVolume();
  requestAnimationFrame(() => syncActiveLyric(audio.currentTime, true));
}

for (const [key, name, description] of rooms) {
  for (const group of [$("room-settings-options"), $("room-options")]) {
    const button = el("button", {
      type: "button", "data-room-choice": key, title: () => uiText(description),
      onClick: () => setRoom(key),
    }, [el("i", {"aria-hidden":"true"}), el("span", {textContent:() => uiText(name)})]);
    if (group.id === "room-settings-options") button.append(el("small", {textContent:() => uiText(description)}));
    group.append(button);
  }
}
$("open-room").addEventListener("click", () => {
  if (!stored) setRoom("vinyl");
  $("btn-open-now-playing").click();
});
$("room-search").addEventListener("click", () => {
  $("btn-np-close").click();
  $("global-search-input").focus();
});
$("preview-room").addEventListener("click", () => $("btn-open-now-playing").click());
$("btn-open-now-playing").addEventListener("click", () => {
  syncMetadata(); syncTime(); syncSwitch(); syncVolume();
});
$("room-mode").addEventListener("click", () => $("btn-mode").click());
$("room-fav").addEventListener("click", () => $("btn-fav-current").click());
face.addEventListener("click", event => {
  const key = event.target.closest("[data-key]")?.dataset.key;
  if (!key) return;
  if (key !== "play" && !state.queue.length) return showToast(uiText("请先播放一首歌曲"));
  $("btn-" + key).click();
});
face.addEventListener("input", event => {
  if (event.target.matches(".radio-seek")) return jump(event.target);
  const slider = $("volume-bar");
  slider.value = String(Number(event.target.value) / 100);
  slider.dispatchEvent(new Event("input"));
  syncVolume();
});
seek.addEventListener("input", () => jump(seek));
for (const type of ["timeupdate", "loadedmetadata", "seeked", "durationchange"]) audio.addEventListener(type, syncTime);
for (const type of ["playing","pause","waiting","ended","error"]) audio.addEventListener(type, syncSwitch);
audio.addEventListener("volumechange", syncVolume);
new MutationObserver(syncMetadata).observe($("np-title"), { childList:true });
new MutationObserver(syncSwitch).observe($("btn-play"), { childList:true, attributes:true, attributeFilter:["class"] });
for (const node of [$("btn-mode"), $("btn-fav-current")]) {
  new MutationObserver(syncOptions).observe(node, {childList:true, attributes:true});
}

try {
  const key = localStorage.getItem("omni_room");
  if (rooms.some(item => item[0] === key)) { current = key; stored = true; }
} catch {}
setRoom(current, false);

document.addEventListener("vinora-language", () => setRoom(current, false));
