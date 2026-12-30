import { state } from "../core/state.js";
import { EQ_FREQS, setDeckBand } from "../player/equalizer.js";

// Project each strip from its real endpoints, so it follows the angled desk
// through resizing, opening the queue and moving the deck to the drag stage.
export function bindMixer(panel, strips, point, paint) {
  const life=new AbortController();
  const readout=document.createElement("output");
  readout.className="mixer-readout";
  readout.hidden=true;
  panel.append(readout);
  let active=null;
  const sliders=strips.map(({top,bottom},i)=>{
    const a=point(top),b=point(bottom);
    const slider=document.createElement("input");
    const label=EQ_FREQS[i]+" Hz";
    slider.type="range";
    slider.min="-12";slider.max="12";slider.step="0.5";
    slider.className="mixer-fader";
    slider.setAttribute("aria-label",label);
    slider.setAttribute("aria-orientation","vertical");
    const x=(a.x+b.x)/2;
    Object.assign(slider.style,{left:x+"%",top:(a.y-1.25)+"%",height:(b.y-a.y+2.5)+"%"});
    panel.append(slider);
    function show(){
      readout.style.left=x+"%";
      readout.style.top=(a.y-6)+"%";
      readout.textContent=label+"  "+(state.eqGains[i]>0?"+":"")+state.eqGains[i]+" dB";
      readout.hidden=false;
    }
    slider.oninput=()=>{setDeckBand(i,slider.valueAsNumber);show();};
    slider.onfocus=show;
    slider.onblur=()=>{readout.hidden=true;};
    slider.onpointerdown=e=>{
      if(e.button!==0 || active)return;
      e.preventDefault();
      e.stopPropagation();
      slider.setPointerCapture(e.pointerId);
      const span=(b.y-a.y)*panel.getBoundingClientRect().height/100;
      active={id:e.pointerId,y:e.clientY,value:state.eqGains[i],span:Math.max(54,span)};
      show();
    };
    slider.onpointermove=e=>{
      if(active?.id!==e.pointerId || !slider.hasPointerCapture(e.pointerId))return;
      const value=active.value+(active.y-e.clientY)*24/active.span;
      const gain=Math.max(-12,Math.min(12,Math.round(value*2)/2));
      if(gain!==state.eqGains[i])setDeckBand(i,gain);
      show();
    };
    slider.onlostpointercapture=()=>{active=null;readout.hidden=true;};
    slider.ondblclick=()=>setDeckBand(i,0);
    return slider;
  });
  function sync(){
    strips.forEach(({cap},i)=>{
      const db=state.eqGains[i];
      cap.position.y=-.19+db*.032;
      sliders[i].value=db;
      sliders[i].setAttribute("aria-valuetext",db+" dB");
    });
    paint();
  }
  document.addEventListener("vinora-eq-change",sync,{signal:life.signal});
  sync();
  return ()=>life.abort();
}
