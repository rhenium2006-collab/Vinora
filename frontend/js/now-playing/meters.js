import { audio } from "../core/state.js";
import { EQ_FREQS, analyserNode, ensureAudioGraph } from "../player/equalizer.js";

export const cdSpectrum={drivers:[new Float32Array(EQ_FREQS.length),new Float32Array(EQ_FREQS.length)],tape:new Float32Array(30),meters:new Float32Array(EQ_FREQS.length),bands:new Float32Array(18),revision:0};

// Tap the existing output in parallel. Never route the sound through the meters.
export function watchMeters(overlay,paint) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const radioCtx=overlay.querySelector(".signal-meter").getContext("2d");
  const levels=cdSpectrum.tape;
  const dial=new Float32Array(72);
  let bins, mixer, samples, ranges;
  function connectMixer(){
    // The small spectrum FFT cannot resolve the 32 and 64 Hz strips separately.
    mixer=analyserNode.context.createAnalyser();
    mixer.fftSize=4096;
    mixer.smoothingTimeConstant=.48;
    mixer.maxDecibels=-5;
    mixer.minDecibels=-85;
    samples=new Uint8Array(mixer.frequencyBinCount);
    const step=mixer.context.sampleRate/mixer.fftSize;
    ranges=EQ_FREQS.map(hz=>[
      Math.max(1,Math.ceil(hz/Math.SQRT2/step)),
      Math.min(samples.length,Math.ceil(hz*Math.SQRT2/step))
    ]);
    analyserNode.connect(mixer);
    // Separate visual taps preserve pan and the existing summed EQ display.
    splitter=mixer.context.createChannelSplitter(2);
    analyserNode.connect(splitter);
    channels=cdSpectrum.drivers.map((levels,i)=>{
      const node=mixer.context.createAnalyser();
      node.fftSize=mixer.fftSize;
      node.smoothingTimeConstant=.32;
      node.maxDecibels=mixer.maxDecibels;
      node.minDecibels=mixer.minDecibels;
      splitter.connect(node,i);
      return {node,levels};
    });
  }
  function readBands(node,levels,release){
    node.getByteFrequencyData(samples);
    ranges.forEach(([start,end],i)=>{
      let peak=0;
      for(let j=start;j<end;j++)peak=Math.max(peak,samples[j]);
      levels[i]=Math.max(peak/255,levels[i]-release);
    });
  }
  function spectrum(){
    analyserNode.getByteFrequencyData(bins);
    const cd=activeRoom==="cd";
    const bands=cd?cdSpectrum.bands:activeRoom==="radio"?dial:levels;
    if(activeRoom==="radio")radioCtx.clearRect(0,0,720,48);
    let start=1;
    for(let i=0;i<bands.length;i++){
      const end=Math.min(bins.length,Math.max(start+1,Math.round(bins.length**((i+1)/bands.length))));
      let peak=0;
      for(let k=start;k<end;k++)peak=Math.max(peak,bins[k]);
      start=end;
      bands[i]=Math.max(peak/255,bands[i]-.075);
      if(cd || activeRoom==="vinyl")continue;
      if(activeRoom==="radio"){
        const x=i*10+3,h=Math.round(bands[i]*34);
        radioCtx.fillStyle=i%6===0?"#ffe7ac":"#bf8e56";
        radioCtx.fillRect(x,1,2,i%6===0?8:4);
        radioCtx.fillStyle=bands[i]>.84?"#ff7c39":"#ffcb75";
        radioCtx.fillRect(x,46-h,4,h);
        continue;
      }
    }
    if(activeRoom==="tape" || activeRoom==="vinyl"){cdSpectrum.revision++;paint();}
    if(cd){
      readBands(mixer,cdSpectrum.meters,.055);
      for(const channel of channels)readBands(channel.node,channel.levels,.12);
      cdSpectrum.revision++;
      paint();
    }
  }
  const speakers = overlay.querySelectorAll(".speaker");
  let splitter, frame, activeRoom, last = 0;
  let channels = [];
  function stop() {
    if(activeRoom==="tape" || activeRoom==="vinyl")paint();
    activeRoom=null;
    if(mixer){
      analyserNode.disconnect(mixer);
      mixer.disconnect();
      mixer=samples=ranges=null;
      paint();
    }
    for(const levels of cdSpectrum.drivers)levels.fill(0);
    cdSpectrum.meters.fill(0);
    cdSpectrum.bands.fill(0);
    cdSpectrum.revision++;
    cancelAnimationFrame(frame);
    frame = 0;
    if (splitter) {
      analyserNode.disconnect(splitter);
      splitter.disconnect();
      splitter = null;
      channels = [];
    }
    dial.fill(0);levels.fill(0);radioCtx.clearRect(0,0,720,48);
    speakers.forEach(n => n.style.removeProperty("--cone"));
  }
  function draw(time) {
    frame = requestAnimationFrame(draw);
    if (time - last < 32) return;
    last = time;
    spectrum();
    if(activeRoom!=="radio")return;
    channels.forEach(({node, samples}, i) => {
      node.getFloatFrequencyData(samples);
      const bass = Math.max(...samples.subarray(1, 5));
      speakers[i].style.setProperty("--cone", 1 + .038 * Math.max(0, Math.min(1, (bass + 60)/50)));
    });
  }
  function sync() {
    if (audio.paused || document.hidden || reduced.matches || overlay.classList.contains("hidden")
        || !["radio","vinyl","tape","cd"].includes(overlay.dataset.room)) return stop();
    // Hover, lighting and lid classes must not clear an active analyser.
    if(frame && activeRoom===overlay.dataset.room)return;
    stop();
    activeRoom=overlay.dataset.room;
    try {
      ensureAudioGraph(true);
      if (!analyserNode) return;
      bins=new Uint8Array(analyserNode.frequencyBinCount);
      if(activeRoom==="cd")connectMixer();
      if(activeRoom!=="radio"){
        frame=requestAnimationFrame(draw);
        return;
      }
      const ctx = analyserNode.context;
      splitter = ctx.createChannelSplitter(2);
      analyserNode.connect(splitter);
      channels = [0,1].map(i => {
        const node = ctx.createAnalyser();
        node.fftSize = 1024;
        node.smoothingTimeConstant = .35;
        splitter.connect(node,i);
        return {node, samples:new Float32Array(node.fftSize)};
      });
      frame = requestAnimationFrame(draw);
    } catch (error) {
      stop();
      console.warn("Meters unavailable",error);
    }
  }
  new MutationObserver(sync).observe(overlay,{attributeFilter:["class","data-room"]});
  audio.addEventListener("playing",sync);
  audio.addEventListener("pause",stop);
  audio.addEventListener("ended",stop);
  document.addEventListener("visibilitychange",sync);
  reduced.addEventListener("change",sync);
}
