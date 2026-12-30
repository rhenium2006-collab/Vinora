export const DEFAULTS = {
  coverMode: "card", blur: 70, brightness: 32, tint: "auto", motion: true,
  specMode: "sphere", specAlpha: 55, specAmp: 1.5, specContrast: 55, rotSpeed: 1.0,
  specColor: "auto", specCustomHex: "#38bdf8", specGlow: 60, specThick: 1.0, specDensity: 1.0,
  specAnimType: "fluid", specAnimSpeed: 1.0,
  specPulse: true, specPulseAmp: 1.0, specPulseSpeed: 1.0,
  lyricAnim: "scale", lyricAlign: "left", lyricBlur: "off", lyricGap: "normal",
};
export const MOOD_PRESETS = {
  deepsea: { coverMode: "card", blur: 64, brightness: 22, tint: "blue", motion: true, specMode: "sphere", specAlpha: 76, specAmp: 1.5, specContrast: 60, rotSpeed: 1.0, specColor: "ocean", specCustomHex: "#38bdf8", specGlow: 78, specThick: 1.15, specDensity: 1.2, specAnimType: "fluid", specAnimSpeed: 1.0 },
  cyber:   { coverMode: "card", blur: 64, brightness: 24, tint: "blue", motion: true, specMode: "ring", specAlpha: 74, specAmp: 1.6, specContrast: 75, rotSpeed: 1.0, specColor: "cyan", specCustomHex: "#22d3ee", specGlow: 80, specThick: 1.1, specDensity: 1.0, specAnimType: "elastic", specAnimSpeed: 1.2 },
  galaxy:  { coverMode: "card", blur: 68, brightness: 24, tint: "blue", motion: true, specMode: "galaxy", specAlpha: 76, specAmp: 1.5, specContrast: 65, rotSpeed: 1.0, specColor: "aurora", specCustomHex: "#38bdf8", specGlow: 75, specThick: 1.05, specDensity: 1.1, specAnimType: "fluid", specAnimSpeed: 1.0 },
  vinyl:   { coverMode: "card", blur: 56, brightness: 34, tint: "warm", motion: true, specMode: "wave", specAlpha: 48, specAmp: 1.3, specContrast: 30, rotSpeed: 1.0, specColor: "gold", specCustomHex: "#fbbf24", specGlow: 50, specThick: 1.0, specDensity: 1.0, specAnimType: "chill", specAnimSpeed: 0.8 },
  aurora:  { coverMode: "card", blur: 66, brightness: 24, tint: "emerald", motion: true, specMode: "aurora", specAlpha: 72, specAmp: 1.45, specContrast: 55, rotSpeed: 1.0, specColor: "aurora", specCustomHex: "#34d399", specGlow: 74, specThick: 1.15, specDensity: 1.1, specAnimType: "fluid", specAnimSpeed: 0.9 },
  sunset:  { coverMode: "card", blur: 60, brightness: 26, tint: "warm", motion: true, specMode: "ring", specAlpha: 74, specAmp: 1.4, specContrast: 58, rotSpeed: 1.0, specColor: "sunset", specCustomHex: "#f97316", specGlow: 72, specThick: 1.1, specDensity: 1.0, specAnimType: "chill", specAnimSpeed: 0.85 },
  prism:   { coverMode: "card", blur: 58, brightness: 22, tint: "mono", motion: true, specMode: "galaxy", specAlpha: 78, specAmp: 1.55, specContrast: 68, rotSpeed: 1.0, specColor: "prism", specCustomHex: "#38bdf8", specGlow: 78, specThick: 1.05, specDensity: 1.15, specAnimType: "elastic", specAnimSpeed: 1.15 },
  zen:       { coverMode: "card", blur: 72, brightness: 24, tint: "mono", motion: false, specMode: "bars", specAlpha: 64, specAmp: 1.35, specContrast: 50, rotSpeed: 1.0, specColor: "white", specCustomHex: "#f8fafc", specGlow: 42, specThick: 1.0, specDensity: 1.0, specAnimType: "fluid", specAnimSpeed: 1.0 },
  coverSync: { coverMode: "card", blur: 64, brightness: 26, tint: "auto", motion: true, specMode: "ring", specAlpha: 78, specAmp: 1.5, specContrast: 62, rotSpeed: 1.0, specColor: "cover", specCustomHex: "#38bdf8", specGlow: 76, specThick: 1.15, specDensity: 1.15, specAnimType: "fluid", specAnimSpeed: 1.0 },
};
export let styleCfg = { ...DEFAULTS };
try {
  const raw = localStorage.getItem("omni_np_style");
  if (raw) styleCfg = { ...DEFAULTS, ...JSON.parse(raw) };
} catch {}

export function replaceStyle(next) {
  styleCfg = { ...next };
}
