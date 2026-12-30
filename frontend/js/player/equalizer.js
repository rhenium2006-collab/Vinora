import { bindLabel, uiText } from "../core/i18n.js";
import { state, audio, $ } from "../core/state.js";
import { el, showToast } from "../core/ui.js";
import { apiGet } from "../core/api.js";

export const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_PRESETS = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [6, 5, 4, 2, 0, 0, 0, 0, 1, 2],
  vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
  rock: [5, 4, 2, 0, -1, 0, 2, 4, 5, 5],
  classical: [4, 3, 2, 0, -1, -1, 0, 2, 3, 4],
  electronic: [5, 4, 1, 0, -2, 1, 2, 4, 5, 6],
  acoustics: [2, 1, 0, 0, 1, 2, 3, 4, 5, 4],
};

let audioCtx = null;
let preampNode = null;
let eqFilters = [];
export let analyserNode = null;
let probe;
let compensation = 0;
const hasEQ = () => state.eqEnabled && (state.preampDb !== 0 || state.eqGains.some(g => g !== 0));

function band(ctx, i) {
  const filter = ctx.createBiquadFilter();
  filter.type = i === 0 ? "lowshelf" : i === EQ_FREQS.length - 1 ? "highshelf" : "peaking";
  filter.frequency.value = Math.min(EQ_FREQS[i], ctx.sampleRate * .49);
  filter.Q.value = 1.25;
  return filter;
}

// Measure the cascade, including overlapping bands and both shelves.
// Separate unconnected filters measure target values during live gain ramps.
function headroom() {
  if (!hasEQ()) return 0;
  if (!probe) {
    const nyquist = audioCtx.sampleRate / 2;
    const hz = Float32Array.from({length:513}, (_, i) => i ? 10 * (nyquist / 10) ** (i / 512) : 0);
    hz[512] = nyquist;
    probe = {hz, mag:new Float32Array(513), phase:new Float32Array(513),
      total:new Float32Array(513), filters:EQ_FREQS.map((_, i) => band(audioCtx, i))};
  }
  const {hz, mag, phase, total, filters} = probe;
  total.fill(1);
  filters.forEach((filter, i) => {
    if (!state.eqGains[i]) return;
    filter.gain.value = state.eqGains[i];
    filter.getFrequencyResponse(hz, mag, phase);
    for (let j = 0; j < hz.length; j++) total[j] *= mag[j];
  });
  const peak = state.preampDb + 20 * Math.log10(Math.max(...total));
  return peak > 0 ? peak + 1 : 0;
}

export function ensureAudioGraph(spectrum = false) {
  if (audioCtx) {
    if (audioCtx.state === "suspended" || audioCtx.state === "interrupted") audioCtx.resume();
    return;
  }
  if (!spectrum && !hasEQ()) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  audioCtx = new Ctx({latencyHint:"playback"});
  const srcNode = audioCtx.createMediaElementSource(audio);
  preampNode = audioCtx.createGain();
  eqFilters = EQ_FREQS.map((_, i) => band(audioCtx, i));
  updateGains(true);
  srcNode.connect(preampNode);
  let prev = preampNode;
  for (const f of eqFilters) {
    prev.connect(f);
    prev = f;
  }
  analyserNode = audioCtx.createAnalyser();
  analyserNode.fftSize = 256;
  analyserNode.smoothingTimeConstant = 0.68;
  balance = audioCtx.createStereoPanner();
  prev.connect(balance);
  balance.connect(analyserNode);
  analyserNode.connect(audioCtx.destination);
}

function updateGains(initial) {
  compensation = headroom();
  const db = state.eqEnabled ? state.preampDb - compensation : 0;
  const smooth = (param, value, time) => {
    if (initial) param.value = value;
    else {
      param.cancelScheduledValues(audioCtx.currentTime);
      param.setTargetAtTime(value, audioCtx.currentTime, time);
    }
  };
  const level = 10 ** (db / 20);
  smooth(preampNode.gain, level, level < preampNode.gain.value ? .003 : .035);
  eqFilters.forEach((f, i) => smooth(f.gain, state.eqEnabled ? state.eqGains[i] : 0, .012));
  bindLabel($("eq-headroom"), "textContent", () => compensation
    ? uiText("防削波补偿 −") + compensation.toFixed(1) + uiText(" dB · 实际前级 ") + db.toFixed(1) + " dB"
    : "");
}

function applyAudioDSP() {
  if (!audioCtx) ensureAudioGraph();
  else updateGains(false);
  drawEQCurve();
  document.dispatchEvent(new Event("vinora-eq-change"));
}

function drawEQCurve() {
  const canvas = $("eq-curve-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const padX = 28;
  const padY = 16;
  const plotW = w - padX * 2;
  const plotH = h - padY * 2;

  // Grid lines (+12, +6, 0, -6, -12 dB)
  ctx.font = "10px -apple-system, sans-serif";
  ctx.textAlign = "left";
  for (const db of [12, 6, 0, -6, -12]) {
    const y = padY + ((12 - db) / 24) * plotH;
    ctx.strokeStyle = db === 0 ? "rgba(148, 210, 255, 0.28)" : "rgba(148, 210, 255, 0.09)";
    ctx.lineWidth = db === 0 ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(w - padX, y);
    ctx.stroke();
    ctx.fillStyle = "rgba(143, 164, 190, 0.7)";
    ctx.fillText(`${db > 0 ? "+" : ""}${db}`, 2, y + 3);
  }

  const gains = state.eqEnabled ? state.eqGains : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const preampOffset = state.eqEnabled ? state.preampDb - compensation : 0;
  const pts = gains.map((g, i) => {
    const clamped = Math.max(-12, Math.min(12, g + preampOffset));
    const x = padX + (i / (gains.length - 1)) * plotW;
    const y = padY + ((12 - clamped) / 24) * plotH;
    return { x, y };
  });

  // Smooth curve
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < pts.length - 1; i++) {
    const xc = (pts[i].x + pts[i + 1].x) / 2;
    const yc = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, xc, yc);
  }
  ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);

  // Fill under curve
  const grad = ctx.createLinearGradient(0, padY, 0, h - padY);
  grad.addColorStop(0, "rgba(56, 189, 248, 0.35)");
  grad.addColorStop(1, "rgba(56, 189, 248, 0.02)");
  ctx.strokeStyle = state.eqEnabled ? "#38bdf8" : "#64748b";
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.lineTo(pts[pts.length - 1].x, h - padY);
  ctx.lineTo(pts[0].x, h - padY);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Control dots
  for (const pt of pts) {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = state.eqEnabled ? "#bae6fd" : "#64748b";
    ctx.fill();
  }
}

function renderEQBands() {
  const container = $("eq-bands");

  // Preamp column first
  const preDbText = el("div", {
    className: "eq-db",
    textContent: `${state.preampDb > 0 ? "+" : ""}${state.preampDb} dB`,
  });
  const preSlider = el("input", {
    type: "range",
    min: "-12",
    max: "12",
    step: "0.5",
    value: String(state.preampDb),
    onInput: (e) => {
      state.preampDb = Number(e.target.value);
      preDbText.textContent = `${state.preampDb > 0 ? "+" : ""}${state.preampDb} dB`;
      applyAudioDSP();
    },
  });
  const preampCol = el("div", { className: "eq-band eq-band-preamp" }, [
    preDbText,
    el("div", { className: "eq-slider-wrap" }, [preSlider]),
    el("div", { className: "eq-freq", textContent: () => uiText("前级") }),
  ]);

  const bandCols = EQ_FREQS.map((freq, idx) => {
    const label = freq >= 1000 ? `${freq / 1000}kHz` : `${freq}Hz`;
    const dbText = el("div", {
      className: "eq-db",
      textContent: `${state.eqGains[idx] > 0 ? "+" : ""}${state.eqGains[idx]} dB`,
    });
    const slider = el("input", {
      type: "range",
      min: "-12",
      max: "12",
      step: "0.5",
      value: String(state.eqGains[idx]),
      onInput: (e) => {
        const val = Number(e.target.value);
        state.eqGains[idx] = val;
        dbText.textContent = `${val > 0 ? "+" : ""}${val} dB`;
        applyAudioDSP();
      },
    });
    return el("div", { className: "eq-band" }, [
      dbText,
      el("div", { className: "eq-slider-wrap" }, [slider]),
      el("div", { className: "eq-freq", textContent: label }),
    ]);
  });

  container.replaceChildren(preampCol, ...bandCols);
  drawEQCurve();
}

$("eq-enabled").addEventListener("change", (e) => {
  state.eqEnabled = e.target.checked;
  applyAudioDSP();
  showToast(state.eqEnabled ? uiText("已启用 10 段 DSP 均衡器") : uiText("已切换为直通模式 (Bypass)"));
});

$("eq-preset").addEventListener("change", (e) => {
  const p = EQ_PRESETS[e.target.value] || EQ_PRESETS.flat;
  state.eqGains = [...p];
  applyAudioDSP();
  renderEQBands();
});

$("btn-eq-reset").addEventListener("click", () => {
  $("eq-preset").value = "flat";
  state.preampDb = 0;
  state.eqGains = [...EQ_PRESETS.flat];
  applyAudioDSP();
  renderEQBands();
});

export function switchSettingsPane(paneName) {
  document.querySelectorAll(".sys-nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.settingsPane === paneName);
  });
  document.querySelectorAll(".sys-pane").forEach((p) => {
    p.classList.toggle("active", p.id === `settings-pane-${paneName}`);
  });
  if (paneName === "decoder") {
    refreshDecoderPanel();
  }
}

document.querySelectorAll(".sys-nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchSettingsPane(btn.dataset.settingsPane));
});

export async function refreshDecoderPanel() {
  renderEQBands();
  $("cfg-force-coreaudio").checked = state.forceCoreAudio;
  try {
    const caps = await apiGet("/api/decoder/status");
    bindLabel($("decoder-engine-caps"), "textContent", () => `CoreAudio (afconvert): ${caps.afconvert ? uiText("可用 ✓") : uiText("不可用")} · ` +
      uiText("afinfo 探针: {0} · ", caps.afinfo ? uiText("可用 ✓") : uiText("不可用")) +
      uiText("Web Audio 10段 DSP: {0}", caps.webaudio_eq ? uiText("已就绪 ✓") : uiText("不可用")));
  } catch {}
  if (state.decoderInfo) {
    const d = state.decoderInfo;
    bindLabel($("decoder-track-details"), "textContent", () => uiText("编码格式：{0} · 采样率：{1} kHz · ", d.codec || d.format, (d.sample_rate / 1000).toFixed(1)) +
      uiText("位深：{0}-bit · 声道：{1}ch · 码率：{2} kbps · ", d.bit_depth, d.channels, d.bitrate_kbps) +
      uiText("大小：{0} MB · 解码引擎：{1}", d.size_mb, d.decoder_engine));
  } else if (state.currentTrack) {
    const track = state.currentTrack;
    bindLabel($("decoder-track-details"), "textContent", () => uiText("当前播放：{0} ({1}) · WebKit 流媒体解码", track.title, uiText(track.source_label) || track.source));
  } else {
    bindLabel($("decoder-track-details"), "textContent", () => uiText("尚未播放本地音轨"));
  }
}

$("btn-decoder-pill")?.addEventListener("click", () => {
  if (state.decoderInfo) {
    const d = state.decoderInfo;
    showToast(uiText("解码：{0} · {1}kHz · {2}-bit · {3}", d.codec || d.format, (d.sample_rate / 1000).toFixed(1), d.bit_depth, d.decoder_engine), 3200);
  } else if (state.currentTrack) {
    showToast(uiText("在线流媒体：{0} · WebKit 音频解码", uiText(state.currentTrack.source_label) || state.currentTrack.source));
  } else {
    showToast(uiText("尚未播放音频，可在右上角「设置 → 解码与均衡器」中配置 DSP"));
  }
});
$("cfg-force-coreaudio").addEventListener("change", (e) => {
  state.forceCoreAudio = e.target.checked;
  showToast(state.forceCoreAudio ? uiText("已开启 CoreAudio 无损软解兼容模式") : uiText("已切换为原生直通解码"));
});


let balance;
export function setBalance(value) {
  ensureAudioGraph(true);
  balance?.pan.setTargetAtTime(value,audioCtx.currentTime,.015);
}

export function setDeckBand(index,value) {
  if (!state.eqEnabled) {
    $("eq-enabled").checked=true;
    state.eqEnabled=true;
  }
  state.eqGains[index]=value;
  const band=$("eq-bands").children[index+1];
  if(band){
    band.querySelector("input").value=value;
    band.querySelector(".eq-db").textContent=value+" dB";
  }
  applyAudioDSP();
}
