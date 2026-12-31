import { $, state, audio } from "../core/state.js";
import { el } from "../core/ui.js";
import { uiText } from "../core/i18n.js";
import { setDeckBand, setBalance } from "../player/equalizer.js";
import { bindKnob } from "./knob.js";

const bands=["32","64","125","250","500","1k","2k","4k","8k","16k"];
export function setupHardware(shell,paint){
  const panel=$("hardware-panel");
  const options={rpm:100/3,open:false,lifted:false,cdOpen:false,night:false};
  const controls=[...panel.querySelectorAll(".deck-fields input,.deck-fields select")];
  const storeKey="vinora.hardware.v1";
  const defaults=controls.map(c=>c.value);
  let saved={};
  try {saved=JSON.parse(localStorage.getItem(storeKey))||{};} catch {}
  for(const c of controls){
    if(c.type==="checkbox")c.checked=saved[c.id]===true;
    else if(typeof saved[c.id]==="string")c.value=saved[c.id];
    c.addEventListener("input",apply);
  }
  function apply(event){
    const scenes={day:["#fff5e2","1.1","0.9"],dusk:["#ffb174","0.85","0.7"],moon:["#91baff","0.55","0.55"]};
    const scene=$("deck-scene");
    const fields=[$("deck-tint"),$("deck-brightness"),$("deck-reflection")];
    if(event?.target===scene && scenes[scene.value])
      fields.forEach((field,i)=>field.value=scenes[scene.value][i]);
    if(fields.includes(event?.target))scene.value="custom";
    const values={};
    for(const c of controls){
      const name=c.id.slice(5);
      values[c.id]=c.type==="checkbox"?c.checked:c.value;
      options[name]=c.type==="range"?c.valueAsNumber:values[c.id];
      if(c.type==="checkbox")shell.classList.toggle("deck-"+name,c.checked);
    }
    shell.dataset.material=options.material;
    shell.dataset.wear=options.wear;
    $("room-light").style.opacity=options.brightness*.55;
    $("room-light").style.background="radial-gradient(ellipse closest-side,"+options.tint+"20,transparent)";
    try {localStorage.setItem(storeKey,JSON.stringify(values));} catch {}
    wake();paint();
  }
  const sliders=bands.map((freq,i)=>{
    const fader=el("input",{type:"range",min:-12,max:12,step:.5,"aria-label":freq+"Hz",
      onInput:e=>{setDeckBand(i,e.target.valueAsNumber);}});
    $("deck-bands").append(el("label",{},[el("output"),fader,freq]));
    return fader;
  });
  let balance=0;
  const knobs=["低音","高音","声道平衡"].map((name,index)=>{
    const input=el("input",{type:"range",min:0,max:100,"aria-label":()=>uiText(name)});
    const dial=el("label",{className:"tone-dial"},[el("span",{textContent:()=>uiText(name)}),el("i"),input,el("output")]);
    bindKnob(dial);
    input.addEventListener("input",()=>{
      if(index===2){balance=input.valueAsNumber/50-1;setBalance(balance);}
      else {
        const gain=Math.round((input.valueAsNumber-50)*.48)/2;
        for(const i of index?[8,9]:[0,1])setDeckBand(i,gain);
      }
      refresh();
    });
    $("tone-dials").append(dial);
    return dial;
  });
  function refresh(){
    sliders.forEach((slider,i)=>{
      slider.value=state.eqGains[i];
      slider.previousElementSibling.value=slider.value;
    });
    knobs.forEach((dial,i)=>{
      const val=i===2?balance:state.eqGains[i?9:0]/12;
      dial.querySelector("input").value=50+val*50;
      dial.style.setProperty("--turn",val*135+"deg");
      dial.querySelector("output").value=i===2?Math.round(balance*100):state.eqGains[i?9:0]+" dB";
    });
    paint();
  }
  document.addEventListener("vinora-eq-change",refresh);
  function show(open){
    panel.hidden=!open;
    $("deck-settings").setAttribute("aria-expanded",String(open));
    if(open)refresh();
    wake();
  }
  $("deck-settings").onclick=()=>show(panel.hidden);
  $("deck-done").onclick=()=>show(false);
  $("deck-reset").onclick=()=>{
    controls.forEach((c,i)=>{c.checked=false;c.value=defaults[i];});
    $("btn-eq-reset").click();
    if(balance)setBalance(0);
    balance=0;apply();refresh();
  };
  let timer,mini=false,context;
  function wake(){
    clearTimeout(timer);
    shell.classList.remove("deck-idle");
    if(options.immersive && panel.hidden && !mini && shell.dataset.room && !audio.paused && !shell.classList.contains("hidden"))
      timer=setTimeout(()=>shell.classList.add("deck-idle"),3500);
  }
  function compact(enabled){
    if(mini===enabled)return;
    mini=enabled;
    show(false);
    shell.classList.toggle("deck-mini",enabled);
    window.webkit?.messageHandlers?.omniNative?.postMessage({action:"miniPlayer",enabled});
  }
  $("deck-mini").onclick=()=>compact(true);
  $("deck-expand").onclick=()=>compact(false);
  $("deck-power").onclick=()=>{audio.pause();show(false);shell.classList.add("deck-off");};
  $("deck-wake").onclick=()=>shell.classList.remove("deck-off");
  let resume=false;
  function cassette(open,lifted=false){
    options.open=open;
    options.lifted=lifted;
    shell.classList.toggle("cassette-open",open);
    shell.classList.toggle("cassette-lifted",lifted);
    paint();
  }
  function resetTape(){
    resume=false;
    cassette(false);
  }
  function lift(){
    resume=!audio.paused;
    audio.pause();
    cassette(true,true);
    shell.dispatchEvent(new Event("show-queue"));
  }
  function closeTape(){
    const play=resume;
    resetTape();
    if(play)audio.play().catch(()=>{});
  }
  shell.addEventListener("cassette-eject",()=>{
    if(options.open)return closeTape();
    cassette(true);
  });
  shell.addEventListener("cassette-lift",()=>options.lifted?closeTape():lift());
  shell.addEventListener("cassette-load",resetTape);
  new MutationObserver(paint).observe(shell,{attributeFilter:["class"]});
  audio.addEventListener("play",()=>{if(options.lifted)resetTape();});
  function rate(){
    const fast=options.rpm===45 && shell.dataset.room==="vinyl" && !shell.classList.contains("hidden");
    audio.defaultPlaybackRate=audio.playbackRate=fast?1.35:1;
    audio.preservesPitch=!fast;
    $("deck-rpm").textContent=options.rpm===45?"45 RPM":"33⅓ RPM";
  }
  $("deck-rpm").onclick=()=>{options.rpm=options.rpm===45?100/3:45;rate();paint();};
  for(const [id,name] of [["cd","cdOpen"],["night","night"]]){
    const b=$("deck-"+id);
    b.onclick=()=>{
      options[name]=!options[name];
      b.setAttribute("aria-pressed",String(options[name]));
      if(name==="cdOpen" && options.cdOpen)audio.pause();
      paint();
    };
  }
  shell.addEventListener("pointerdown",e=>{
    wake();
    if(!shell.dataset.room || !options.clicks || !e.target.closest("button") || audio.muted || !window.AudioContext)return;
    context??=new AudioContext();
    if(context.state==="suspended")context.resume();
    const src=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    const tray=shell.dataset.room==="cd" && e.target.closest("#deck-cd,[data-part=tray]");
    src.buffer=context.createBuffer(1,Math.ceil(context.sampleRate*(tray ? .53:.045)),context.sampleRate);
    const samples=src.buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*Math.exp(-i*110/context.sampleRate);
    filter.type="bandpass";filter.frequency.value=1750;gain.gain.value=.25*audio.volume;
    if(tray){
      for(let i=0;i<samples.length;i++){
        const t=i/context.sampleRate;
        samples[i]+=(Math.random()*2-1)*(.085*Math.sin(Math.PI*t/.53)+.7*Math.exp(-Math.abs(t-.47)*95));
      }
      filter.frequency.setValueAtTime(680,context.currentTime);
      filter.frequency.linearRampToValueAtTime(options.cdOpen?340:1300,context.currentTime+.46);
    }
    src.connect(filter).connect(gain).connect(context.destination);src.start();
  });
  shell.addEventListener("pointermove",wake,{passive:true});
  document.addEventListener("keydown",e=>{
    if(shell.classList.contains("hidden"))return;
    wake();
    if(e.key==="Escape" && (!panel.hidden || mini)){
      e.stopImmediatePropagation();
      if(!panel.hidden)show(false);else compact(false);
    }
  },true);
  audio.addEventListener("play",()=>{
    options.cdOpen=false;
    $("deck-cd").setAttribute("aria-pressed","false");
    shell.classList.remove("deck-off");
    wake();
  });
  audio.addEventListener("pause",wake);
  let hidden=shell.classList.contains("hidden");
  new MutationObserver(()=>{
    const now=shell.classList.contains("hidden");
    if(now===hidden)return;
    hidden=now;
    if(now){show(false);compact(false);shell.classList.remove("deck-off");}
    rate();wake();
  }).observe(shell,{attributeFilter:["class"]});
  apply();
  return {options,change(){
    if(!shell.dataset.room)compact(false);
    if(shell.dataset.room!=="tape")resetTape();
    shell.classList.remove("deck-off");
    rate();show(false);
  }};
}
