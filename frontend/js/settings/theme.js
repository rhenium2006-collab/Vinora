import { bindLabel, uiText } from "../core/i18n.js";
import { $ } from "../core/state.js";
import { showToast } from "../core/ui.js";

(function setupAppTheme() {
  const DEFAULTS = {
    mode: "auto", accent: "sky", customHex: "#38bdf8",
    bgColor: "auto", bgCustomHex: "#09090b",
    bgImage: "", bgImageLabel: "",
    bgBlur: 20, bgDim: 72, bgSat: 110,
  };
  const ACCENT_MAP = {
    sky:     { dark: "#38bdf8", light: "#0284c7" },
    mono:    { dark: "#d4d4d8", light: "#18181b" },
    indigo:  { dark: "#818cf8", light: "#4f46e5" },
    emerald: { dark: "#34d399", light: "#059669" },
    amber:   { dark: "#fbbf24", light: "#d97706" },
    rose:    { dark: "#fb7185", light: "#e11d48" },
  };
  let themeCfg = { ...DEFAULTS };
  try {
    const raw = localStorage.getItem("omni_app_theme");
    if (raw) themeCfg = { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {}

  const mqLight = window.matchMedia("(prefers-color-scheme: light)");

  function hexToRgba(hex, alpha) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
    if (!m) return `rgba(56, 189, 248, ${alpha})`;
    return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
  }

  function hexToRgbTriplet(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
    return m ? `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}` : null;
  }

  function isHexLight(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
    if (!m) return false;
    const lum = 0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16);
    return lum > 140;
  }

  function darkenHex(hex, factor = 0.78) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
    if (!m) return hex || "#0284c7";
    const r = Math.max(0, Math.min(255, Math.round(parseInt(m[1], 16) * factor)));
    const g = Math.max(0, Math.min(255, Math.round(parseInt(m[2], 16) * factor)));
    const b = Math.max(0, Math.min(255, Math.round(parseInt(m[3], 16) * factor)));
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  }

  function applyAppTheme() {
    const bgHex = themeCfg.bgColor === "custom" ? themeCfg.bgCustomHex : themeCfg.bgColor;
    const hasCustomBgColor = Boolean(themeCfg.bgColor && themeCfg.bgColor !== "auto" && bgHex);
    const resolved = themeCfg.mode === "auto" ? (mqLight.matches ? "light" : "dark") : themeCfg.mode;
    const hasImg = Boolean(themeCfg.bgImage);
    const inkPolarity = (hasCustomBgColor && (!hasImg || (themeCfg.bgDim ?? 72) >= 35))
      ? (isHexLight(bgHex) ? "dark" : "light")
      : (resolved === "light" ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.setAttribute("data-ink", inkPolarity);
    document.documentElement.classList.toggle("has-custom-bg-color", hasCustomBgColor);

    let accentHex = themeCfg.customHex || "#38bdf8";
    if (themeCfg.accent !== "custom") {
      const pair = ACCENT_MAP[themeCfg.accent] || ACCENT_MAP.sky;
      accentHex = inkPolarity === "dark" ? pair.light : pair.dark;
    }

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--accent", accentHex);
    rootStyle.setProperty("--accent-2", accentHex);
    rootStyle.setProperty("--accent-dark", darkenHex(accentHex, 0.76));
    rootStyle.setProperty("--accent-deep", darkenHex(accentHex, 0.56));
    rootStyle.setProperty("--accent-fg", isHexLight(accentHex) ? "#09090b" : "#ffffff");
    rootStyle.setProperty("--accent-soft", hexToRgba(accentHex, inkPolarity === "dark" ? 0.1 : 0.14));
    rootStyle.setProperty("--accent-tint-top", hexToRgba(accentHex, inkPolarity === "dark" ? 0.18 : 0.26));
    rootStyle.setProperty("--accent-tint-bot", hexToRgba(accentHex, inkPolarity === "dark" ? 0.08 : 0.12));
    rootStyle.setProperty("--accent-border", hexToRgba(accentHex, inkPolarity === "dark" ? 0.48 : 0.55));

    // Custom background color (tints frosted overlay when photo is set, or sets solid bg when no photo)
    if (hasCustomBgColor) {
      const trip = hexToRgbTriplet(bgHex);
      if (trip) rootStyle.setProperty("--surface-rgb", trip);
      if (!hasImg) {
        rootStyle.setProperty("--bg", bgHex);
        document.body.style.background = bgHex;
      } else {
        rootStyle.removeProperty("--bg");
        document.body.style.background = "";
      }
    } else {
      rootStyle.removeProperty("--bg");
      rootStyle.removeProperty("--surface-rgb");
      document.body.style.background = "";
    }

    // Custom background photo & frosted glass controls
    const bgLayer = $("app-bg-layer");
    document.documentElement.classList.toggle("has-custom-bg", hasImg);
    document.documentElement.classList.toggle("has-custom-bg-color", hasCustomBgColor && !hasImg);
    if (bgLayer) {
      bgLayer.style.backgroundImage = hasImg ? `url("${themeCfg.bgImage}")` : "";
      // Keep the wallpaper separate from the classic player's album artwork.
      $("now-playing-overlay").style.setProperty("--room-photo", bgLayer.style.backgroundImage);
    }
    rootStyle.setProperty("--app-bg-blur", `${themeCfg.bgBlur ?? 20}px`);
    rootStyle.setProperty("--app-bg-dim", String(((themeCfg.bgDim ?? 72) / 100).toFixed(2)));
    rootStyle.setProperty("--app-bg-sat", String(((themeCfg.bgSat ?? 110) / 100).toFixed(2)));

    document.querySelectorAll("#cfg-theme-mode-tabs .tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.themeMode === themeCfg.mode);
    });
    document.querySelectorAll("#cfg-theme-accent-pills .chip").forEach((b) => {
      b.classList.toggle("active", b.dataset.themeAccent === themeCfg.accent);
    });
    document.querySelectorAll("#cfg-bg-color-pills .chip").forEach((b) => {
      b.classList.toggle("active", b.dataset.bgColor === (themeCfg.bgColor || "auto"));
    });
    if ($("cfg-theme-custom-color")) $("cfg-theme-custom-color").value = accentHex;
    if ($("cfg-bg-custom-color") && bgHex && bgHex.startsWith("#")) $("cfg-bg-custom-color").value = bgHex;
    if ($("cfg-bg-image-status")) {
      bindLabel($("cfg-bg-image-status"), "textContent", () => hasImg ? (themeCfg.bgImageLabel || uiText("已应用自定义背景照片")) : uiText("未设置背景照片"));
    }
    if ($("cfg-bg-blur-range")) $("cfg-bg-blur-range").value = String(themeCfg.bgBlur ?? 20);
    if ($("cfg-bg-blur-val")) $("cfg-bg-blur-val").textContent = `${themeCfg.bgBlur ?? 20}px`;
    if ($("cfg-bg-dim-range")) $("cfg-bg-dim-range").value = String(themeCfg.bgDim ?? 72);
    if ($("cfg-bg-dim-val")) $("cfg-bg-dim-val").textContent = `${themeCfg.bgDim ?? 72}%`;
    if ($("cfg-bg-sat-range")) $("cfg-bg-sat-range").value = String(themeCfg.bgSat ?? 110);
    if ($("cfg-bg-sat-val")) $("cfg-bg-sat-val").textContent = `${themeCfg.bgSat ?? 110}%`;

    try {
      localStorage.setItem("omni_app_theme", JSON.stringify(themeCfg));
    } catch {}
  }

  window.setAppCustomBgImage = (url, label = "") => {
    themeCfg.bgImage = url;
    themeCfg.bgImageLabel = label ? label.split("/").pop() : uiText("已上传背景照片");
    applyAppTheme();
    showToast(uiText("已更新自定义背景照片"));
  };

  mqLight.addEventListener?.("change", () => {
    if (themeCfg.mode === "auto") applyAppTheme();
  });

  document.querySelectorAll("#cfg-theme-mode-tabs .tab").forEach((b) => {
    b.addEventListener("click", () => {
      themeCfg.mode = b.dataset.themeMode || "auto";
      applyAppTheme();
    });
  });

  document.querySelectorAll("#cfg-theme-accent-pills .chip").forEach((b) => {
    b.addEventListener("click", () => {
      themeCfg.accent = b.dataset.themeAccent || "sky";
      applyAppTheme();
    });
  });

  $("cfg-theme-custom-color")?.addEventListener("input", (e) => {
    themeCfg.accent = "custom";
    themeCfg.customHex = e.target.value;
    applyAppTheme();
  });

  document.querySelectorAll("#cfg-bg-color-pills .chip").forEach((b) => {
    b.addEventListener("click", () => {
      themeCfg.bgColor = b.dataset.bgColor || "auto";
      applyAppTheme();
    });
  });

  $("cfg-bg-custom-color")?.addEventListener("input", (e) => {
    themeCfg.bgColor = "custom";
    themeCfg.bgCustomHex = e.target.value;
    applyAppTheme();
  });

  $("btn-cfg-pick-bg")?.addEventListener("click", () => {
    if (window.webkit?.messageHandlers?.omniNative) {
      window._pickingThemeBg = true;
      window.webkit.messageHandlers.omniNative.postMessage({ action: "pickImage" });
    } else {
      $("cfg-bg-file")?.click();
    }
  });

  $("cfg-bg-file")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      window.setAppCustomBgImage(String(reader.result || ""), file.name);
    };
    reader.readAsDataURL(file);
  });

  $("btn-cfg-clear-bg")?.addEventListener("click", () => {
    themeCfg.bgImage = "";
    themeCfg.bgImageLabel = "";
    applyAppTheme();
    showToast(uiText("已清除自定义背景照片"));
  });

  $("cfg-bg-blur-range")?.addEventListener("input", (e) => {
    themeCfg.bgBlur = Number(e.target.value);
    applyAppTheme();
  });

  $("cfg-bg-dim-range")?.addEventListener("input", (e) => {
    themeCfg.bgDim = Number(e.target.value);
    applyAppTheme();
  });

  $("cfg-bg-sat-range")?.addEventListener("input", (e) => {
    themeCfg.bgSat = Number(e.target.value);
    applyAppTheme();
  });

  applyAppTheme();
})();
