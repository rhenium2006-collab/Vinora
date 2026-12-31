import { $, state, audio, reducedMotion } from "../core/state.js";
import { uiText, artistLabel } from "../core/i18n.js";
import { el, showToast, formatTime } from "../core/ui.js";
import { playFromList, playAtIndex } from "../player/playback.js";

const rack = $("record-rack"), rail = $("sleeves"), search = $("rack-search");
let albums = [], index = 0, side = 0;
function library() {
  const groups = new Map(), seen = new Set();
  for (const song of [...state.localTracks, ...state.queue, ...(state.library.favorites || []), ...state.albumTracks]) {
    if (!song?.title || song.media_type === "video") continue;
    const id = song.source + ":" + (song.id ?? song.file_path ?? song.play_url ?? song.title);
    if (seen.has(id)) continue;
    seen.add(id);
    const title = song.album || song.title, artist = song.album_artist || artistLabel(song);
    const key = song.album_id ? song.source + ":" + song.album_id : JSON.stringify([title, artist]);
    if (!groups.has(key)) groups.set(key,{title, artist, songs:[], cover:song.cover});
    groups.get(key).songs.push(song);
  }
  return [...groups.values()];
}
function filter() {
  const query = search.value.trim().toLowerCase();
  albums = library().filter(a=>[a.title,a.artist,...a.songs.map(t=>t.title)].join(" ").toLowerCase().includes(query));
  index = Math.max(0,albums.findIndex(a=>a.songs.includes(state.currentTrack)));
  side=0;
  render();
}
function turn(delta) {
  index=Math.max(0,Math.min(albums.length-1,index+delta));
  side=0;
  render();
}
function render() {
  const album=albums[index];
  $("rack-prev").disabled=!index;
  $("rack-next").disabled=index>=albums.length-1;
  $("rack-count").textContent=albums.length ? (index+1)+" / "+albums.length : "0 / 0";
  $("rack-title").textContent=album?.title || uiText("没有匹配的唱片");
  $("rack-artist").textContent=album?.artist || "";
  $("rack-tracks").replaceChildren();
  $("rack-flip").disabled=!(album?.songs.length>1);
  rail.replaceChildren();
  if(!album)return;
  for(let i=Math.max(0,index-4);i<=Math.min(albums.length-1,index+4);i++){
    const a=albums[i],d=i-index;
    const sleeve=el("button",{className:"sleeve","aria-label":a.title,onClick:()=>d?turn(d):play(0)});
    sleeve.style.setProperty("--hue",String((i*61+216)%360));
    sleeve.style.zIndex=String(10-Math.abs(d));
    sleeve.style.transform=d ? "translateX("+Math.sign(d)*(66+Math.abs(d)*28)+"%) rotateY("+(-Math.sign(d)*58)+"deg) scale(.78)" : "translateX(-10%)";
    const jacket=el("span",{textContent:a.title});
    if(a.cover) {
      const img=el("img",{src:a.cover,alt:""});
      img.onerror=()=>img.remove();
      jacket.append(img);
    }
    sleeve.append(el("i",{"data-side":side?"B":"A"}),jacket);
    if(!d)sleeve.classList.add("selected");
    rail.append(sleeve);
  }
  const split=Math.ceil(album.songs.length/2);
  $("rack-flip").textContent=side?"B → A":"A → B";
  const rows=side?album.songs.slice(split):album.songs.slice(0,split);
  rows.forEach((song,i)=>{
    const row=el("button",{onClick:()=>play(i)},[
      el("small",{textContent:(side?"B":"A")+String(i+1).padStart(2,"0")}),
      el("span",{textContent:song.title}),el("small",{textContent:song.duration?formatTime(song.duration):""})]);
    $("rack-tracks").append(row);
  });
}
function play(i) {
  const songs=albums[index].songs;
  rack.close();
  if($("now-playing-overlay").classList.contains("hidden"))$("btn-open-now-playing").click();
  if(!["vinyl","tape","cd"].includes($("now-playing-overlay").dataset.room))
    document.querySelector('[data-room-choice="vinyl"]').click();
  playFromList(songs,i+(side?Math.ceil(songs.length/2):0));
}
for(const id of ["open-rack","room-rack"]) $(id).onclick=()=>{
  search.value="";filter();rack.showModal();$("rack-close").focus();
};
$("rack-prev").onclick=()=>turn(-1);
$("rack-next").onclick=()=>turn(1);
$("rack-close").onclick=()=>rack.close();
$("rack-flip").onclick=()=>{
  side=1-side;render();
  if(!reducedMotion.matches)rail.querySelector(".selected").animate([{rotate:"y 180deg"},{rotate:"y 0deg"}],500);
};
search.oninput=filter;
rack.onkeydown=e=>{
  if(e.target===search)return;
  if(e.key==="ArrowLeft")turn(-1);
  if(e.key==="ArrowRight")turn(1);
};
let wheelAt=0;
rail.onwheel=e=>{
  if(performance.now()-wheelAt<220)return;
  wheelAt=performance.now();
  turn(Math.sign(e.deltaX+e.deltaY));
};

function syncSide(){
  const n=state.queue.length;
  $("deck-side").disabled=n<2;
  $("deck-side").textContent=state.currentIndex>=Math.ceil(n/2)?"B → A":"A → B";
}
audio.addEventListener("vinora-track",syncSide);
$("btn-open-now-playing").addEventListener("click",syncSide);
$("deck-side").onclick=()=>{
  const split=Math.ceil(state.queue.length/2);
  if(state.queue.length>1)playAtIndex(state.currentIndex>=split?0:split);
};
for(const [id,dir] of [["rewind",-1],["forward",1]]){
  const button=$(id);
  let timer;
  function seek(){
    if(!Number.isFinite(audio.duration))return;
    audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+dir*5));
  }
  button.onpointerdown=e=>{
    button.setPointerCapture(e.pointerId);
    seek();clearInterval(timer);timer=setInterval(seek,240);
  };
  button.onlostpointercapture=()=>clearInterval(timer);
  button.onclick=e=>{if(!e.detail)seek();};
}
