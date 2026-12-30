import { uiText } from "../core/i18n.js";
import { $, audio, state, reducedMotion } from "../core/state.js";
import { linePhase } from "./timing.js";

const choices = [...document.querySelectorAll("#np-lyric-anim-pills [data-np-lanim]")];
const modes = new Set(["gilt", "stardust", "tide", "shutter"]);
const selectors = [$("room-motion"), $("room-motion-settings")];
const sample = $("motion-sample");
const segmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
let mode, frame = 0, previewFrame = 0;
let active = [];

for (const control of selectors) {
  for (const button of choices) control.add(new Option(button.textContent, button.dataset.npLanim));
  control.addEventListener("change", () => {
    choices.find(button => button.dataset.npLanim === control.value)?.click();
  });
}

function prepare(node, text) {
  node.textContent = text;
  node.dataset.motion = mode;
  if (reducedMotion.matches || !["stardust", "tide"].includes(mode) || text.length > 180) return;
  const chars = segmenter ? Array.from(segmenter.segment(text), s => s.segment) : Array.from(text);
  const fragment = document.createDocumentFragment();
  // Preserve word boundaries while each grapheme keeps its own animation.
  let word;
  chars.forEach((char, i) => {
    if (/^[\p{Script=Latin}\p{N}’']/u.test(char)) {
      if (!word) {
        word = document.createElement("span");
        word.className = "lyric-word";
        fragment.append(word);
      }
    } else {
      word = null;
      if (/^\s+$/u.test(char)) {
        fragment.append(char);
        return;
      }
    }
    const span = document.createElement("span");
    span.textContent = char;
    span.style.setProperty("--order", String(i / Math.max(1, chars.length - 1)));
    span.style.setProperty("--drift", ((i * 37) % 17 - 8) / 12 + "em");
    span.style.setProperty("--rise", ((i * 23) % 13 - 6) / 7 + "em");
    (word || fragment).append(span);
  });
  node.replaceChildren(fragment);
}

function draw(nodes, phase) {
  for (const node of nodes) {
    node.style.setProperty("--phase", phase.toFixed(4));
    if (mode === "gilt") node.style.setProperty("--shine", (phase * 116 - 8).toFixed(2) + "%");
  }
}

function tick() {
  cancelAnimationFrame(frame);
  if (document.hidden || reducedMotion.matches || !modes.has(mode) || !active.length) return;
  const offset = state.lyricOffset || 0;
  const phase = linePhase(state.lyrics, state.activeLyricIdx, audio.currentTime - offset, audio.duration - offset);
  const visible = active.filter(node => node.getClientRects().length);
  draw(visible, phase);
  if (phase < 1 && !audio.paused && visible.length) {
    frame = requestAnimationFrame(tick);
  }
}

export function focusLyric(nodes = []) {
  for (const node of active) {
    if (!nodes.includes(node)) {
      node.textContent = node.textContent;
      delete node.dataset.motion;
      node.style.removeProperty("--phase");
      node.style.removeProperty("--shine");
    }
  }
  active = nodes;
  for (const node of nodes) {
    if (node.dataset.motion !== mode) prepare(node, node.textContent);
  }
  tick();
}

function preview() {
  cancelAnimationFrame(previewFrame);
  if (document.hidden || reducedMotion.matches || !modes.has(mode) || !sample.getClientRects().length) return;
  draw([sample.firstElementChild], (performance.now() % 3500) / 3500);
  previewFrame = requestAnimationFrame(preview);
}

export function changeMotion(next, force = false) {
  if (!force && mode === next) return;
  mode = next;
  for (const control of selectors) control.value = mode;
  for (const pane of [$("lyrics-scroll"), $("np-lyrics-scroll")]) pane.dataset.motion = mode;
  for (const node of active) prepare(node, node.textContent);
  sample.dataset.motion = mode;
  prepare(sample.firstElementChild, uiText("让星光落在唱片的纹路里"));
  tick();
  preview();
}

new IntersectionObserver(preview).observe(sample);
for (const event of ["playing", "seeked", "pause", "ratechange"]) audio.addEventListener(event, tick);
document.addEventListener("visibilitychange", () => { tick(); preview(); });
reducedMotion.addEventListener("change", () => changeMotion(mode, true));

document.addEventListener("vinora-language", () => {
  for (const control of selectors) {
    choices.forEach((button, index) => { control.options[index].text = button.textContent; });
  }
  changeMotion(mode, true);
});
