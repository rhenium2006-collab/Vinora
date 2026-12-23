import { uiText } from "../core/i18n.js";
import { changeMotion } from "../lyrics/motion.js";
import { state, $ } from "../core/state.js";
import { openInputDialog, el, showToast } from "../core/ui.js";
import { syncNowPlayingTrackUI } from "./controls.js";
import { styleCfg, DEFAULTS, MOOD_PRESETS, replaceStyle } from "./presets.js";
import { startSpectrum, stopSpectrum, syncNpVisualAccent } from "./visualizer.js";

const overlay = $("now-playing-overlay");
const backdrop = $("np-backdrop");
const coverBox = $("np-cover-box");

function applyStyle() {
  if (!overlay || !backdrop || !coverBox) return;
  syncNpVisualAccent();
  backdrop.style.setProperty("--np-blur", `${styleCfg.blur}px`);
  backdrop.style.setProperty("--np-bright", String((styleCfg.brightness / 100).toFixed(2)));
  backdrop.classList.toggle("motion-on", Boolean(styleCfg.motion));

  overlay.classList.remove("tint-blue", "tint-purple", "tint-warm", "tint-emerald", "tint-mono");
  if (styleCfg.tint && styleCfg.tint !== "auto") {
    overlay.classList.add(`tint-${styleCfg.tint}`);
  }

  coverBox.classList.remove("mode-vinyl", "mode-cd", "galaxy-tilt");
  if (styleCfg.coverMode === "vinyl") coverBox.classList.add("mode-vinyl");
  else if (styleCfg.coverMode === "cd") coverBox.classList.add("mode-cd");
  if ((styleCfg.coverMode === "cd" || styleCfg.coverMode === "vinyl") && styleCfg.specMode === "galaxy") {
    coverBox.classList.add("galaxy-tilt");
  }
  const isDiscMode = styleCfg.coverMode === "cd" || styleCfg.coverMode === "vinyl";
  const isDiscSurround = isDiscMode && (styleCfg.specMode === "ring" || styleCfg.specMode === "galaxy" || styleCfg.specMode === "sphere");
  const isLeftExpanded = isDiscSurround || isDiscMode || ["wave", "bars", "aurora", "mirror", "off"].includes(styleCfg.specMode);
  $("np-grid")?.classList.toggle("disc-surround", isLeftExpanded);
  overlay.classList.toggle("disc-surround-front", isDiscSurround);
  if (styleCfg.coverMode !== "card") coverBox.style.aspectRatio = "";
  else if (state.currentTrack) syncNowPlayingTrackUI(state.currentTrack);

  const npScrollEl = $("np-lyrics-scroll");
  if (npScrollEl) {
    npScrollEl.classList.remove(
      "anim-scale", "anim-float", "anim-glow", "anim-spring", "anim-none",
      "anim-gilt", "anim-stardust", "anim-tide", "anim-shutter",
      "align-left", "align-center", "align-right",
      "blur-on", "blur-off",
      "gap-compact", "gap-normal", "gap-loose"
    );
    npScrollEl.classList.add(
      `anim-${styleCfg.lyricAnim || "scale"}`,
      `align-${styleCfg.lyricAlign || "left"}`,
      `blur-${styleCfg.lyricBlur || "off"}`,
      `gap-${styleCfg.lyricGap || "normal"}`
    );
  }

  changeMotion(styleCfg.lyricAnim || "scale");
  if ($("np-blur-range")) $("np-blur-range").value = String(styleCfg.blur);
  if ($("np-blur-val")) $("np-blur-val").textContent = `${styleCfg.blur}px`;
  if ($("np-bright-range")) $("np-bright-range").value = String(styleCfg.brightness);
  if ($("np-bright-val")) $("np-bright-val").textContent = `${styleCfg.brightness}%`;
  if ($("np-spec-alpha-range")) $("np-spec-alpha-range").value = String(styleCfg.specAlpha);
  if ($("np-spec-alpha-val")) $("np-spec-alpha-val").textContent = `${styleCfg.specAlpha}%`;
  if ($("np-spec-glow-range")) $("np-spec-glow-range").value = String(styleCfg.specGlow ?? 60);
  if ($("np-spec-glow-val")) $("np-spec-glow-val").textContent = `${styleCfg.specGlow ?? 60}%`;
  if ($("np-spec-thick-range")) $("np-spec-thick-range").value = String(styleCfg.specThick ?? 1.0);
  if ($("np-spec-thick-val")) $("np-spec-thick-val").textContent = `${Number(styleCfg.specThick ?? 1.0).toFixed(1)}x`;
  if ($("np-spec-density-range")) $("np-spec-density-range").value = String(styleCfg.specDensity ?? 1.0);
  if ($("np-spec-density-val")) $("np-spec-density-val").textContent = `${Number(styleCfg.specDensity ?? 1.0).toFixed(1)}x`;
  if ($("np-spec-custom-color") && styleCfg.specCustomHex) $("np-spec-custom-color").value = styleCfg.specCustomHex;
  if ($("np-spec-amp-range")) $("np-spec-amp-range").value = String(styleCfg.specAmp ?? 1.5);
  if ($("np-spec-amp-val")) $("np-spec-amp-val").textContent = `${Number(styleCfg.specAmp ?? 1.5).toFixed(1)}x`;
  if ($("np-spec-pulse-range")) $("np-spec-pulse-range").value = String(styleCfg.specPulseAmp ?? 1.0);
  if ($("np-spec-pulse-val")) $("np-spec-pulse-val").textContent = `${Number(styleCfg.specPulseAmp ?? 1.0).toFixed(1)}x`;
  if ($("np-spec-pulse-speed-range")) $("np-spec-pulse-speed-range").value = String(styleCfg.specPulseSpeed ?? 1.0);
  if ($("np-spec-pulse-speed-val")) $("np-spec-pulse-speed-val").textContent = `${Number(styleCfg.specPulseSpeed ?? 1.0).toFixed(1)}x`;
  document.querySelectorAll("#np-spec-pulse-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npSpulse === (styleCfg.specPulse === false ? "off" : "on"));
  });
  if ($("np-spec-contrast-range")) $("np-spec-contrast-range").value = String(styleCfg.specContrast ?? 55);
  if ($("np-spec-contrast-val")) $("np-spec-contrast-val").textContent = `${styleCfg.specContrast ?? 55}%`;
  if ($("np-rot-speed-range")) $("np-rot-speed-range").value = String(styleCfg.rotSpeed ?? 1.0);
  if ($("np-rot-speed-val")) $("np-rot-speed-val").textContent = `${Number(styleCfg.rotSpeed ?? 1.0).toFixed(1)}x`;
  if ($("np-anim-speed-range")) $("np-anim-speed-range").value = String(styleCfg.specAnimSpeed ?? 1.0);
  if ($("np-anim-speed-val")) $("np-anim-speed-val").textContent = `${Number(styleCfg.specAnimSpeed ?? 1.0).toFixed(1)}x`;
  if ($("np-motion-toggle")) $("np-motion-toggle").checked = Boolean(styleCfg.motion);

  document.querySelectorAll("#np-anim-type-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npAnim === (styleCfg.specAnimType || "fluid"));
  });

  document.querySelectorAll("#np-cover-mode-tabs .tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.npCover === styleCfg.coverMode);
  });
  document.querySelectorAll("#np-spec-mode-tabs .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npSpec === styleCfg.specMode);
  });
  document.querySelectorAll("#np-tint-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npTint === styleCfg.tint);
  });
  document.querySelectorAll("#np-spec-color-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npScolor === (styleCfg.specColor || "auto"));
  });
  document.querySelectorAll("#np-lyric-anim-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npLanim === (styleCfg.lyricAnim || "scale"));
  });
  document.querySelectorAll("#np-lyric-align-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npLalign === (styleCfg.lyricAlign || "left"));
  });
  document.querySelectorAll("#np-lyric-blur-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npLblur === (styleCfg.lyricBlur || "off"));
  });
  document.querySelectorAll("#np-lyric-gap-pills .chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.npLgap === (styleCfg.lyricGap || "normal"));
  });

  if (styleCfg.specMode === "off") stopSpectrum();
  else startSpectrum();

  try {
    localStorage.setItem("omni_np_style", JSON.stringify(styleCfg));
  } catch {}
}

document.querySelectorAll("#np-preset-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    const p = MOOD_PRESETS[b.dataset.npPreset];
    if (!p) return;
    replaceStyle({ ...p, lyricAnim: styleCfg.lyricAnim });
    document.querySelectorAll("#np-preset-pills .chip").forEach((x) => x.classList.toggle("active", x === b));
    applyStyle();
  });
});

document.querySelectorAll("#np-cover-mode-tabs .tab").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.coverMode = b.dataset.npCover || "card";
    applyStyle();
  });
});

document.querySelectorAll("#np-spec-mode-tabs .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.specMode = b.dataset.npSpec || "sphere";
    applyStyle();
  });
});

document.querySelectorAll("#np-tint-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.tint = b.dataset.npTint || "auto";
    applyStyle();
  });
});

document.querySelectorAll("#np-lyric-anim-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.lyricAnim = b.dataset.npLanim || "scale";
    applyStyle();
  });
});
document.querySelectorAll("#np-lyric-align-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.lyricAlign = b.dataset.npLalign || "left";
    applyStyle();
  });
});
document.querySelectorAll("#np-lyric-blur-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.lyricBlur = b.dataset.npLblur || "off";
    applyStyle();
  });
});
document.querySelectorAll("#np-lyric-gap-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.lyricGap = b.dataset.npLgap || "normal";
    applyStyle();
  });
});

$("np-blur-range")?.addEventListener("input", (e) => {
  styleCfg.blur = Number(e.target.value);
  applyStyle();
});

$("np-bright-range")?.addEventListener("input", (e) => {
  styleCfg.brightness = Number(e.target.value);
  applyStyle();
});

document.querySelectorAll("#np-spec-color-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.specColor = b.dataset.npScolor || "auto";
    applyStyle();
  });
});

$("np-spec-custom-color")?.addEventListener("input", (e) => {
  styleCfg.specColor = "custom";
  styleCfg.specCustomHex = e.target.value;
  applyStyle();
});

$("np-spec-alpha-range")?.addEventListener("input", (e) => {
  styleCfg.specAlpha = Number(e.target.value);
  applyStyle();
});

$("np-spec-glow-range")?.addEventListener("input", (e) => {
  styleCfg.specGlow = Number(e.target.value);
  applyStyle();
});

$("np-spec-thick-range")?.addEventListener("input", (e) => {
  styleCfg.specThick = Number(e.target.value);
  applyStyle();
});

$("np-spec-density-range")?.addEventListener("input", (e) => {
  styleCfg.specDensity = Number(e.target.value);
  applyStyle();
});

$("np-spec-amp-range")?.addEventListener("input", (e) => {
  styleCfg.specAmp = Number(e.target.value);
  applyStyle();
});

document.querySelectorAll("#np-spec-pulse-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.specPulse = b.dataset.npSpulse !== "off";
    applyStyle();
  });
});

$("np-spec-pulse-range")?.addEventListener("input", (e) => {
  styleCfg.specPulseAmp = Number(e.target.value);
  applyStyle();
});

$("np-spec-pulse-speed-range")?.addEventListener("input", (e) => {
  styleCfg.specPulseSpeed = Number(e.target.value);
  applyStyle();
});

$("np-spec-contrast-range")?.addEventListener("input", (e) => {
  styleCfg.specContrast = Number(e.target.value);
  applyStyle();
});

$("np-rot-speed-range")?.addEventListener("input", (e) => {
  styleCfg.rotSpeed = Number(e.target.value);
  applyStyle();
});

document.querySelectorAll("#np-anim-type-pills .chip").forEach((b) => {
  b.addEventListener("click", () => {
    styleCfg.specAnimType = b.dataset.npAnim || "fluid";
    applyStyle();
  });
});

$("np-anim-speed-range")?.addEventListener("input", (e) => {
  styleCfg.specAnimSpeed = Number(e.target.value);
  applyStyle();
});

$("np-motion-toggle")?.addEventListener("change", (e) => {
  styleCfg.motion = Boolean(e.target.checked);
  applyStyle();
});

$("btn-np-style-reset")?.addEventListener("click", () => {
  replaceStyle(DEFAULTS);
  document.querySelectorAll("#np-preset-pills .chip, #np-user-presets .chip").forEach((x) => x.classList.remove("active"));
  applyStyle();
});

// User-saved custom visual presets
let userPresets = [];
try {
  const rawU = localStorage.getItem("omni_np_user_presets");
  if (rawU) userPresets = JSON.parse(rawU) || [];
} catch {}

function saveUserPresets() {
  try {
    localStorage.setItem("omni_np_user_presets", JSON.stringify(userPresets));
  } catch {}
}

function renderUserPresets(activeId = null) {
  const box = $("np-user-presets");
  if (!box) return;
  box.replaceChildren(
    ...userPresets.map((up) => {
      const del = el("span", {
        className: "user-preset-del",
        title: () => uiText("删除预设"),
        textContent: "×",
        onClick: (e) => {
          e.stopPropagation();
          userPresets = userPresets.filter((x) => x.id !== up.id);
          saveUserPresets();
          renderUserPresets();
        },
      });
      return el("button", {
        type: "button",
        className: `chip user-preset-chip ${activeId === up.id ? "active" : ""}`,
        onClick: () => {
          replaceStyle({ ...DEFAULTS, ...up.cfg });
          document.querySelectorAll("#np-preset-pills .chip").forEach((x) => x.classList.remove("active"));
          applyStyle();
          renderUserPresets(up.id);
        },
      }, [document.createTextNode(up.name), del]);
    })
  );
}

$("btn-np-save-preset")?.addEventListener("click", async () => {
  const name = await openInputDialog(uiText("保存自定义视觉预设"), "", uiText("例如：我的极光配置"));
  if (!name) return;
  const preset = { id: `up_${Date.now()}`, name, cfg: { ...styleCfg } };
  userPresets = [preset, ...userPresets.filter((p) => p.name !== name)];
  saveUserPresets();
  renderUserPresets(preset.id);
  showToast(uiText("已保存预设「{0}」", name));
});

renderUserPresets();
applyStyle();
