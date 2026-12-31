import { $, state, audio } from "../core/state.js";

const media = navigator.mediaSession;
function metadata() {
  const track = state.currentTrack;
  if (!media || !window.MediaMetadata) return;
  const fields = {title:track?.title || "", artist:track?.artist || "", album:track?.album || ""};
  try {
    media.metadata = track ? new MediaMetadata({...fields, artwork:track.cover ? [{src:track.cover}] : []}) : null;
  } catch { media.metadata = new MediaMetadata(fields); }
}
for (const event of ["play","loadedmetadata","vinora-track"]) audio.addEventListener(event, metadata);
if (media) {
  for (const [name, handler] of Object.entries({
    play:()=>audio.paused && $("btn-play").click(), pause:()=>audio.pause(),
    nexttrack:()=>$("btn-next").click(), previoustrack:()=>$("btn-prev").click(),
    seekto:({seekTime})=>{ if(Number.isFinite(seekTime)) audio.currentTime=seekTime; }
  })) {
    try { media.setActionHandler(name, handler); } catch { /* Optional platform control. */ }
  }
}

const native = window.webkit?.messageHandlers?.omniNative;
if (native) {
  const publishRoom = () => native.postMessage({
    action:"listeningRoom", room:document.documentElement.dataset.room || "classic"
  });
  new MutationObserver(publishRoom).observe(document.documentElement, {attributeFilter:["data-room"]});
  publishRoom();
  const artwork = $("player-cover");
  function publish(event) {
    const track = state.currentTrack;
    native.postMessage({
      action:"listeningState", title:track?.title || "", artist:track?.artist || "",
      playing:!audio.paused && !audio.ended, volume:audio.muted ? 0 : audio.volume,
      clearCover:event?.type === "vinora-track"
    });
  }
  for (const name of ["vinora-track","playing","pause","ended","volumechange"]) {
    audio.addEventListener(name, publish);
  }
  function progress(event) {
    const ready = event?.type !== "vinora-track" && Number.isFinite(audio.duration) && audio.duration > 0;
    native.postMessage({action:"listeningProgress", seconds:ready ? audio.currentTime : 0,
      duration:ready ? audio.duration : 0, generation:window._playSeq || 0});
  }
  for (const type of ["vinora-track","timeupdate","loadedmetadata","durationchange","seeked","emptied"]) {
    audio.addEventListener(type, progress);
  }
  window.vinoraSeek = (fraction, generation) => {
    if (generation !== (window._playSeq || 0) || !Number.isFinite(audio.duration) || !Number.isFinite(fraction)) return;
    audio.currentTime = Math.min(1,Math.max(0,fraction))*audio.duration;
    progress();
  };
  progress();
  window.vinoraVolume = value => {
    const slider = $("volume-bar");
    slider.value = value;
    audio.muted = false;
    slider.dispatchEvent(new Event("input", { bubbles:true }));
  };
  artwork.addEventListener("load", () => {
    if (!state.currentTrack?.cover) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const w = artwork.naturalWidth, h = artwork.naturalHeight, size = Math.min(w,h);
    try {
      canvas.getContext("2d").drawImage(artwork,(w-size)/2,(h-size)/2,size,size,0,0,128,128);
      native.postMessage({action:"listeningCover",image:canvas.toDataURL("image/jpeg",0.85).split(",")[1]});
    } catch { /* Use the music icon for cross-origin artwork. */ }
  });
  publish();
}
