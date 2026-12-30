import { audio, $, reducedMotion } from "../core/state.js";
import { analyserNode, ensureAudioGraph } from "../player/equalizer.js";
import { styleCfg } from "./presets.js";

const overlay = $("now-playing-overlay");
const coverBox = $("np-cover-box");
const specCanvas = $("np-spectrum-canvas");
const specCtx = specCanvas ? specCanvas.getContext("2d") : null;
let specRaf = 0;
let freqData = null;
let dynFreq = null;
let smoothDyn = null;
let velDyn = null;
let binAvg = null;
let runningPeak = 0.35;
let smoothBass = 0;
let smoothMid = 0;
let lastFrameTs = 0;
let rotPhase = 0;

// Precompute 3D Fibonacci sphere points & orbiting shards for low CPU overhead
const SPHERE_PTS = Array.from({ length: 220 }, (_, i) => {
  const y = 1 - (i / 219) * 2;
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = i * 2.39996323;
  return { x: Math.cos(theta) * r, y, z: Math.sin(theta) * r, size: 1 + (i % 3) * 0.45 };
});
const SHARDS = Array.from({ length: 42 }, (_, i) => ({
  angle: (i / 42) * Math.PI * 2 + (i % 5) * 0.13,
  dist: 1.08 + ((i * 29) % 100) / 140,
  speed: (i % 2 === 0 ? 1 : -1) * (0.1 + (i % 5) * 0.045),
  size: 4.5 + (i % 5) * 2.2,
}));
const DUST_CUBES = Array.from({ length: 140 }, (_, i) => ({
  angle: (i / 140) * Math.PI * 2 + (i % 7) * 0.08,
  rad: 0.86 + ((i * 37) % 100) / 260,
  zOff: ((i * 19) % 24) - 12,
  size: 1.6 + (i % 4) * 0.85,
}));

const TINT_COLORS = {
  auto: "56, 189, 248",
  blue: "56, 189, 248",
  purple: "168, 85, 247",
  warm: "251, 146, 60",
  emerald: "52, 211, 153",
  mono: "226, 232, 240",
};
const SPEC_COLORS = {
  cyan: "34, 211, 238",
  blue: "56, 189, 248",
  purple: "168, 85, 247",
  pink: "244, 114, 182",
  gold: "251, 191, 36",
  white: "248, 250, 252",
};
const SPEC_GRADIENTS = {
  aurora: [[34, 211, 238], [52, 211, 153], [168, 85, 247], [34, 211, 238]],
  cyberpunk: [[244, 114, 182], [168, 85, 247], [34, 211, 238], [244, 114, 182]],
  sunset: [[244, 63, 94], [251, 146, 60], [250, 204, 21], [244, 63, 94]],
  ocean: [[99, 102, 241], [56, 189, 248], [45, 212, 191], [99, 102, 241]],
  prism: [[56, 189, 248], [168, 85, 247], [244, 114, 182], [251, 191, 36], [56, 189, 248]],
  cover: [[56, 189, 248], [168, 85, 247], [244, 114, 182], [56, 189, 248]],
};
let lastCoverPaletteSrc = "";
const coverSampleCanvas = document.createElement("canvas");
coverSampleCanvas.width = 20;
coverSampleCanvas.height = 20;
const coverSampleCtx = coverSampleCanvas.getContext("2d", { willReadFrequently: true });
export function syncNpVisualAccent() {
  if (!overlay) return;
  const sc = styleCfg.specColor || "auto";
  const pal = SPEC_GRADIENTS[sc] || null;
  if (pal && pal.length >= 2) {
    const c0 = `rgb(${pal[0][0]}, ${pal[0][1]}, ${pal[0][2]})`;
    const c1 = `rgb(${pal[1][0]}, ${pal[1][1]}, ${pal[1][2]})`;
    overlay.style.setProperty("--np-accent", c0);
    overlay.style.setProperty("--np-accent-grad", `linear-gradient(90deg, ${c0}, ${c1})`);
  } else {
    const rgb = sc === "custom"
      ? hexToRgbStr(styleCfg.specCustomHex)
      : sc === "auto"
        ? (TINT_COLORS[styleCfg.tint] || TINT_COLORS.auto)
        : (SPEC_COLORS[sc] || TINT_COLORS.auto);
    overlay.style.setProperty("--np-accent", `rgb(${rgb})`);
    overlay.style.setProperty("--np-accent-grad", `linear-gradient(90deg, rgba(${rgb}, 0.78), rgb(${rgb}))`);
  }
}
function updateCoverPalette(imgEl) {
  if (!imgEl || !imgEl.src) return;
  if (imgEl.src === lastCoverPaletteSrc) return;
  if (!imgEl.complete || !imgEl.naturalWidth || !coverSampleCtx) return;
  lastCoverPaletteSrc = imgEl.src;
  try {
    coverSampleCtx.clearRect(0, 0, 20, 20);
    coverSampleCtx.drawImage(imgEl, 0, 0, 20, 20);
    const data = coverSampleCtx.getImageData(0, 0, 20, 20).data;
    const buckets = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    let fallbackR = 0, fallbackG = 0, fallbackB = 0, fallbackCnt = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const max = Math.max(r, g, b) / 255;
      const min = Math.min(r, g, b) / 255;
      const lum = (max + min) * 0.5;
      const d = max - min;
      fallbackR += r; fallbackG += g; fallbackB += b; fallbackCnt++;
      if (lum < 0.08 || lum > 0.94 || d < 0.08) continue;
      const sat = d / (1 - Math.abs(2 * lum - 1));
      let h = 0;
      if (max === r / 255) h = ((g - b) / 255 / d + (g < b ? 6 : 0)) / 6;
      else if (max === g / 255) h = ((b - r) / 255 / d + 2) / 6;
      else h = ((r - g) / 255 / d + 4) / 6;
      const bin = Math.min(11, Math.max(0, Math.floor(h * 12)));
      const weight = sat * (1.2 - Math.abs(lum - 0.52));
      buckets[bin].w += weight;
      buckets[bin].r += r * weight;
      buckets[bin].g += g * weight;
      buckets[bin].b += b * weight;
    }
    const picked = buckets
      .filter((bk) => bk.w > 0.05)
      .sort((a, b) => b.w - a.w)
      .slice(0, 3)
      .map((bk) => {
        let r = bk.r / bk.w, g = bk.g / bk.w, b = bk.b / bk.w;
        const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (l < 0.42 && l > 0.01) {
          const boost = 0.48 / l;
          r = Math.min(255, r * boost);
          g = Math.min(255, g * boost);
          b = Math.min(255, b * boost);
        }
        return [Math.round(r), Math.round(g), Math.round(b)];
      });
    if (picked.length === 1) picked.push([Math.min(255, picked[0][0] + 45), Math.min(255, picked[0][1] + 45), Math.min(255, picked[0][2] + 45)]);
    if (picked.length === 2) picked.push([Math.round((picked[0][0] + picked[1][0]) * 0.5), Math.round((picked[0][1] + picked[1][1]) * 0.5), Math.round((picked[0][2] + picked[1][2]) * 0.5)]);
    if (picked.length >= 3) {
      SPEC_GRADIENTS.cover = [picked[0], picked[1], picked[2], picked[0]];
    } else if (fallbackCnt > 0) {
      const c = [Math.min(255, Math.round((fallbackR / fallbackCnt) * 1.25)), Math.min(255, Math.round((fallbackG / fallbackCnt) * 1.25)), Math.min(255, Math.round((fallbackB / fallbackCnt) * 1.25))];
      SPEC_GRADIENTS.cover = [c, [Math.min(255, c[0] + 40), Math.min(255, c[1] + 40), Math.min(255, c[2] + 40)], c];
    }
    if ((styleCfg.specColor || "auto") === "cover") syncNpVisualAccent();
  } catch {
    // Remote image without CORS headers: keep previous/default palette
  }
}
function hexToRgbStr(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
  return m ? `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}` : "56, 189, 248";
}
function samplePaletteRgb(stops, u) {
  const norm = ((u % 1) + 1) % 1;
  const scaled = norm * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const f = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `${r}, ${g}, ${bl}`;
}

export function stopSpectrum() {
  if (specRaf) {
    cancelAnimationFrame(specRaf);
    specRaf = 0;
  }
  if (specCtx && specCanvas) {
    specCtx.clearRect(0, 0, specCanvas.width, specCanvas.height);
  }
}

function renderSpectrumFrame(ts = 0) {
  if (!specCtx || !specCanvas || overlay.classList.contains("hidden") || styleCfg.specMode === "off") {
    stopSpectrum();
    return;
  }
  const dpr = window.devicePixelRatio || 1;
  const w = specCanvas.clientWidth;
  const h = specCanvas.clientHeight;
  if (w > 0 && h > 0 && (specCanvas.width !== Math.round(w * dpr) || specCanvas.height !== Math.round(h * dpr))) {
    specCanvas.width = Math.round(w * dpr);
    specCanvas.height = Math.round(h * dpr);
  }
  specCtx.save();
  specCtx.scale(dpr, dpr);
  specCtx.clearRect(0, 0, w, h);

  const bins = 48;
  if (!freqData || freqData.length !== bins) freqData = new Uint8Array(bins);
  if (!dynFreq || dynFreq.length !== bins) dynFreq = new Float32Array(bins);
  if (!smoothDyn || smoothDyn.length !== bins) smoothDyn = new Float32Array(bins);
  if (!velDyn || velDyn.length !== bins) velDyn = new Float32Array(bins);
  if (!binAvg || binAvg.length !== bins) binAvg = new Float32Array(bins);
  if (analyserNode && !audio.paused) {
    const rawBins = new Uint8Array(analyserNode.frequencyBinCount);
    analyserNode.getByteFrequencyData(rawBins);
    const maxBin = Math.min(rawBins.length - 1, 92);
    for (let i = 0; i < bins; i++) {
      // Logarithmic frequency mapping so bass/mids/highs distribute evenly around the full circle
      const tPos = i / (bins - 1);
      const fIdx = Math.floor(Math.pow(tPos, 1.55) * maxBin);
      freqData[i] = rawBins[Math.min(maxBin, fIdx)];
    }
  } else {
    for (let i = 0; i < bins; i++) freqData[i] = Math.max(0, freqData[i] - 5);
  }

  const animSpd = Math.max(0.3, Math.min(2.5, styleCfg.specAnimSpeed ?? 1.0));
  const animType = styleCfg.specAnimType || "fluid";
  const t = ts * 0.001 * animSpd;
  const dt = lastFrameTs ? Math.min(0.05, Math.max(0.001, (ts - lastFrameTs) * 0.001)) : 0.016;
  lastFrameTs = ts;
  const rotSpd = styleCfg.rotSpeed ?? 1.0;
  rotPhase += dt * rotSpd;

  // Strong per-bin moving-baseline subtraction so sustained bass never stays permanently inflated
  const ampMult = styleCfg.specAmp ?? 1.5;
  const weighted = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    const eqWeight = 0.55 + (i / bins) * 1.15;
    const v = (freqData[i] / 255) * eqWeight;
    binAvg[i] = binAvg[i] * 0.86 + v * 0.14;
    weighted[i] = Math.max(0, v - binAvg[i] * 0.82) + v * 0.15;
  }

  const contrastRatio = (styleCfg.specContrast ?? 55) / 100; // 0 = smooth waves, 1 = sharp local peaks only
  const promArr = new Float32Array(bins);
  let frameMax = 0.05;
  for (let i = 0; i < bins; i++) {
    let nbSum = 0;
    let nbCnt = 0;
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const j = i + k;
      if (j >= 0 && j < bins) {
        nbSum += weighted[j];
        nbCnt++;
      }
    }
    const localMean = nbCnt ? nbSum / nbCnt : 0;
    const pureProm = Math.max(0, weighted[i] - localMean * (0.75 + contrastRatio * 0.35));
    const val = pureProm * contrastRatio + weighted[i] * (1 - contrastRatio);
    promArr[i] = val;
    if (val > frameMax) frameMax = val;
  }

  runningPeak = Math.max(frameMax, runningPeak * 0.988, 0.1);
  const smoothMix = Math.max(0, 1 - contrastRatio * 1.1);
  const rateMap = {
    fluid:   { atk: 20, dec: 7.5 },
    crisp:   { atk: 36, dec: 18 },
    chill:   { atk: 9,  dec: 3.5 },
    elastic: { atk: 24, dec: 9 },
  };
  const rates = rateMap[animType] || rateMap.fluid;
  const attackLerp = Math.min(1, dt * rates.atk * animSpd);
  const decayLerp = Math.min(1, dt * rates.dec * animSpd);
  for (let i = 0; i < bins; i++) {
    const p0 = promArr[Math.max(0, i - 1)];
    const p1 = promArr[i];
    const p2 = promArr[Math.min(bins - 1, i + 1)];
    const sm = (p0 + p1 * 2 + p2) / 4;
    const blended = sm * smoothMix + p1 * (1 - smoothMix);
    const norm = blended / runningPeak;
    const rawTarget = Math.pow(Math.min(1.4, norm), 1.2 + contrastRatio * 0.35) * ampMult;
    const target = 1.55 * Math.tanh(rawTarget / 1.55);
    const prev = smoothDyn[i];
    if (animType === "elastic") {
      // Damped spring physics for bouncy drum-hit overshoot
      const stiffness = 190 * animSpd * animSpd;
      const damping = Math.pow(0.018, dt * animSpd);
      velDyn[i] = (velDyn[i] + (target - prev) * stiffness * dt) * damping;
      smoothDyn[i] = Math.max(0, Math.min(1.85, prev + velDyn[i] * dt));
    } else {
      smoothDyn[i] = prev + (target - prev) * (target > prev ? attackLerp : decayLerp);
    }
    dynFreq[i] = smoothDyn[i];
  }

  const npCoverImg = $("np-cover");
  if (npCoverImg && npCoverImg.src !== lastCoverPaletteSrc) updateCoverPalette(npCoverImg);
  const sc = styleCfg.specColor || "auto";
  const palette = SPEC_GRADIENTS[sc] || null;
  const rgb = sc === "custom"
    ? hexToRgbStr(styleCfg.specCustomHex)
    : sc === "auto"
      ? (TINT_COLORS[styleCfg.tint] || TINT_COLORS.auto)
      : (SPEC_COLORS[sc] || TINT_COLORS.auto);
  const specRgbAt = (u) => palette ? samplePaletteRgb(palette, u + t * 0.04) : rgb;
  const makeLinearSpecGrad = (x0, y0, x1, y1, a) => {
    if (!palette) return `rgba(${rgb}, ${a})`;
    const g = specCtx.createLinearGradient(x0, y0, x1, y1);
    const n = palette.length - 1;
    for (let k = 0; k <= n; k++) {
      g.addColorStop(k / n, `rgba(${samplePaletteRgb(palette, k / n + t * 0.04)}, ${a})`);
    }
    return g;
  };
  const makeRingSpecGrad = (rx, ry, radius, a) => {
    if (!palette) return `rgba(${rgb}, ${a})`;
    if (typeof specCtx.createConicGradient === "function") {
      const g = specCtx.createConicGradient(rotPhase * 0.22 - Math.PI / 2, rx, ry);
      const n = palette.length - 1;
      for (let k = 0; k <= n; k++) {
        g.addColorStop(k / n, `rgba(${palette[k][0]}, ${palette[k][1]}, ${palette[k][2]}, ${a})`);
      }
      return g;
    }
    return makeLinearSpecGrad(rx - radius, ry - radius, rx + radius, ry + radius, a);
  };
  const glowFactor = (styleCfg.specGlow ?? 60) / 100;
  const thick = styleCfg.specThick ?? 1.0;
  const density = Math.max(0.5, Math.min(2.0, styleCfg.specDensity ?? 1.0));
  const sampleDyn = (pos) => {
    const p = Math.max(0, Math.min(1, pos)) * (bins - 1);
    const i0 = Math.floor(p);
    const i1 = Math.min(bins - 1, i0 + 1);
    return dynFreq[i0] * (1 - (p - i0)) + dynFreq[i1] * (p - i0);
  };
  const alpha = Math.max(0.12, Math.min(0.98, ((styleCfg.specAlpha || 55) / 100) * (0.65 + glowFactor * 0.55)));
  const rawBass = Math.min(1.4, (dynFreq[0] + dynFreq[1] + dynFreq[2] + dynFreq[3]) / 4);
  const rawMid = Math.min(1.4, (dynFreq[8] + dynFreq[12] + dynFreq[16] + dynFreq[20]) / 4);
  const pSpd = Math.max(0.2, Math.min(3.0, styleCfg.specPulseSpeed ?? 1.0));
  const bassAtk = Math.min(0.96, attackLerp * pSpd);
  const bassDec = Math.min(0.92, decayLerp * pSpd);
  smoothBass += (rawBass - smoothBass) * (rawBass > smoothBass ? bassAtk : bassDec);
  smoothMid += (rawMid - smoothMid) * (rawMid > smoothMid ? attackLerp : decayLerp);
  const bassAvg = smoothBass;
  const midAvg = smoothMid;
  const pulseMul = styleCfg.specPulse === false ? 0 : (styleCfg.specPulseAmp ?? 1.0);
  const spacerRect = document.querySelector(".np-spectrum-spacer")?.getBoundingClientRect();
  const hasSpacer = Boolean(spacerRect && spacerRect.width >= 100);
  const spacerW = hasSpacer ? spacerRect.width : w;
  const cx = hasSpacer ? (spacerRect.left + spacerRect.width * 0.5) : w * 0.5;
  const cy = h * 0.5;
  const maxZoneR = hasSpacer ? spacerW * 0.34 : Math.min(w, h) * 0.24;

  if (styleCfg.specMode === "sphere") {
    // 3D breathing particle sphere + glowing outer wave contours (surrounds CD/Vinyl when disc mode is active)
    const bassKick = Math.pow(bassAvg, 1.15);
    const isDiscMode = coverBox.classList.contains("orbit-art");
    const discRect = isDiscMode ? coverBox.getBoundingClientRect() : null;
    const surroundDisc = Boolean(discRect && discRect.width >= 80);
    const sCx = surroundDisc ? (discRect.left + discRect.width * 0.5) : cx;
    const sCy = surroundDisc ? (discRect.top + discRect.height * 0.5) : cy;
    const baseR = surroundDisc
      ? (discRect.width * 0.5 + 16 + bassKick * 18 * pulseMul)
      : (Math.min(Math.min(w, h) * 0.24, maxZoneR) + bassKick * Math.min(56, maxZoneR * 0.22) * pulseMul);
    const glow = specCtx.createRadialGradient(sCx, sCy, surroundDisc ? baseR * 0.85 : baseR * 0.15, sCx, sCy, baseR * 1.55);
    glow.addColorStop(0, surroundDisc ? "rgba(0,0,0,0)" : `rgba(${specRgbAt(0.1)}, ${alpha * (0.22 + bassKick * 0.22)})`);
    glow.addColorStop(surroundDisc ? 0.35 : 0.65, `rgba(${specRgbAt(0.55)}, ${alpha * (surroundDisc ? 0.18 + bassKick * 0.14 : 0.08)})`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    specCtx.fillStyle = glow;
    specCtx.beginPath();
    specCtx.arc(sCx, sCy, baseR * 1.55, 0, Math.PI * 2);
    specCtx.fill();

    // Multi-layer smooth undulating contour ribbons (quadratic curves, zero jaggedness)
    for (let layer = 0; layer < 5; layer++) {
      const lr = baseR * (surroundDisc ? (1.0 + layer * 0.055) : (0.9 + layer * 0.045));
      specCtx.strokeStyle = makeRingSpecGrad(sCx, sCy, lr, alpha * (0.68 - layer * 0.11));
      specCtx.lineWidth = (layer === 0 ? 2.4 : 1.15) * thick;
      const segs = 72;
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        const fIdx = Math.floor((i / segs) * bins);
        const fNext = (fIdx + 1) % bins;
        const fPrev = (fIdx - 1 + bins) % bins;
        const smoothF = (dynFreq[fPrev] + dynFreq[fIdx] * 2 + dynFreq[fNext]) / 4;
        const fVal = smoothF;
        const wave = Math.sin(ang * 4 + t * 2.0 + layer * 0.85) * (6 + bassKick * 16) + fVal * (surroundDisc ? 34 : 48);
        const rad = surroundDisc ? Math.max(discRect.width * 0.5 + 8, lr + wave) : (lr + wave);
        pts.push({ x: sCx + Math.cos(ang) * rad, y: sCy + Math.sin(ang) * rad });
      }
      specCtx.beginPath();
      const firstMidX = (pts[segs - 1].x + pts[0].x) / 2;
      const firstMidY = (pts[segs - 1].y + pts[0].y) / 2;
      specCtx.moveTo(firstMidX, firstMidY);
      for (let i = 0; i < segs; i++) {
        const next = pts[(i + 1) % segs];
        specCtx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + next.x) / 2, (pts[i].y + next.y) / 2);
      }
      specCtx.closePath();
      specCtx.stroke();
    }

    // 3D rotating Fibonacci particle cloud with radial beat burst
    const rotY = rotPhase * 0.42;
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const ptStep = density < 0.85 ? 2 : 1;
    const minOrbitR = surroundDisc ? (discRect.width * 0.48) : 0;
    for (let i = 0; i < SPHERE_PTS.length; i += ptStep) {
      const p = SPHERE_PTS[i];
      const rx = p.x * cosY - p.z * sinY;
      const rz = p.x * sinY + p.z * cosY;
      const scale = 1 / (2.35 - rz * 0.68);
      const fBoost = dynFreq[i % bins] * 36;
      const orbitR = surroundDisc ? (baseR * 1.18 + fBoost) : (baseR + fBoost);
      const dx = rx * orbitR * scale * 2.1;
      const dy = p.y * orbitR * scale * 2.1;
      if (surroundDisc && (dx * dx + dy * dy) < (minOrbitR * minOrbitR)) continue;
      const px = sCx + dx;
      const py = sCy + dy;
      const pAlpha = Math.min(1, alpha * (0.28 + (rz + 1) * 0.36 + bassKick * 0.25));
      specCtx.fillStyle = `rgba(${specRgbAt(i / SPHERE_PTS.length)}, ${pAlpha})`;
      specCtx.beginPath();
      specCtx.arc(px, py, p.size * thick * scale * (1.8 + bassKick * 0.8), 0, Math.PI * 2);
      specCtx.fill();
    }

    if (!surroundDisc) {
      // Glowing meridian wave across the standalone sphere
      specCtx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * (0.5 + bassKick * 0.45))})`;
      specCtx.lineWidth = 2;
      specCtx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        const py = sCy + (u - 0.5) * baseR * 1.95;
        const fVal = dynFreq[i % bins];
        const px = sCx + Math.sin(u * Math.PI * 3 + t * 2.8) * (20 + fVal * 56) * Math.sin(u * Math.PI);
        if (i === 0) specCtx.moveTo(px, py);
        else specCtx.lineTo(px, py);
      }
      specCtx.stroke();
    }

  } else if (styleCfg.specMode === "ring") {
    // Clean Luminous Energy Ring — surrounds CD/Vinyl disc when disc mode is active
    const bassKick = Math.pow(bassAvg, 1.15);
    const midKick = Math.pow(midAvg, 1.1);
    const isDiscMode = coverBox.classList.contains("orbit-art");
    const discRect = isDiscMode ? coverBox.getBoundingClientRect() : null;
    const surroundDisc = Boolean(discRect && discRect.width >= 80);
    const ringCx = surroundDisc ? (discRect.left + discRect.width * 0.5) : cx;
    const ringCy = surroundDisc ? (discRect.top + discRect.height * 0.5) : cy;
    const r = surroundDisc
      ? (discRect.width * 0.5 + 14 + bassKick * 16 * pulseMul)
      : (Math.min(Math.min(w, h) * 0.22, maxZoneR) + bassKick * Math.min(34, maxZoneR * 0.16) * pulseMul);
    const segs = Math.max(48, Math.round(96 * density));

    // Subtle clean outer ambient halo (clear center, no muddy inner beams)
    const halo = specCtx.createRadialGradient(ringCx, ringCy, r * 0.85, ringCx, ringCy, r * 1.55);
    halo.addColorStop(0, "rgba(0,0,0,0)");
    halo.addColorStop(0.35, `rgba(${specRgbAt(0.2)}, ${alpha * (0.14 + bassKick * 0.16)})`);
    halo.addColorStop(1, "rgba(0,0,0,0)");
    specCtx.fillStyle = halo;
    specCtx.beginPath();
    specCtx.arc(ringCx, ringCy, r * 1.55, 0, Math.PI * 2);
    specCtx.fill();

    // Single continuous 360° spectrum with smooth seam blend at 12 o'clock
    const rawRing = new Float32Array(segs);
    for (let i = 0; i < segs; i++) {
      const fPos = (i / segs) * (bins - 1);
      const i0 = Math.floor(fPos);
      const i1 = Math.min(bins - 1, i0 + 1);
      const frac = fPos - i0;
      rawRing[i] = dynFreq[i0] * (1 - frac) + dynFreq[i1] * frac;
    }
    const seam = 8;
    const seamAvg = (rawRing[0] + rawRing[segs - 1]) * 0.5;
    for (let k = 0; k < seam; k++) {
      const w0 = (k + 1) / (seam + 1);
      rawRing[k] = rawRing[k] * w0 + seamAvg * (1 - w0);
      rawRing[segs - 1 - k] = rawRing[segs - 1 - k] * w0 + seamAvg * (1 - w0);
    }

    const outerPts = [];
    const innerPts = [];
    for (let i = 0; i < segs; i++) {
      const val = rawRing[i];
      const amp = 2 + val * (surroundDisc ? 46 : Math.min(66, maxZoneR * 0.36)) + bassKick * 8;
      const ang = (i / segs) * Math.PI * 2 - Math.PI / 2 + rotPhase * 0.22;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      outerPts.push({ x: ringCx + c * (r + amp), y: ringCy + s * (r + amp) });
      innerPts.push({ x: ringCx + c * Math.max(18, r - amp * 0.22), y: ringCy + s * Math.max(18, r - amp * 0.22) });
    }

    const drawPolyLoop = (pts, strokeStyle, lw) => {
      specCtx.strokeStyle = strokeStyle;
      specCtx.lineWidth = lw;
      specCtx.lineJoin = "round";
      specCtx.beginPath();
      specCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < segs; i++) {
        specCtx.lineTo(pts[i].x, pts[i].y);
      }
      specCtx.closePath();
      specCtx.stroke();
    };

    specCtx.save();
    specCtx.globalCompositeOperation = "lighter";

    // Soft translucent ring ribbon between baseline and outer contour (evenodd keeps center clear)
    specCtx.fillStyle = makeRingSpecGrad(ringCx, ringCy, r, alpha * 0.14);
    specCtx.beginPath();
    specCtx.moveTo(outerPts[0].x, outerPts[0].y);
    for (let i = 1; i < segs; i++) specCtx.lineTo(outerPts[i].x, outerPts[i].y);
    specCtx.closePath();
    specCtx.moveTo(ringCx + r, ringCy);
    specCtx.arc(ringCx, ringCy, Math.max(12, r - 2), 0, Math.PI * 2, true);
    specCtx.fill("evenodd");

    // Crisp outward radial equalizer ticks
    const barCount = Math.max(48, Math.round(72 * density));
    specCtx.lineCap = "round";
    specCtx.lineWidth = Math.max(1.5, 2.2 * thick);
    for (let i = 0; i < barCount; i++) {
      const u = i / barCount;
      const val = sampleDyn(u);
      const barLen = 3 + val * (surroundDisc ? 34 : Math.min(44, maxZoneR * 0.28)) + bassKick * 6;
      const ang = u * Math.PI * 2 - Math.PI / 2 + rotPhase * 0.22;
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      specCtx.strokeStyle = `rgba(${specRgbAt(u)}, ${Math.min(0.9, alpha * (0.28 + val * 0.58))})`;
      specCtx.beginPath();
      specCtx.moveTo(ringCx + c * (r + 2), ringCy + s * (r + 2));
      specCtx.lineTo(ringCx + c * (r + 2 + barLen), ringCy + s * (r + 2 + barLen));
      specCtx.stroke();
    }

    // Outer luminous wave + white core + inner echo ring
    specCtx.shadowColor = `rgba(${specRgbAt(0.25)}, ${Math.min(1, alpha * 0.75)})`;
    specCtx.shadowBlur = (8 + bassKick * 14) * (0.2 + glowFactor * 1.1);
    drawPolyLoop(outerPts, makeRingSpecGrad(ringCx, ringCy, r, Math.min(1, alpha * 0.92)), 2.2 * thick);
    specCtx.shadowBlur = 0;
    drawPolyLoop(outerPts, `rgba(255, 255, 255, ${Math.min(0.85, alpha * (0.35 + glowFactor * 0.35))})`, 0.95 * thick);
    drawPolyLoop(innerPts, makeRingSpecGrad(ringCx, ringCy, r, alpha * 0.38), 1.15 * thick);

    // Subtle rotating outer orbital arcs
    specCtx.lineWidth = 1.1 * thick;
    for (let k = 0; k < 3; k++) {
      const arcStart = rotPhase * -0.35 + (k * Math.PI * 2) / 3;
      specCtx.strokeStyle = `rgba(${specRgbAt(k / 3)}, ${alpha * 0.28})`;
      specCtx.beginPath();
      specCtx.arc(ringCx, ringCy, r * 1.24 + bassKick * 10, arcStart, arcStart + 0.55);
      specCtx.stroke();
    }
    specCtx.restore();

    // Clean orbiting light particles
    for (let i = 0; i < SHARDS.length; i += 2) {
      const s = SHARDS[i];
      const shardRgb = specRgbAt(i / SHARDS.length);
      const ang = s.angle + rotPhase * s.speed * 1.2;
      const dist = r * s.dist + midKick * 36 + bassKick * 20;
      const sx = ringCx + Math.cos(ang) * dist;
      const sy = ringCy + Math.sin(ang) * dist;
      specCtx.fillStyle = `rgba(${shardRgb}, ${Math.min(0.85, alpha * 0.6)})`;
      specCtx.beginPath();
      specCtx.arc(sx, sy, Math.max(1.3, s.size * 0.26 * thick), 0, Math.PI * 2);
      specCtx.fill();
    }

  } else if (styleCfg.specMode === "aurora") {
    // Multi-layer AE Aurora / Glowing Audio Ribbon Waves
    const baseY = h * 0.68;
    for (let layer = 0; layer < 4; layer++) {
      const ampScale = (1 - layer * 0.18) * (h * 0.24);
      const yOff = baseY + layer * 16;
      const grad = palette
        ? makeLinearSpecGrad(0, yOff, w, yOff, alpha * (0.28 - layer * 0.05))
        : (() => {
            const g = specCtx.createLinearGradient(0, yOff - ampScale, 0, h);
            g.addColorStop(0, `rgba(${rgb}, ${alpha * (0.42 - layer * 0.08)})`);
            g.addColorStop(1, `rgba(${rgb}, 0)`);
            return g;
          })();
      specCtx.fillStyle = grad;
      specCtx.strokeStyle = makeLinearSpecGrad(0, yOff, w, yOff, Math.min(1, alpha * (0.85 - layer * 0.16)));
      specCtx.lineWidth = (layer === 0 ? 2.2 : 1.3) * thick;
      specCtx.beginPath();
      specCtx.moveTo(0, h);
      const stepCount = Math.max(18, Math.round(bins * density));
      const pts = [];
      for (let i = 0; i < stepCount; i++) {
        const x = (i / (stepCount - 1)) * w;
        const pos = ((i / (stepCount - 1)) + layer * 0.08) % 1;
        const v = sampleDyn(pos);
        const sway = Math.sin(i * 0.35 + t * (1.4 + layer * 0.3) + layer) * 14;
        pts.push({ x, y: yOff - v * ampScale + sway });
      }
      specCtx.lineTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        specCtx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      specCtx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      specCtx.lineTo(w, h);
      specCtx.closePath();
      specCtx.fill();
      specCtx.stroke();
    }

  } else if (styleCfg.specMode === "galaxy") {
    // Dense 96-pillar 3D Tilted Ring Matrix — surrounds 3D-tilted CD/Vinyl disc when disc mode is active
    const isDiscMode = coverBox.classList.contains("orbit-art");
    const discRect = isDiscMode ? coverBox.getBoundingClientRect() : null;
    const surroundDisc = Boolean(discRect && discRect.width >= 80);
    const gcx = surroundDisc ? (discRect.left + discRect.width * 0.5) : cx;
    const gcy = surroundDisc ? (discRect.top + discRect.height * 0.5) : (h * 0.54);
    const maxRxLeft = Math.max(80, gcx - 24);
    const rx = surroundDisc
      ? Math.min(discRect.width * 0.62, maxRxLeft)
      : Math.min(Math.min(w, h) * 0.34, hasSpacer ? spacerW * 0.42 : w * 0.34);
    const ry = surroundDisc ? Math.max(discRect.height * 0.62, rx * 0.34) : (rx * 0.34);

    // Keep distant particles behind the tilted artwork.
    if(surroundDisc){
      specCtx.save();
      specCtx.beginPath();
      specCtx.rect(0,0,w,h);
      specCtx.ellipse(gcx,gcy,discRect.width*.48,discRect.height*.49,0,0,Math.PI*2);
      specCtx.clip("evenodd");
    }
    // Dense ring particle floor spray
    for (let i = 0; i < DUST_CUBES.length; i++) {
      const dc = DUST_CUBES[i];
      const ang = dc.angle + rotPhase * 0.18;
      const dx = gcx + Math.cos(ang) * rx * dc.rad;
      const dy = gcy + Math.sin(ang) * ry * dc.rad + dc.zOff * 0.4;
      const pulse = alpha * (0.2 + (freqData[i % bins] / 255) * 0.55);
      specCtx.fillStyle = `rgba(${specRgbAt(dc.angle / (Math.PI * 2))}, ${pulse})`;
      specCtx.fillRect(dx, dy, dc.size, dc.size);
    }

    if(surroundDisc)specCtx.restore();
    // Dense 3D Tilted Ring Matrix + Glowing Particle Ring Floor
    const ringCount = Math.max(40, Math.round(96 * density));
    const rawGal = new Float32Array(ringCount);
    for (let i = 0; i < ringCount; i++) {
      rawGal[i] = sampleDyn(i / ringCount);
    }
    const ringItems = [];
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + rotPhase * 0.35;
      const sm = (rawGal[(i - 2 + ringCount) % ringCount] + rawGal[(i - 1 + ringCount) % ringCount] * 2 + rawGal[i] * 3 + rawGal[(i + 1) % ringCount] * 2 + rawGal[(i + 2) % ringCount]) / 9;
      const val = sm * (1 - contrastRatio * 0.75) + rawGal[i] * (contrastRatio * 0.75);
      ringItems.push({
        depth: Math.sin(ang),
        u: i / ringCount,
        x: gcx + Math.cos(ang) * rx,
        y: gcy + Math.sin(ang) * ry,
        val,
      });
    }
    ringItems.sort((a, b) => a.depth - b.depth);

    specCtx.save();
    specCtx.shadowColor = `rgba(${specRgbAt(0.2)}, ${Math.min(1, alpha * 0.85)})`;
    specCtx.shadowBlur = 10 * (0.3 + glowFactor * 1.2);
    for (const item of ringItems) {
      const depthScale = 0.72 + (item.depth + 1) * 0.24;
      const pillarH = (7 + item.val * 92) * depthScale;
      const pw = 5.5 * depthScale * thick;
      const a = Math.min(1, alpha * (0.35 + (item.depth + 1) * 0.36));
      specCtx.fillStyle = `rgba(${specRgbAt(item.u)}, ${a})`;
      specCtx.fillRect(item.x - pw / 2, item.y - pillarH, pw, pillarH);
      specCtx.fillStyle = `rgba(255, 255, 255, ${a * 0.8})`;
      specCtx.fillRect(item.x - pw / 2, item.y - pillarH, pw, 2.5);
    }
    specCtx.restore();

  } else if (styleCfg.specMode === "bars") {
    const barCount = Math.max(18, Math.round(bins * density));
    const maxH = h * 0.34;
    const gap = w / barCount;
    const barW = Math.max(2.5, gap * 0.54 * thick);
    for (let i = 0; i < barCount; i++) {
      const val = sampleDyn(i / Math.max(1, barCount - 1));
      const bh = Math.max(3, val * maxH);
      const x = i * gap + (gap - barW) / 2;
      const y = h - bh;
      const barRgb = specRgbAt(i / Math.max(1, barCount - 1));
      const grad = specCtx.createLinearGradient(0, h, 0, y);
      grad.addColorStop(0, `rgba(${barRgb}, ${alpha * 0.22})`);
      grad.addColorStop(1, `rgba(${barRgb}, ${alpha * 0.92})`);
      specCtx.fillStyle = grad;
      specCtx.beginPath();
      specCtx.roundRect ? specCtx.roundRect(x, y, barW, bh, 4) : specCtx.rect(x, y, barW, bh);
      specCtx.fill();
      specCtx.fillStyle = `rgba(255, 255, 255, ${alpha * (0.45 + glowFactor * 0.5)})`;
      specCtx.fillRect(x, y - 4, barW, 2);
    }

  } else if (styleCfg.specMode === "wave") {
    const stepCount = Math.max(18, Math.round(bins * density));
    const maxH = h * 0.32;
    const grad = palette
      ? makeLinearSpecGrad(0, h - maxH, w, h, alpha * 0.28)
      : (() => {
          const g = specCtx.createLinearGradient(0, h - maxH, 0, h);
          g.addColorStop(0, `rgba(${rgb}, ${alpha * 0.52})`);
          g.addColorStop(1, `rgba(${rgb}, 0.02)`);
          return g;
        })();
    specCtx.save();
    specCtx.fillStyle = grad;
    specCtx.strokeStyle = makeLinearSpecGrad(0, h - maxH, w, h, Math.min(1, alpha + 0.18));
    specCtx.lineWidth = 2.2 * thick;
    if (glowFactor > 0.05) {
      specCtx.shadowColor = `rgba(${specRgbAt(0.3)}, ${Math.min(1, alpha * 0.85)})`;
      specCtx.shadowBlur = 12 * glowFactor;
    }
    specCtx.beginPath();
    specCtx.moveTo(0, h);
    for (let i = 0; i < stepCount; i++) {
      const x = (i / (stepCount - 1)) * w;
      const y = h - sampleDyn(i / (stepCount - 1)) * maxH - 10;
      if (i === 0) specCtx.lineTo(x, y);
      else {
        const prevX = ((i - 1) / (stepCount - 1)) * w;
        const prevY = h - sampleDyn((i - 1) / (stepCount - 1)) * maxH - 10;
        specCtx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
      }
    }
    specCtx.lineTo(w, h);
    specCtx.closePath();
    specCtx.fill();
    specCtx.stroke();
    specCtx.restore();

  } else if (styleCfg.specMode === "mirror") {
    const barCount = Math.max(18, Math.round(bins * density));
    const maxH = h * 0.34;
    const midY = h * 0.56;
    const gap = w / barCount;
    const barW = Math.max(2.5, gap * 0.5 * thick);
    for (let i = 0; i < barCount; i++) {
      const val = sampleDyn(i / Math.max(1, barCount - 1));
      const bh = Math.max(4, val * maxH * 0.85);
      const x = i * gap + (gap - barW) / 2;
      specCtx.fillStyle = `rgba(${specRgbAt(i / Math.max(1, barCount - 1))}, ${alpha * 0.65})`;
      specCtx.beginPath();
      specCtx.roundRect ? specCtx.roundRect(x, midY - bh / 2, barW, bh, 4) : specCtx.rect(x, midY - bh / 2, barW, bh);
      specCtx.fill();
    }
  }

  specCtx.restore();
  const volBars = document.querySelectorAll("#np-vol-bars-box .np-vol-bars span.is-on");
  if (volBars.length) {
    const vScale = Math.max(0.2, Number(audio.volume || 0));
    volBars.forEach((sp, idx) => {
      const f = dynFreq[(idx * 3) % bins] || 0;
      const beat = !audio.paused ? (0.88 + Math.min(0.42, f * 0.48 * vScale)) : 1;
      sp.style.setProperty("--beat", beat.toFixed(3));
    });
  }
  specRaf = requestAnimationFrame(renderSpectrumFrame);
}

export function startSpectrum() {
  if (overlay.dataset.room || reducedMotion.matches || document.hidden || styleCfg.specMode === "off" || overlay.classList.contains("hidden")) {
    stopSpectrum();
    return;
  }
  ensureAudioGraph(true);
  if (!specRaf) specRaf = requestAnimationFrame(renderSpectrumFrame);
}

document.addEventListener("visibilitychange", startSpectrum);
reducedMotion.addEventListener("change", startSpectrum);
