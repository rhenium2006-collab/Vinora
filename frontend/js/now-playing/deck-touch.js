import { audio } from "../core/state.js";
import { formatTime } from "../core/ui.js";
import { bindKnob } from "./knob.js";
import { uiText } from "../core/i18n.js";
import { analyserNode, ensureAudioGraph } from "../player/equalizer.js";

const clamp = (n,min,max) => Math.max(min,Math.min(max,n));

// A short, in-memory tap after EQ. No second download or decoding the entire track.
function listen() {
  ensureAudioGraph(true);
  if (!analyserNode) return;
  const tap = analyserNode.context.createAnalyser();
  tap.fftSize = 32768;
  analyserNode.connect(tap);
  return tap;
}

function snapshot(tap) {
  if (!tap || audio.paused) return;
  const samples = new Float32Array(tap.fftSize);
  tap.getFloatTimeDomainData(samples);
  const ctx = tap.context;
  const forward = ctx.createBuffer(1,samples.length,ctx.sampleRate);
  const reverse = ctx.createBuffer(1,samples.length,ctx.sampleRate);
  forward.copyToChannel(samples,0);
  reverse.copyToChannel(samples.reverse(),0);
  return {forward,reverse};
}

// Crossfade short slices, varying direction and pitch with hand speed.
function sound(take,turn,speed) {
  const ctx = analyserNode?.context;
  if (!ctx || ctx.state !== "running" || audio.muted || !audio.volume) return;
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  const now = ctx.currentTime;
  let offset = 0;
  if (take) {
    source.buffer = speed < 0 ? take.reverse : take.forward;
    const span = source.buffer.duration;
    const centre = clamp(span*.55+turn,.16,span-.16);
    offset = Math.max(0,(speed < 0 ? span-centre : centre)-.035);
    source.playbackRate.value = clamp(Math.abs(speed),.32,2.8);
    source.connect(gain);
  } else {
    // Short band-limited tuning noise, also used when no audio has buffered yet.
    source.buffer = ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.09),ctx.sampleRate);
    const data = source.buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    const filter = ctx.createBiquadFilter();
    filter.type="bandpass";
    filter.frequency.setValueAtTime(speed>0?600:2300,now);
    filter.frequency.exponentialRampToValueAtTime(speed>0?2300:600,now+.065);
    source.connect(filter).connect(gain);
  }
  gain.gain.setValueAtTime(0,now);
  gain.gain.linearRampToValueAtTime(take ? .48 : .15*audio.volume,now+.009);
  gain.gain.linearRampToValueAtTime(0,now+.075);
  gain.connect(ctx.destination);
  source.start(now,offset);
  source.stop(now+.08);
}

export function bindDeck(panel,key,parts,point,scale,paint,preview) {
  const life = new AbortController();
  const {signal} = life;
  const on = (node,event,fn,options={})=>node.addEventListener(event,fn,{signal,...options});
  const shell = panel.closest("#now-playing-overlay");
  const touch = {turn:0,dragging:false,arm:null};
  let drag,tap,lastSound=-Infinity,armButton,needle,eject;
  function connect() {
    if(key!=="vinyl" || tap || audio.paused || shell.classList.contains("hidden"))return;
    try {tap=listen();} catch(error){console.warn("Scratch preview unavailable",error);}
  }
  function releaseTap(){
    if(tap)analyserNode.disconnect(tap);
    tap=null;
  }
  function tick(take,turn,speed){
    const now=performance.now();
    if(now-lastSound<24)return;
    lastSound=now;
    sound(take,turn,speed);
  }
  function hit(name,label,anchor,r) {
    const button=document.createElement("button");
    button.type="button";
    button.className="deck-touch";
    button.dataset.part=name;
    button.setAttribute("aria-label",uiText(label));
    button.onpointerenter=()=>{touch.hover=name;paint();};
    button.onpointerleave=()=>{touch.hover=null;paint();};
    const p=point(anchor);
    Object.assign(button.style,{left:p.x+"%",top:p.y+"%",width:2*r*scale+"%"});
    panel.prepend(button);
    return button;
  }
  // Treat the final playback guard as the end stop on subsequent gestures.
  function position(){
    return Number.isFinite(audio.duration) && audio.duration-audio.currentTime<=.021
      ? audio.duration : audio.currentTime;
  }
  function seek(seconds){
    if(Number.isFinite(audio.duration) && audio.duration>0)
      audio.currentTime=clamp(seconds,0,Math.max(0,audio.duration-.02));
  }
  const readout=document.createElement("output");
  readout.className="seek-readout";
  readout.hidden=true;
  readout.setAttribute("aria-live","off");
  if(!parts.timeDisplay)panel.append(readout);
  function blank(){readout.hidden=true;parts.timeDisplay?.("");}
  let hideTimer,wheelTimer;
  function display(start,target){
    const delta=target-start;
    const sign=delta<0?"−":delta>0?"+":"";
    readout.textContent=sign+Math.abs(delta).toFixed(1)+" s  ·  "+formatTime(target);
    if(parts.timeDisplay)parts.timeDisplay(readout.textContent);
    else readout.hidden=false;
    clearTimeout(hideTimer);
  }
  function fade(){
    clearTimeout(hideTimer);
    if(parts.timeDisplay)blank();
    else hideTimer=setTimeout(blank,950);
  }
  // Apply only the available travel. Reversing at an end stop responds immediately.
  function travel(d,seconds){
    if(!Number.isFinite(audio.duration) || audio.duration<=0)return 0;
    const before=d.start+d.delta;
    const target=clamp(before+seconds,0,audio.duration);
    const radians=(target-before)*2*Math.PI/(key==="vinyl"?1.8:30);
    touch.turn+=radians;
    touch.dragging=true;
    d.delta=target-d.start;
    display(d.start,target);
    preview(target);
    return radians;
  }
  function skipReel(name){
    if(!Number.isFinite(audio.duration))return;
    const start=position();
    const target=clamp(start+(name==="left"?-10:10),0,audio.duration);
    touch.turn+=(target-start)*2*Math.PI/30;
    seek(target);
    display(start,target);
    fade();
    preview(null);
    paint();
  }
  function toggle(){document.getElementById("btn-play").click();}
  function finish(commit=true,resume=true){
    if(!drag)return;
    const d=drag;
    drag=null;
    clearTimeout(wheelTimer);
    touch.dragging=false;
    touch.arm=null;
    touch.cue=false;
    if(!d.wheel && d.node.hasPointerCapture(d.id))d.node.releasePointerCapture(d.id);
    if(d.src===audio.src){
      if(d.name==="needle"){
        if(commit && d.moved)seek(d.start+d.delta);
        else if(commit)toggle();
      } else if(commit && d.name==="arm"){
        if(!d.moved || (d.dx<0)===audio.paused)toggle();
      } else if(d.name!=="arm"){
        if(commit && d.moved)seek(d.start+d.delta);
        if(commit && !d.moved && d.name!=="disc")skipReel(d.name);
        if(commit && !d.moved && d.name==="disc"){
          if(audio.currentTime>0 && position()<audio.duration)touch.turn+=.32;
          if(d.playing)tick(d.take,0,-1.45);
        }
        if(d.name==="disc" && resume && d.playing && audio.paused && !audio.ended)audio.play().catch(()=>{});
      }
    }
    if(d.moved && d.name!=="arm"){
      preview(null);
      if(commit)fade();
      else blank();
    }
    paint();
  }
  function bind(node,name){
    if(name!=="arm" && name!=="needle")on(node,"wheel",e=>{
      if(e.ctrlKey || !e.deltaY || (drag && !drag.wheel) || !Number.isFinite(audio.duration))return;
      e.preventDefault();
      drag ??= {name,node,wheel:true,src:audio.src,start:position(),delta:0,moved:true};
      const pixels=e.deltaY*(e.deltaMode===0?1:32);
      travel(drag,-clamp(pixels,-120,120)*(e.shiftKey ? .002 : .025));
      clearTimeout(wheelTimer);
      wheelTimer=setTimeout(()=>finish(),150);
    },{passive:false});
    on(node,"click",e=>{
      if(e.detail)return;
      if(name==="arm" || name==="disc" || name==="needle")toggle();
      else skipReel(name);
    });
    on(node,"pointerdown",e=>{
      if(drag?.wheel)finish();
      if(drag || !e.isPrimary || e.button!==0)return;
      e.preventDefault();
      const rect=node.getBoundingClientRect();
      const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
      const playing=!audio.paused;
      const take=name==="disc"?snapshot(tap):null;
      drag={name,node,id:e.pointerId,src:audio.src,start:position(),playing,take,
        // A drag from the spindle has no useful polar angle.
        linear:key!=="vinyl" && Math.hypot(e.clientX-x,e.clientY-y)<rect.width*.25,
        radius:rect.width/2,axis:null,
        x,y,x0:e.clientX,y0:e.clientY,dx:0,angle:Math.atan2(e.clientY-y,e.clientX-x),
        time:e.timeStamp,delta:0,moved:false};
      node.setPointerCapture(e.pointerId);
      if(name==="disc"){
        touch.dragging=true;
        if(playing)audio.pause();
      }
      paint();
    });
    on(node,"pointermove",e=>{
      const d=drag;
      if(!d || d.id!==e.pointerId)return;
      d.dx=e.clientX-d.x0;
      if(!d.moved && Math.hypot(d.dx,e.clientY-d.y0)<4)return;
      d.moved=true;
      if(name==="needle"){
        if(!Number.isFinite(audio.duration))return;
        const pivot=point(parts.arm);
        const bounds=panel.getBoundingClientRect();
        const dx=bounds.left+pivot.x*bounds.width/100-e.clientX;
        const dy=e.clientY-bounds.top-pivot.y*bounds.height/100;
        const angle=Math.atan2(dx,dy/Math.cos(.23))-Math.atan2(.57,4.18);
        const target=audio.duration*clamp((angle-.445)/.37,0,1);
        touch.cue=true;
        d.delta=target-d.start;
        preview(target);
        display(d.start,target);
      } else if(name==="arm"){
        touch.arm=clamp((audio.paused?0:1)-d.dx/(panel.clientWidth*.22),0,1);
      } else if(d.linear){
        touch.dragging=true;
        const dy=d.y0-e.clientY;
        d.axis ||= Math.abs(d.dx)>=Math.abs(dy)?"x":"y";
        const seconds=(d.axis==="x"?d.dx:dy)*30/(2*Math.PI*d.radius);
        travel(d,seconds-(d.raw??0));
        d.raw=seconds;
      } else {
        if(key!=="vinyl")touch.dragging=true;
        const a=Math.atan2(e.clientY-d.y,e.clientX-d.x);
        const radians=d.angle===null ? 0 : Math.atan2(Math.sin(a-d.angle),Math.cos(a-d.angle));
        d.angle=a;
        const dt=Math.max(8,e.timeStamp-d.time);
        d.time=e.timeStamp;
        if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<(key==="tape"?d.radius*.18:10)){
          d.angle=null;
          return;
        }
        const applied=travel(d,radians*(name==="disc"?1.8:30)/(2*Math.PI));
        if(name==="disc" && d.playing && Math.abs(applied)>.001)
          tick(d.take,d.delta,applied*286/dt);
      }
      paint();
    });
    on(node,"pointerup",e=>{if(e.pointerId===drag?.id)finish();});
    for(const type of ["pointercancel","lostpointercapture"])
      on(node,type,e=>{if(e.pointerId===drag?.id)finish(false);});
  }
  if(key==="vinyl"){
    bind(hit("disc","拖动唱片打碟，松开继续播放",parts.plate,3.14),"disc");
    armButton=hit("arm","点击唱臂播放或暂停，向左拨动播放，向右拨动暂停",parts.arm,.32);
    bind(armButton,"arm");
    needle=hit("needle","拖动唱针定位，点击播放或暂停",parts.head,.42);
    panel.append(needle);
    bind(needle,"needle");
    on(audio,"playing",connect);
    connect();
  } else if(key==="tape"){
    bind(hit("left","点击倒退 10 秒，旋转磁带轮定位",parts.left,.55),"left");
    bind(hit("right","点击快进 10 秒，旋转磁带轮定位",parts.right,.55),"right");
    const lid=hit("lid","点击取出磁带",parts.lid,2.2);
    eject=hit("eject","开合磁带仓",parts.eject,.42);
    eject.setAttribute("aria-expanded","false");
    const toggleDoor=()=>shell.dispatchEvent(new Event("cassette-eject"));
    on(eject,"click",toggleDoor);
    on(lid,"click",()=>shell.dispatchEvent(new Event("cassette-lift")));
  } else if(key==="radio"){
    const dial=panel.querySelector(".radio-seek");
    const tuning=document.createElement("label");
    const p=point(parts.tuning);
    tuning.className="tuning-dial";

    Object.assign(tuning.style,{left:p.x+"%",top:p.y+"%",width:1.55*scale+"%"});
    const range=document.createElement("input");
    range.type="range";range.max=100;range.value=dial.value;
    range.setAttribute("aria-label",uiText("调谐旋钮"));
    tuning.append(range);panel.append(tuning);
    bindKnob(tuning);
    on(range,"input",e=>{
      e.stopPropagation();
      dial.value=range.value;
      dial.dispatchEvent(new Event("input",{bubbles:true}));
    });
    on(audio,"timeupdate",()=>range.value=dial.value);
    let previous=Number(dial.value);
    on(dial,"input",()=>{
      const next=Number(dial.value);
      if(!audio.paused)tick(null,0,next-previous);
      previous=next;
    });
    on(dial,"wheel",e=>{
      if(e.ctrlKey || !e.deltaY)return;
      e.preventDefault();
      seek(audio.currentTime-Math.sign(e.deltaY)*(e.shiftKey ? .2 : 2));
      if(!audio.paused)tick(null,0,-e.deltaY);
    },{passive:false});
  }
  on(audio,"volumechange",()=>{if(drag)drag.take=null;});
  on(window,"blur",()=>finish(false));
  on(audio,"emptied",()=>{finish(false,false);releaseTap();});
  const visibility=new MutationObserver(()=>{
    if(shell.classList.contains("hidden")){finish(false);releaseTap();}
    else connect();
  });
  visibility.observe(shell,{attributeFilter:["class"]});
  return {touch,align(){
    if(eject){
      const open=shell.classList.contains("cassette-open");
      const actual=point(parts.tapeCentre);
      const lid=panel.querySelector("[data-part=lid]");
      lid.style.top=actual.y+"%";
      lid.style.height="36%";
      lid.setAttribute("aria-label",uiText(shell.classList.contains("cassette-lifted")?"点击放回磁带":"点击取出磁带"));
      if(eject.getAttribute("aria-expanded")!==String(open))eject.setAttribute("aria-expanded",String(open));
      panel.classList.toggle("door-open",open);
    }
    if(!armButton)return;
    const a=point(parts.arm),b=point(parts.head);
    needle.style.left=b.x+"%";needle.style.top=b.y+"%";
    const x=b.x-a.x,y=(b.y-a.y)/1.38;
    Object.assign(armButton.style,{left:(a.x+b.x)/2+"%",top:(a.y+b.y)/2+"%",
      width:Math.hypot(x,y)+6+"%",transform:"translate(-50%,-50%) rotate("+Math.atan2(y,x)+"rad)"});
  },dispose(){visibility.disconnect();life.abort();finish(false);clearTimeout(hideTimer);releaseTap();}};
}
