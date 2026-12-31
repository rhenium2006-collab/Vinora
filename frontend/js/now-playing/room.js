import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { setupHardware } from "./hardware.js";
import { setupLighting } from "./lighting.js";
import { watchMeters, cdSpectrum } from "./meters.js";
import { bindKnob } from "./knob.js";
import { $, audio, state } from "../core/state.js";
import { el, formatTime, showToast } from "../core/ui.js";
import { SVG_NOTE, SVG_PLAY, SVG_PAUSE, SVG_SPINNER } from "../core/icons.js";
import { startSpectrum, stopSpectrum } from "./visualizer.js";
import { syncActiveLyric } from "../lyrics/sync.js";

const rooms = [
  ["classic", "频谱", "封面与实时声场"],
  ["vinyl", "黑胶", "拖动唱片打碟 · 拨动唱臂播放或暂停"],
  ["tape", "磁带", "点击取出磁带，拖入另一盘播放"],
  ["cd","CD","点击托盘开合，拖入光盘播放"],
  ["radio", "电台", "滚动刻度调谐 · 按住 Shift 微调"],
];
const overlay = $("now-playing-overlay");
const face = $("machine-face");
const seek = $("room-seek");
watchMeters(overlay,()=>model?.paint());
let current = "classic";
let stored = false;
let model, generation = 0;

overlay.addEventListener("tape-paint",()=>model?.paint());
const hardware = setupHardware(overlay, () => model?.paint());
const lighting = setupLighting(overlay, () => model?.paint());

async function showModel(key, request) {
  try {
    const { mountModel } = await import("./models.js");
    if (request !== generation) return;
    model = mountModel(face, key, () => ({
      playing: face.classList.contains("engaged"),
      light: lighting,
      spectrum: cdSpectrum,
      options: hardware.options,
      track: state.currentTrack,
      slot: Math.max(0,state.currentIndex),
      volume: audio.volume,
      progress: Number(face.style.getPropertyValue("--progress")) || 0,
    }), seconds => { previewTime = seconds; syncTime(); });
    syncSwitch();
    model.present();
  } catch (error) {
    console.warn("3D unavailable. Using the CSS player.", error);
  }
}

function machineMarkup(key) {
  const dial = `<label class="room-volume">
    <span class="room-knob"></span><input type="range" min="0" max="100" step="1" aria-label="${uiText("音量")}">
    <span class="vol-legend">VOL <output></output></span></label>`;
  const skip = (kind, label) => `<button type="button" data-key="${kind}" aria-label="${label}">${$("btn-"+kind).innerHTML}</button>`;
  const keys = `<div class="deck-keys">${skip("prev",uiText("上一首"))}<button type="button" data-key="play"><span class="deck-icon"></span></button>${skip("next",uiText("下一首"))}</div>`;
  const screws = '<i class="screw"></i>'.repeat(4);
  if(key==="cd")return '<div class="extra-device">'+keys+dial+'</div>';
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
      <button type="button" class="fallback-eject" aria-label="${uiText("开合磁带仓")}">⏏</button><div class="tape-grille"></div>${keys}${dial}</div>`,
    radio: `<div class="radio-case"><div class="radio-panel">
      <div class="speaker-grille"><div class="radio-brand">Vinora<span>STEREO</span></div></div>
      <div class="tuner"><div class="station"><i class="deck-led"></i> ON AIR <b>FM</b></div>
        <div class="radio-title"></div>
        <div class="tuning-glass"><div class="tuning-labels"><span>88</span><span>92</span><span>96</span><span>100</span><span>104</span><span>108</span></div>
          <div class="tuning-ruler"></div><i class="needle"></i>
          <input class="radio-seek" type="range" min="0" max="100" step=".05" aria-label="${uiText("调谐 · 播放进度")}"></div>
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
  bindLabel($("room-artist"), "textContent", () => artistLabel(track) || uiText(track?.source_label || ""));
  for (const node of face.querySelectorAll(".tape-song,.radio-title")) node.textContent = title;
  for (const holder of [$("room-art"), face.querySelector(".disc-image")]) {
    if (!holder || (track?.cover && holder.querySelector("img")?.getAttribute("src")===track.cover)) continue;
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
    target.removeAttribute("title");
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
  model?.paint();
  key.setAttribute("aria-label", playing ? uiText("暂停") : uiText("播放"));
  key.setAttribute("aria-pressed", String(playing));
  const icon = key.querySelector(".deck-icon");
  if (icon) icon.innerHTML = loading ? SVG_SPINNER : playing ? SVG_PAUSE : SVG_PLAY;
}

let previewTime = null;
function syncTime() {
  if (!overlay.dataset.room || overlay.classList.contains("hidden")) return;
  const duration = Number.isFinite(audio.duration) ? audio.duration : state.currentTrack?.duration || 0;
  const pos = previewTime ?? (audio.readyState ? audio.currentTime : (state.restoredTime || 0));
  const ratio = duration ? Math.min(1, pos / duration) : 0;
  $("room-elapsed").textContent = formatTime(pos);
  $("room-total").textContent = formatTime(duration);
  seek.value = String(ratio * 100);
  seek.style.setProperty("--played", ratio * 100 + "%");
  face.style.setProperty("--progress", String(ratio));
  const tuner = face.querySelector(".radio-seek");
  if (tuner) tuner.value = seek.value;
  model?.paint();
}

function syncVolume() {
  const slider = face.querySelector(".room-volume input");
  if (!slider) return;
  slider.value = String(Math.round(audio.volume * 100));
  slider.setAttribute("aria-valuetext", slider.value + "%");
  face.querySelector("output").textContent = slider.value;
  model?.paint();
  face.style.setProperty("--rotation", (audio.volume * 270 - 135) + "deg");
}

function jump(input) {
  if (!Number.isFinite(audio.duration)) return;
  audio.currentTime = audio.duration * Number(input.value) / 100;
  syncTime();
}

$("cd-lyrics").addEventListener("click",()=>{
  const shown=overlay.classList.toggle("cd-lyrics");
  $("cd-lyrics").setAttribute("aria-pressed",String(shown));
  if(shown)requestAnimationFrame(()=>syncActiveLyric(audio.currentTime,true));
});

function setRoom(key, persist = true) {
  const changed=current!==key;
  current = key;
  const physical = key !== "classic";
  $("room-machine").hidden = !physical;
  const motion = $("room-motion").closest("label");
  if (physical) $("display-controls").append(motion);
  else $("btn-np-toggle-queue").before(motion);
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
  if(changed)overlay.dispatchEvent(new Event("show-queue"));
  const transport = key === "tape" ? $("tape-transport") : $("deck-tools");
  transport.prepend($("rewind"), $("deck-side"), $("forward"));
  hardware.change();
  generation++;
  model?.dispose();
  model = null;
  face.innerHTML = machineMarkup(key);
  const ready = physical ? showModel(key, generation) : undefined;
  if (physical) bindKnob(face.querySelector(".room-volume"));
  syncMetadata();
  syncSwitch();
  syncTime();
  syncVolume();
  requestAnimationFrame(() => syncActiveLyric(audio.currentTime, true));
  return ready;
}

let transition, pendingRoom;
function switchRoom(key) {
  if (key === (pendingRoom ?? current)) return;
  const root = document.documentElement;
  transition?.skipTransition();
  pendingRoom = key;
  if (!document.startViewTransition || overlay.classList.contains("hidden") ||
      matchMedia("(prefers-reduced-motion: reduce)").matches) {
    pendingRoom = undefined;
    return setRoom(key);
  }
  root.classList.add("room-switching");
  const next = document.startViewTransition(async () => {
    if (transition !== next || key === current) return;
    await setRoom(key);
    for (const animation of overlay.getAnimations({subtree:true})) {
      if (["room-arrive","tape-slide","room-panel-in"].includes(animation.animationName) ||
          animation.id === "drawer-layout") animation.finish();
    }
  });
  transition = next;
  next.finished.finally(() => {
    if (transition !== next) return;
    transition = pendingRoom = undefined;
    root.classList.remove("room-switching");
  });
}

for (const [key, name, description] of rooms) {
  for (const group of [$("room-settings-options"), $("room-options")]) {
    const button = el("button", {
      type: "button", "data-room-choice": key, "aria-label": () => uiText(name),
      onClick: () => switchRoom(key),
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
  if(event.target.closest(".fallback-eject"))return overlay.dispatchEvent(new Event("cassette-eject"));
  if(event.target.closest(".cassette-door"))return overlay.dispatchEvent(new Event("cassette-lift"));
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
  let key = localStorage.getItem("omni_room");
  if (key === "reel" || key === "hifi") {
    key = key === "reel" ? "tape" : "vinyl";
    localStorage.setItem("omni_room", key);
  }
  if (rooms.some(item => item[0] === key)) { current = key; stored = true; }
} catch {}
setRoom(current, false);

document.addEventListener("vinora-language", () => setRoom(current, false));
