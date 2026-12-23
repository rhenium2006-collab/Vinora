import { bindLabel, uiText } from "../core/i18n.js";
import { state, $ } from "../core/state.js";
import { showToast } from "../core/ui.js";
import { apiGet, apiPost } from "../core/api.js";
import { switchSettingsPane, refreshDecoderPanel } from "../player/equalizer.js";
import { switchView } from "../navigation.js";
import { renderSidebarPlaylists, updateAlbumCountBadge, openPlaylistView } from "../library/playlists.js";
import { runSearch } from "../search.js";
import { loadRecommendations } from "../discover.js";
import { loadLocalTracks } from "../library/local.js";
import { loadCloudTracks } from "../library/cloud.js";
import { renderRecent } from "../library/recent.js";
import { renderFavoriteAlbums, renderFavorites } from "../player/queue.js";

// Settings & Persistent Platform Login
function updateLoginStatusUI(cfg) {
  const qqHas = Boolean(cfg?.cookies?.qq && cfg.cookies.qq.trim());
  const neHas = Boolean(cfg?.cookies?.netease && cfg.cookies.netease.trim());
  const biHas = Boolean(cfg?.cookies?.bilibili && cfg.cookies.bilibili.trim());
  const spHas = Boolean(cfg?.spotify?.client_id && cfg?.spotify?.client_secret);
  if ($("status-qq-login")) {
    bindLabel($("status-qq-login"), "textContent", () => qqHas ? uiText("已登录 ✓") : uiText("未登录"));
  }
  if ($("status-netease-login")) {
    bindLabel($("status-netease-login"), "textContent", () => neHas ? uiText("已登录 ✓") : uiText("未登录"));
  }
  if ($("status-bilibili-login")) {
    bindLabel($("status-bilibili-login"), "textContent", () => biHas ? uiText("已登录 ✓") : uiText("未登录"));
  }
  if ($("status-spotify-login")) {
    bindLabel($("status-spotify-login"), "textContent", () => spHas ? uiText("已配置 ✓") : uiText("未配置"));
  }
}

export async function loadSettingsIntoView() {
  const cfg = await apiGet("/api/config");
  state.config = cfg;
  $("cfg-llm-provider").value = cfg.llm?.provider || "openai";
  $("cfg-llm-model").value = cfg.llm?.model || "";
  $("cfg-llm-base").value = cfg.llm?.base_url || "";
  $("cfg-llm-key").value = cfg.llm?.api_key || "";
  $("cfg-apple-country").value = cfg.apple_country || "cn";
  $("cfg-icloud").checked = cfg.icloud_enabled !== false;
  $("cfg-cookie-netease").value = cfg.cookies?.netease || "";
  $("cfg-cookie-qq").value = cfg.cookies?.qq || "";
  if ($("cfg-spotify-id")) $("cfg-spotify-id").value = cfg.spotify?.client_id || "";
  if ($("cfg-spotify-secret")) $("cfg-spotify-secret").value = cfg.spotify?.client_secret || "";
  updateLoginStatusUI(cfg);
  refreshDecoderPanel();
}

$("btn-open-settings").addEventListener("click", () => {
  if (state.view === "settings") {
    switchView(state.lastNonSettingsView || "local");
    return;
  }
  switchView("settings");
  switchSettingsPane("accounts");
});

$("btn-global-refresh")?.addEventListener("click", async () => {
  showToast(uiText("正在刷新..."));
  try {
    const [cfg, lib] = await Promise.all([apiGet("/api/config"), apiGet("/api/library")]);
    state.config = cfg;
    state.library = lib;
    renderSidebarPlaylists();
    updateAlbumCountBadge();
  } catch {}

  if (state.view === "local") await loadLocalTracks();
  else if (state.view === "recent") renderRecent();
  else if (state.view === "cloud") await loadCloudTracks();
  else if (state.view === "discover") await loadRecommendations();
  else if (state.view === "favorites") renderFavorites();
  else if (state.view === "albums") renderFavoriteAlbums();
  else if (state.view === "playlist" && state.activePlaylistId) openPlaylistView(state.activePlaylistId);
  else if (state.view === "settings") await loadSettingsIntoView();
  else if (state.view === "search") {
    const q = $("global-search-input").value.trim();
    if (q) {
      state.searchCache.clear();
      await runSearch(q);
    }
  }
  showToast(uiText("已刷新"));
});

$("btn-login-qq")?.addEventListener("click", () => {
  if (window.webkit?.messageHandlers?.omniNative) {
    window.webkit.messageHandlers.omniNative.postMessage({ action: "loginPlatform", platform: "qq" });
  } else {
    showToast(uiText("请在 Vinora 桌面端中使用一键登录，或手动粘贴 Cookie"));
  }
});

$("btn-login-netease")?.addEventListener("click", () => {
  if (window.webkit?.messageHandlers?.omniNative) {
    window.webkit.messageHandlers.omniNative.postMessage({ action: "loginPlatform", platform: "netease" });
  } else {
    showToast(uiText("请在 Vinora 桌面端中使用一键登录，或手动粘贴 Cookie"));
  }
});

$("btn-logout-qq")?.addEventListener("click", async () => {
  const cfg = state.config || (await apiGet("/api/config"));
  cfg.cookies = cfg.cookies || {};
  cfg.cookies.qq = "";
  state.config = await apiPost("/api/config", cfg);
  $("cfg-cookie-qq").value = "";
  updateLoginStatusUI(state.config);
  showToast(uiText("已退出 QQ 音乐登录"));
});

$("btn-login-bilibili")?.addEventListener("click", () => {
  if (window.webkit?.messageHandlers?.omniNative) {
    window.webkit.messageHandlers.omniNative.postMessage({ action: "loginPlatform", platform: "bilibili" });
  } else {
    showToast(uiText("请在 Vinora 桌面端中使用一键登录"));
  }
});

$("btn-edit-spotify")?.addEventListener("click", async () => {
  const cfg = state.config || (await apiGet("/api/config"));
  $("cfg-spotify-id").value = cfg.spotify?.client_id || "";
  $("cfg-spotify-secret").value = cfg.spotify?.client_secret || "";
  $("spotify-dialog").showModal();
});

$("btn-save-spotify")?.addEventListener("click", async () => {
  await saveAllSettings();
  $("spotify-dialog").close();
});

$("btn-clear-spotify")?.addEventListener("click", async () => {
  const cfg = state.config || (await apiGet("/api/config"));
  cfg.spotify = { client_id: "", client_secret: "" };
  $("cfg-spotify-id").value = "";
  $("cfg-spotify-secret").value = "";
  state.config = await apiPost("/api/config", cfg);
  updateLoginStatusUI(state.config);
  showToast(uiText("已清除 Spotify 凭证"));
});

$("btn-logout-bilibili")?.addEventListener("click", async () => {
  const cfg = state.config || (await apiGet("/api/config"));
  cfg.cookies = cfg.cookies || {};
  cfg.cookies.bilibili = "";
  state.config = await apiPost("/api/config", cfg);
  updateLoginStatusUI(state.config);
  showToast(uiText("已退出 Bilibili 登录"));
});

$("btn-logout-netease")?.addEventListener("click", async () => {
  const cfg = state.config || (await apiGet("/api/config"));
  cfg.cookies = cfg.cookies || {};
  cfg.cookies.netease = "";
  state.config = await apiPost("/api/config", cfg);
  $("cfg-cookie-netease").value = "";
  updateLoginStatusUI(state.config);
  showToast(uiText("已退出网易云音乐登录"));
});

window.onNativePlatformLogin = async (platform, cookieStr) => {
  if (!cookieStr || !cookieStr.trim()) {
    showToast(uiText("未检测到登录 Cookie，请确认已完成登录后再点击保存"));
    return;
  }
  const cfg = state.config || (await apiGet("/api/config"));
  cfg.cookies = cfg.cookies || {};
  cfg.cookies[platform] = cookieStr.trim();
  state.config = await apiPost("/api/config", cfg);
  if (platform === "qq" && $("cfg-cookie-qq")) $("cfg-cookie-qq").value = cookieStr.trim();
  if (platform === "netease" && $("cfg-cookie-netease")) $("cfg-cookie-netease").value = cookieStr.trim();
  updateLoginStatusUI(state.config);
  const label = platform === "qq" ? uiText("QQ 音乐") : (platform === "bilibili" ? "Bilibili" : uiText("网易云音乐"));
  showToast(uiText("{0}登录状态已永久保存！", label));
};

async function saveAllSettings() {
  const cfg = state.config || (await apiGet("/api/config"));
  cfg.llm = {
    provider: $("cfg-llm-provider").value,
    model: $("cfg-llm-model").value.trim(),
    base_url: $("cfg-llm-base").value.trim(),
    api_key: $("cfg-llm-key").value.trim(),
  };
  cfg.apple_country = $("cfg-apple-country").value;
  cfg.icloud_enabled = $("cfg-icloud").checked;
  cfg.cookies = {
    netease: $("cfg-cookie-netease").value.trim(),
    qq: $("cfg-cookie-qq").value.trim(),
    bilibili: cfg.cookies?.bilibili || "",
  };
  cfg.spotify = {
    client_id: $("cfg-spotify-id")?.value.trim() || "",
    client_secret: $("cfg-spotify-secret")?.value.trim() || "",
  };
  state.config = await apiPost("/api/config", cfg);
  updateLoginStatusUI(state.config);
  showToast(uiText("设置已保存"));
}

$("btn-save-settings").addEventListener("click", saveAllSettings);
$("btn-save-settings-ai")?.addEventListener("click", saveAllSettings);
