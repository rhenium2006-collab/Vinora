import { $ } from "../core/state.js";

(function setupMainLayoutResizers() {
  const rootStyle = document.documentElement.style;
  const savedSidebar = localStorage.getItem("omni_sidebar_w");
  const savedDrawer = localStorage.getItem("omni_drawer_w");
  const savedAlbumW = localStorage.getItem("omni_col_album_w");
  const savedSourceW = localStorage.getItem("omni_col_source_w");
  const savedTimeW = localStorage.getItem("omni_col_time_w");
  const savedActionsW = localStorage.getItem("omni_col_actions_w");
  if (savedSidebar) rootStyle.setProperty("--sidebar-w", `${savedSidebar}px`);
  if (savedDrawer) rootStyle.setProperty("--drawer-w", `${Math.max(400, Number(savedDrawer) || 400)}px`);
  if (savedAlbumW) rootStyle.setProperty("--col-album-w", `${savedAlbumW}px`);
  if (savedSourceW) rootStyle.setProperty("--col-source-w", `${savedSourceW}px`);
  if (savedTimeW) rootStyle.setProperty("--col-time-w", `${savedTimeW}px`);
  if (savedActionsW) rootStyle.setProperty("--col-actions-w", `${savedActionsW}px`);

  const sidebarResizer = $("sidebar-resizer");
  if (sidebarResizer) {
    sidebarResizer.addEventListener("mousedown", (e) => {
      e.preventDefault();
      sidebarResizer.classList.add("dragging");
      document.body.style.cursor = "col-resize";
      const onMove = (ev) => {
        const w = Math.max(180, Math.min(420, Math.round(ev.clientX)));
        rootStyle.setProperty("--sidebar-w", `${w}px`);
        localStorage.setItem("omni_sidebar_w", String(w));
      };
      const onUp = () => {
        sidebarResizer.classList.remove("dragging");
        document.body.style.cursor = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  const drawerResizer = $("drawer-resizer");
  if (drawerResizer) {
    drawerResizer.addEventListener("mousedown", (e) => {
      e.preventDefault();
      drawerResizer.classList.add("dragging");
      document.body.style.cursor = "col-resize";
      const onMove = (ev) => {
        const w = Math.max(400, Math.min(620, Math.round($("lyrics-drawer").getBoundingClientRect().right - ev.clientX)));
        rootStyle.setProperty("--drawer-w", `${w}px`);
        localStorage.setItem("omni_drawer_w", String(w));
      };
      const onUp = () => {
        drawerResizer.classList.remove("dragging");
        document.body.style.cursor = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }
})();
