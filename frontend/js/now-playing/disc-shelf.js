import * as T from "../vendor/three.module.min.js";
import { $, state, reducedMotion } from "../core/state.js";

// A narrow, event-driven viewport for the exposed rims. The deck borrows
// the actual group from a slot and returns it when it meets the sleeve.
export function discShelf(root,create,vinyl){
  const list=$("np-queue-list"), rack=new T.Scene();
  const lens=new T.OrthographicCamera(0,1,0,-1,.1,500);
  lens.position.z=200;
  rack.environment=root.parent.environment;
  // Keep the sleeve lighting independent of pointer movement on the deck.
  for(const source of root.parent.children){
    if(source.isLight)rack.add(source.clone());
  }
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const layer=renderer.domElement;
  layer.className="live-discs";
  layer.setAttribute("aria-hidden","true");
  list.after(layer);
  const active=new Map(),pool=[],reserved=new Set();
  let frame=0,last=0,dead=false;
  const index=node=>Number(node?.dataset.slot)-1;
  function invalidate(){
    if(!dead && !frame)frame=requestAnimationFrame(render);
  }
  function acquire(i){
    let entry=active.get(i);
    if(!entry){
      const body=pool.pop()||create(invalidate);
      rack.add(body);
      entry={body,x:0};
      active.set(i,entry);
    }
    return entry;
  }
  function take(node){
    const i=index(node);
    const entry=acquire(i);
    active.delete(i);
    reserved.add(i);
    root.add(entry.body);
    entry.body.visible=false;
    invalidate();
    return entry.body;
  }
  function put(node,body,x){
    const i=index(node);
    reserved.delete(i);
    const prev=active.get(i);
    if(prev && prev.body!==body){
      prev.body.removeFromParent();
      pool.push(prev.body);
    }
    rack.add(body);
    active.set(i,{body,x});
    invalidate();
  }
  function render(now){
    frame=0;
    const dt=Math.min(.05,(now-last)/1000);
    last=now;
    const bounds=list.getBoundingClientRect();
    const w=list.clientWidth,h=list.clientHeight;
    const shown=new Set();
    const enabled=w && h && !list.closest(".hidden,.queue-collapsed,.deck-mini") &&
      list.parentElement.querySelector('[data-np-right-tab="queue"].active');
    if(layer.hidden===!!enabled)layer.hidden=!enabled;
    let edge=0;
    if(enabled){
      layer.style.top=list.offsetTop+"px";
      const rows=list.children;
      const first=rows[0]?.getBoundingClientRect();
      const pitch=rows[1]?rows[1].getBoundingClientRect().top-first.top:first?.height;
      const start=pitch>0?Math.max(0,Math.floor((bounds.top-first.top)/pitch)):0;
      const stop=pitch>0?Math.min(rows.length,start+Math.ceil(h/pitch)+1):0;
      for(let i=start;i<stop;i++){
        const node=rows[i].querySelector(".shelf-media");
        if(!node || reserved.has(i) || (i===state.currentIndex && !active.get(i)?.locked))continue;
        const r=node.getBoundingClientRect();
        if(!r.width || r.bottom<=bounds.top || r.top>=bounds.top+h)continue;
        shown.add(i);
        const entry=acquire(i),body=entry.body;
        const target=!reducedMotion.matches && rows[i].matches(":hover")?12:0;
        if(!node.matches(":active") && !entry.locked){
          entry.x+=(target-entry.x)*(1-Math.exp(-dt*21));
          if(Math.abs(entry.x-target)>.04)invalidate();
          else entry.x=target;
        }
        body.record?.updateCover(state.queue[i]?.cover);
        body.visible=true;
        body.rotation.set(0,0,0);
        body.scale.setScalar(20.5/(vinyl?3.15:1.22));
        body.position.set(r.right-bounds.left-20.5+entry.x,bounds.top-r.top-r.height/2,0);
        edge=r.left-bounds.left+43;
      }
    }
    for(const [i,e] of active)if(!shown.has(i) && !e.locked){
      e.body.removeFromParent();
      pool.push(e.body);
      active.delete(i);
    }
    for(const [i,e] of active)e.body.visible=shown.has(i);
    if(!enabled)return;
    // Only the strip to the right of the jacket opening needs a framebuffer.
    const width=Math.min(w,52);
    if(lens.right!==width || lens.bottom!==-h){
      lens.right=width;lens.bottom=-h;lens.updateProjectionMatrix();
      renderer.setSize(width,h);
    }
    layer.style.left=list.offsetLeft+edge+"px";
    lens.position.x=edge;
    renderer.render(rack,lens);
  }
  const changes=new MutationObserver(invalidate);
  changes.observe($("np-grid"),{attributes:true,attributeFilter:["class"]});
  changes.observe(list.parentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
  const resize=new ResizeObserver(invalidate);
  resize.observe(list);
  const events=["scroll","pointerover","pointerout","pointerup","transitionend"];
  events.forEach(type=>list.addEventListener(type,invalidate));
  invalidate();
  return {take,put,invalidate,
    recycle(body){body.removeFromParent();pool.push(body);},
    get(node){const e=acquire(index(node));e.locked=true;return e.body;},
    reserve(node){if(node){reserved.add(index(node));invalidate();}},
    release(node){reserved.delete(index(node));invalidate();},
    pull:node=>active.get(index(node))?.x||0,
    slide(node,body,x){
      if(!node)return;
      if(body.parent!==rack)put(node,body,x);
      const entry=active.get(index(node));
      if(entry){entry.x=x;entry.locked=true;invalidate();}
    },
    unlock(node){
      const entry=active.get(index(node));
      if(entry)entry.locked=false;
      invalidate();
    },
    flush(){
      if(!frame)return;
      cancelAnimationFrame(frame);
      render(performance.now());
    },
    dispose(){
      dead=true;cancelAnimationFrame(frame);changes.disconnect();resize.disconnect();
      events.forEach(type=>list.removeEventListener(type,invalidate));
      for(const body of [...pool,...rack.children.filter(o=>!o.isLight)]){
        body.record?.dispose();
        root.add(body);
      }
      renderer.dispose();layer.remove();
    }
  };
}
