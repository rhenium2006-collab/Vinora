import { bindLabel, uiText } from "./i18n.js";
import { $ } from "./state.js";
import { svgNode, SOURCE_ICONS } from "./icons.js";

export function openInputDialog(title, defaultValue = "", placeholder = uiText("请输入...")) {
  return new Promise((resolve) => {
    const dlg = $("input-dialog");
    const field = $("input-dialog-field");
    $("input-dialog-title").textContent = title;
    field.value = defaultValue;
    field.placeholder = placeholder;

    const cleanup = () => {
      $("input-dialog-form").removeEventListener("submit", onSubmit);
      $("btn-input-cancel").removeEventListener("click", onCancel);
      $("btn-input-cancel-2").removeEventListener("click", onCancel);
    };
    const onSubmit = (e) => {
      e.preventDefault();
      const val = field.value.trim();
      cleanup();
      dlg.close();
      resolve(val || null);
    };
    const onCancel = () => {
      cleanup();
      dlg.close();
      resolve(null);
    };

    $("input-dialog-form").addEventListener("submit", onSubmit);
    $("btn-input-cancel").addEventListener("click", onCancel);
    $("btn-input-cancel-2").addEventListener("click", onCancel);
    dlg.showModal();
    setTimeout(() => field.focus(), 30);
  });
}

export function openConfirmDialog(title, msg) {
  return new Promise((resolve) => {
    const dlg = $("confirm-dialog");
    $("confirm-dialog-title").textContent = title;
    $("confirm-dialog-msg").textContent = msg;
    const cleanup = () => {
      dlg.removeEventListener("cancel", onCancel);
      $("btn-confirm-ok").removeEventListener("click", onOk);
      $("btn-confirm-cancel").removeEventListener("click", onCancel);
      $("btn-confirm-cancel-2").removeEventListener("click", onCancel);
    };
    const onOk = () => { cleanup(); dlg.close(); resolve(true); };
    const onCancel = () => { cleanup(); dlg.close(); resolve(false); };
    dlg.addEventListener("cancel", onCancel);
    $("btn-confirm-ok").addEventListener("click", onOk);
    $("btn-confirm-cancel").addEventListener("click", onCancel);
    $("btn-confirm-cancel-2").addEventListener("click", onCancel);
    dlg.showModal();
  });
}
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function" && !k.startsWith("on")) bindLabel(node, k, v);
    else if (k === "className") node.className = v;
    else if (k === "textContent") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v !== undefined && v !== null) {
      node.setAttribute(k, String(v));
    }
  }
  for (const child of children) {
    if (child == null) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

export function showToast(msg, ms = 2600) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.add("hidden"), ms);
}

export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}
export function sourceBadge(source, label) {
  const clsMap = {
    apple: "badge-apple",
    spotify: "badge-spotify",
    youtube: "badge-youtube",
    bilibili: "badge-bilibili",
    netease: "badge-netease",
    qq: "badge-qq",
    local: "badge-local",
    cloud: "badge-cloud",
  };
  const iconHtml = SOURCE_ICONS[source];
  return el("span", {
    className: `badge ${clsMap[source] || "badge-local"}`,
  }, [
    iconHtml ? svgNode(iconHtml) : null,
    el("span", { textContent: () => (typeof label === "function" ? label() : label) || source }),
  ]);
}
