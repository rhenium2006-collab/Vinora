import { bindLabel, uiText } from "../core/i18n.js";
import { state, $ } from "../core/state.js";
import { el, showToast } from "../core/ui.js";
import { apiGet, apiPost } from "../core/api.js";
import { renderTrackList } from "./tracks.js";

// Cloud Music
export async function loadCloudTracks() {
  const listEl = $("cloud-tracks");
  listEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("正在加载云盘音乐...") }));
  try {
    const data = await apiGet("/api/cloud/list");
    renderTrackList(listEl, data.tracks || []);
  } catch (err) {
    listEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("加载云盘失败: {0}", uiText("请检查连接或文件访问权限后重试。")) }));
  }
}

$("btn-rescan-cloud").addEventListener("click", loadCloudTracks);
$("btn-add-webdav").addEventListener("click", () => openCloudModal("webdav"));
$("btn-add-cloud-link").addEventListener("click", () => openCloudModal("link"));

function openCloudModal(type) {
  state.cloudModalType = type;
  const body = $("cloud-modal-body");
  if (type === "webdav") {
    bindLabel($("cloud-modal-title"), "textContent", () => uiText("添加 WebDAV 云盘（Alist / 阿里云盘 / NAS）"));
    body.replaceChildren(
      el("input", { id: "wd-name", type: "text", placeholder: () => uiText("名称（如：我的 Alist 音乐库）") }),
      el("input", { id: "wd-url", type: "text", placeholder: () => uiText("WebDAV 地址（如 http://127.0.0.1:5244/dav/Music）") }),
      el("input", { id: "wd-user", type: "text", placeholder: () => uiText("用户名（可选）") }),
      el("input", { id: "wd-pass", type: "password", placeholder: () => uiText("密码（可选）") })
    );
  } else {
    bindLabel($("cloud-modal-title"), "textContent", () => uiText("添加云端音频直链"));
    body.replaceChildren(
      el("input", { id: "cl-title", type: "text", placeholder: () => uiText("歌曲名") }),
      el("input", { id: "cl-artist", type: "text", placeholder: () => uiText("歌手（可选）") }),
      el("input", { id: "cl-url", type: "text", placeholder: () => uiText("音频直链 URL (https://...)") })
    );
  }
  $("cloud-dialog").showModal();
}

$("btn-save-cloud-item").addEventListener("click", async () => {
  const cfg = state.config || (await apiGet("/api/config"));
  if (state.cloudModalType === "webdav") {
    const name = $("wd-name").value.trim() || uiText("WebDAV 云盘");
    const url = $("wd-url").value.trim();
    if (!url) return showToast(uiText("请输入 WebDAV 地址"));
    cfg.webdav_accounts = [
      ...(cfg.webdav_accounts || []),
      { id: `wd_${Date.now()}`, name, url, username: $("wd-user").value.trim(), password: $("wd-pass").value },
    ];
  } else {
    const url = $("cl-url").value.trim();
    if (!url) return showToast(uiText("请输入音频直链 URL"));
    cfg.cloud_links = [
      ...(cfg.cloud_links || []),
      { title: $("cl-title").value.trim() || uiText("云端音频"), artist: $("cl-artist").value.trim() || uiText("云盘音乐"), url },
    ];
  }
  state.config = await apiPost("/api/config", cfg);
  $("cloud-dialog").close();
  showToast(uiText("已保存云盘数据源"));
  loadCloudTracks();
});
