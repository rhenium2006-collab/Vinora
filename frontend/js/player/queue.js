import { takeDisc } from "../now-playing/cd-tray.js";
import { takeTape, transfer } from "../now-playing/tape-transfer.js";
import { bindLabel, artistLabel, uiText } from "../core/i18n.js";
import { state, audio, $ } from "../core/state.js";
import { SVG_PLAY, SVG_NOTE, SVG_HEART_EMPTY, SVG_HEART_FULL, svgNode } from "../core/icons.js";
import { el, showToast } from "../core/ui.js";
import { apiPost } from "../core/api.js";
import { renderSidebarPlaylists, openAlbumView, openPlaylistView, openPlaylistPicker } from "../library/playlists.js";
import { isFav, renderTrackList } from "../library/tracks.js";
import { revealLocalFile } from "../library/local.js";
import { openTrackInfoEditor } from "../library/editor.js";
import { playFromList, playAtIndex, saveLastPlaybackSession } from "./playback.js";
import { getTrackVideoUrl, openExternalUrl } from "./controls.js";
import { saveTrackMetaToLibrary } from "../library/metadata.js";
import { saveOnlineTrackLyricsToLibrary } from "../library/track-settings.js";

// Pointer capture keeps a sleeve in hand while the floating drawer moves out of the way.
const machine=$("room-machine");
function pickUp(event,track,index){
  const room=document.documentElement.dataset.room;
  if(!event.isPrimary || event.button!==0 || !room || room==="radio")return;
  const node=event.currentTarget;
  if(room==="tape" && (index===state.currentIndex || node.closest(".empty-slot")))return;
  if((room==="cd" || room==="vinyl") && index===state.currentIndex)return;
  const discRoom=room==="cd" || room==="vinyl";
  if(discRoom && document.querySelector("canvas.transfer-stage"))return;
  const exposed=room==="tape"?node.offsetHeight:0;
  const startX=event.clientX,startY=event.clientY;
  const life=new AbortController();
  const options={signal:life.signal};
  let ghost,held;
  node.setPointerCapture(event.pointerId);
  function finish(e){
    if(e.pointerId!=null && e.pointerId!==event.pointerId)return;
    life.abort();
    if(!ghost && !held)return;
    ghost?.remove();
    const suppressClick=event=>event.stopPropagation();
    node.addEventListener("click",suppressClick,{once:true});
    setTimeout(()=>node.removeEventListener("click",suppressClick),0);
    machine.classList.remove("awaiting-media");
    const bounds=machine.getBoundingClientRect();
    const accepted=e.type==="pointerup" && state.queue[index]===track &&
        e.clientX>=bounds.left && e.clientX<=bounds.right &&
        e.clientY>=bounds.top && e.clientY<=bounds.bottom && room===document.documentElement.dataset.room;
    if(held){
      if(accepted){held.x=e.clientX;held.y=e.clientY;}
      held.release(accepted ? ()=>playAtIndex(index,{tapeDrop:true}) : null);
    }
    else if(accepted)playAtIndex(index,{tapeDrop:room==="tape"});
  }
  node.addEventListener("pointermove",e=>{
    if(e.pointerId!==event.pointerId)return;
    if(held){held.x=e.clientX;held.y=e.clientY;return;}
    if(!ghost){
      if(Math.hypot(e.clientX-startX,e.clientY-startY)<5)return;
      if(room==="tape"){
        if(transfer || !machine.querySelector(".model-panel [data-part=lid]"))return;
        held=takeTape(node,track,index,e.clientX,e.clientY,exposed);
        return;
      }
      if((room==="cd" || room==="vinyl") && machine.querySelector("[data-part=tray],[data-part=disc]")){
        held=takeDisc(node,index,e.clientX,e.clientY);
        return;
      }
      ghost=node.cloneNode(true);
      ghost.classList.add("shelf-ghost");
      ghost.setAttribute("aria-hidden","true");
      ghost.tabIndex=-1;
      machine.closest("#now-playing-overlay").append(ghost);
      machine.classList.add("awaiting-media");
    }
    ghost.style.transform="translate("+e.clientX+"px,"+e.clientY+"px) rotate(-8deg)";
  },options);
  for(const type of ["pointerup","lostpointercapture","pointercancel"])node.addEventListener(type,finish,options);
  window.addEventListener("blur",finish,options);
}

// Queue & Favorites
function removeFromQueue(idx) {
  if (idx < 0 || idx >= state.queue.length) return;
  const [removed] = state.queue.splice(idx, 1);
  if (!state.queue.length) {
    state.currentIndex = -1;
    renderQueue();
    saveLastPlaybackSession(true);
    showToast(uiText("已从队列移除：{0}", removed?.title || uiText("曲目")));
    return;
  }
  if (idx < state.currentIndex) {
    state.currentIndex -= 1;
  } else if (idx === state.currentIndex) {
    const nextIdx = Math.min(idx, state.queue.length - 1);
    if (!audio.paused) {
      playAtIndex(nextIdx);
      showToast(uiText("已从队列移除：{0}", removed?.title || uiText("曲目")));
      return;
    }
    state.currentIndex = nextIdx;
  }
  renderQueue();
  saveLastPlaybackSession(true);
  showToast(uiText("已从队列移除：{0}", removed?.title || uiText("曲目")));
}

function queueSubtitle(track) {
  const artist = artistLabel(track);
  const source = uiText(track.source_label || (track.source === "local" ? "本地音乐" : track.source) || "");
  return artist && track.artist !== "未知歌手" ? artist : source;
}

let shelfTracks=[];
export function renderQueue() {
  const qEl = $("queue-list");
  const npQEl = $("np-queue-list");
  if ($("np-queue-count")) bindLabel($("np-queue-count"), "textContent", () => uiText("{0} 首", state.queue.length));

  const albumArt = new Map();
  for (const t of state.queue) {
    if (t.album_id && t.cover) albumArt.set(t.source + ":" + t.album_id, t.cover);
  }
  const sleeveArt = t => t.cover || t.album_cover || (t.album_id && albumArt.get(t.source + ":" + t.album_id));
  const buildItem = (t, i, shelf=false) =>
      el("div", {
        className: `candidate-item ${i === state.currentIndex ? "playing" : ""}`,
        onClick: event => {
          if(shelf && document.documentElement.dataset.room==="tape" &&
             (i===state.currentIndex || event.currentTarget.matches(".empty-slot,.playing")))return;
          if(shelf && ["cd","vinyl"].includes(document.documentElement.dataset.room) && i===state.currentIndex)return;
          playAtIndex(i);
        },
      }, [
        shelf ? el("button", {
          className:"shelf-media",type:"button",draggable:"false",
          "data-slot":i+1,"data-tape":i%3,"aria-label":t.title,
          onPointerdown:e=>pickUp(e,state.queue[i],i),
        },[sleeveArt(t) ? el("img",{src:sleeveArt(t),alt:"",loading:"lazy",draggable:"false",onError:e=>e.target.remove()}) : null]) : null,
        el("div", { style: "min-width:0;flex:1;" }, [
          el("div", { className: "track-name", textContent: t.title }),
          el("div", { className: "track-artist", title: () => uiText(t.source_label || t.source || ""), textContent: () => queueSubtitle(t) }),
        ]),
        i === state.currentIndex ? svgNode(SVG_PLAY) : null,
        el("button", {
          type: "button",
          className: "icon-btn queue-remove-btn",
          title: () => uiText("从播放队列移除"),
          "aria-label": () => uiText("从播放队列移除"),
          textContent: "×",
          onClick: (e) => {
            e.stopPropagation();
            removeFromQueue(i);
          },
        }),
      ]);

  if (!state.queue.length) {
    qEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("播放队列为空") }));
    shelfTracks=[];
    if (npQEl) npQEl.replaceChildren(el("p", { className: "muted", textContent: () => uiText("播放队列为空") }));
    return;
  }
  // Keep covers, pointer capture and scroll anchors alive across track changes.
  const previous=shelfTracks;
  shelfTracks=state.queue.map(t=>[t.id,t.title,sleeveArt(t),t.source_label,t.source,queueSubtitle(t)]);
  for(const list of [qEl,npQEl]){
    if(!list)continue;
    while(list.children.length>state.queue.length)list.lastElementChild.remove();
    shelfTracks.forEach((values,i)=>{
      const row=list.children[i];
      if(!row || !previous[i] || values.some((value,j)=>value!==previous[i][j])){
        const item=buildItem(state.queue[i],i,list===npQEl);
        if(row)row.replaceWith(item);
        else list.append(item);
        return;
      }
      const current=i===state.currentIndex;
      if(row.classList.contains("playing")===current)return;
      row.classList.toggle("playing",current);
      if(current)row.insertBefore(svgNode(SVG_PLAY),row.lastElementChild);
      else row.querySelector(":scope > svg")?.remove();
    });
  }
}

export async function toggleFavorite(track, btnNode = null) {
  if (!track) return;
  const exists = isFav(track);
  const defPl = (state.library.playlists || []).find((p) => p.id === "pl_default");
  if (exists) {
    state.library.favorites = state.library.favorites.filter((t) => t.id !== track.id);
    if (defPl) defPl.tracks = (defPl.tracks || []).filter((t) => t.id !== track.id);
    showToast(uiText("已取消收藏: {0}", track.title));
  } else {
    state.library.favorites = [track, ...state.library.favorites];
    if (defPl && !(defPl.tracks || []).some((t) => t.id === track.id)) {
      defPl.tracks = [track, ...(defPl.tracks || [])];
    }
    showToast(uiText("已收藏到「我的收藏」与「我喜欢的音乐」"));
  }
  const favNow = isFav(track);
  if (btnNode) {
    btnNode.innerHTML = favNow ? SVG_HEART_FULL : SVG_HEART_EMPTY;
    btnNode.classList.toggle("mode-active", favNow);
  }
  if (state.currentTrack && state.currentTrack.id === track.id) {
    $("btn-fav-current").innerHTML = favNow ? SVG_HEART_FULL : SVG_HEART_EMPTY;
    $("btn-fav-current").classList.toggle("mode-active", favNow);
    if ($("btn-np-fav")) {
      $("btn-np-fav").innerHTML = favNow ? SVG_HEART_FULL : SVG_HEART_EMPTY;
      $("btn-np-fav").classList.toggle("mode-active", favNow);
    }
  }
  renderSidebarPlaylists();
  await apiPost("/api/library", state.library);
  if (state.view === "favorites") renderFavorites();
  if (state.view === "playlist" && state.activePlaylistId === "pl_default") openPlaylistView("pl_default");
}

$("btn-fav-current").addEventListener("click", () => {
  if (state.currentTrack) toggleFavorite(state.currentTrack);
});

document.querySelectorAll("#favorites-tabs .tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("#favorites-tabs .tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.favTab = tab.dataset.favTab;
    renderFavorites();
  });
});

function renderAlbumCardsInto(container) {
  const albums = state.library.favorite_albums || [];
  if (!albums.length) {
    container.replaceChildren(el("p", { className: "muted", textContent: () => uiText("暂无收藏的专辑，点击任意专辑进入详情页即可收藏") }));
    return;
  }
  container.replaceChildren(
    ...albums.map((al) => {
      const coverNode = al.cover
        ? el("img", { src: al.cover, alt: al.title, loading: "lazy" })
        : svgNode(SVG_NOTE);
      return el("div", {
        className: "music-card",
        onClick: () => openAlbumView({
          source: al.source,
          source_label: al.source_label,
          album_id: al.album_id,
          album: al.title,
          artist: al.artist,
          cover: al.cover,
        }),
      }, [
        el("div", { className: "card-cover-wrap" }, [coverNode]),
        el("div", { className: "card-title", textContent: al.title }),
        el("div", { className: "card-sub", textContent: () => `${al.artist || uiText("未知歌手")} · ${uiText(al.source_label) || al.source}` }),
      ]);
    })
  );
}

export function renderFavoriteAlbums() {
  renderAlbumCardsInto($("albums-grid"));
}

export function renderFavorites() {
  const isTracks = state.favTab !== "albums";
  $("favorites-tracks").classList.toggle("hidden", !isTracks);
  $("favorites-albums").classList.toggle("hidden", isTracks);
  if (isTracks) {
    renderTrackList($("favorites-tracks"), state.library.favorites || []);
  } else {
    renderAlbumCardsInto($("favorites-albums"));
  }
}
// Queue Helper: Play Next + Right-Click Track Context Menu
function playNextInQueue(track) {
  if (!track) return;
  if (!state.queue.length || state.currentIndex < 0) {
    playFromList([track], 0);
    return;
  }
  const insertAt = Math.min(state.queue.length, state.currentIndex + 1);
  // Remove existing upcoming duplicate to avoid clutter
  for (let i = state.queue.length - 1; i >= insertAt; i--) {
    if (state.queue[i]?.id === track.id) state.queue.splice(i, 1);
  }
  state.queue.splice(insertAt, 0, track);
  renderQueue();
  showToast(uiText("已设为下一首播放：{0}", track.title));
}

let activeContextMenuEl = null;
export function closeTrackContextMenu() {
  if (activeContextMenuEl) {
    activeContextMenuEl.remove();
    activeContextMenuEl = null;
  }
}
document.addEventListener("click", closeTrackContextMenu);
document.addEventListener("scroll", closeTrackContextMenu, true);

export function openTrackContextMenu(e, track, tracks, idx) {
  closeTrackContextMenu();
  const menu = el("div", { className: "track-context-menu" });
  const addItem = (label, onSelect) => {
    menu.appendChild(
      el("button", {
        type: "button",
        className: "track-context-item",
        textContent: label,
        onClick: (ev) => {
          ev.stopPropagation();
          closeTrackContextMenu();
          onSelect();
        },
      })
    );
  };

  addItem(uiText("立即播放"), () => playFromList(tracks, idx));
  addItem(uiText("下一首播放"), () => playNextInQueue(track));
  addItem(uiText("添加到歌单"), () => openPlaylistPicker(track));

  const videoUrl = getTrackVideoUrl(track);
  if (videoUrl || (track.source === "local" && track.file_path)) {
    menu.appendChild(el("div", { className: "track-context-sep" }));
  }
  if (videoUrl) {
    addItem(uiText("在浏览器中查看原视频"), () => openExternalUrl(videoUrl));
  }
  if (track.source !== "local") {
    addItem(uiText("保存歌词到已保存列表"), () => saveOnlineTrackLyricsToLibrary(track));
    if (track.album || track.cover) {
      addItem(uiText("保存专辑与封面到库"), () => saveTrackMetaToLibrary(track));
    }
  }
  if (track.source === "local" && track.file_path) {
    addItem(uiText("在访达中显示"), () => revealLocalFile(track.file_path));
    addItem(uiText("编辑歌曲信息"), () => openTrackInfoEditor(track));
  }

  document.body.appendChild(menu);
  activeContextMenuEl = menu;
  const rect = menu.getBoundingClientRect();
  const x = Math.min(window.innerWidth - rect.width - 10, Math.max(8, e.clientX));
  const y = Math.min(window.innerHeight - rect.height - 10, Math.max(8, e.clientY));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
}
