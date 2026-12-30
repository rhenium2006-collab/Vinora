import { $, audio, reducedMotion, state } from "../core/state.js";

export let transfer=null;

// The model owns the entire motion. The drawer only supplies the slot positions.
export function exchangeTape(previous,oldIndex,index,autoplay,tapeDrop=false){
  hand?.cancel();
  transfer?.finish(false);
  const shell=$("now-playing-overlay");
  const deck=shell?.querySelector(".model-panel [data-part=lid]");
  if(!autoplay || !deck || shell.dataset.room!=="tape" || document.hidden ||
     shell.matches(".hidden,.deck-mini") || reducedMotion.matches)return null;
  const list=$("np-queue-list");
  if(!list?.clientWidth)return null;
  const matches=t=>t && previous && (t===previous ||
    (t.id!=null && t.id===previous.id && t.source===previous.source && t.play_url===previous.play_url));
  const old=matches(state.queue[oldIndex]) ? oldIndex : state.queue.findIndex(matches);
  const findSlot=i=>list.querySelector('[data-slot="'+(i+1)+'"]');
  if(!findSlot(index))return null;
  const hasOld=!tapeDrop && old>=0 && old!==index && !!findSlot(old);
  const open=shell.classList.contains("cassette-open");
  const lifted=shell.classList.contains("cassette-lifted");
  shell.dispatchEvent(new Event("cassette-load"));
  return new Promise(resolve=>{
    let frame,timeout,source;
    let progress=tapeDrop ? .84 : hasOld?(lifted ? .16 : open ? .075 : 0):.5;
    const life=new AbortController();
    const swap=transfer={previous,oldIndex:old,progress,finish};
    shell.classList.add("tape-changing");
    function finish(ok=true){
      if(transfer!==swap)return;
      transfer=null;
      life.abort();cancelAnimationFrame(frame);clearTimeout(timeout);
      source?.closest(".candidate-item")?.classList.remove("empty-slot");
      list.querySelectorAll(".candidate-item").forEach((row,i)=>row.classList.toggle("playing",i===state.currentIndex));
      shell.classList.remove("tape-changing");
      resolve(ok);
    }
    function selectSlot(i){
      source?.closest(".candidate-item")?.classList.remove("empty-slot");
      source=findSlot(i);
      source?.closest(".candidate-item")?.classList.add("empty-slot");
      if(!source || !list.clientWidth){
        return finish();
      }
      const bounds=list.getBoundingClientRect();
      let rect=source.closest(".candidate-item").getBoundingClientRect();
      if(!tapeDrop && (rect.top<bounds.top || rect.bottom>bounds.bottom)){
        list.scrollTop+=rect.top+rect.height/2-bounds.top-bounds.height/2;
        rect=source.closest(".candidate-item").getBoundingClientRect();
      }
      swap.slot={x:rect.left+rect.width/2,y:rect.bottom-4,width:rect.width,reveal:(rect.height-4)*4.93/rect.width};
      swap.scrollTop=list.scrollTop;
    }
    let outgoing=hasOld;
    selectSlot(outgoing?old:index);
    shell.dispatchEvent(new Event("tape-paint"));
    const start=performance.now();
    let last=start,rate=1/2100;
    function step(now){
      if(!list.clientWidth || !source?.isConnected)return finish();
      // The user can keep browsing while the cassette is moving.
      if(source && swap.scrollTop!==list.scrollTop){
        swap.slot.y+=swap.scrollTop-list.scrollTop;
        swap.scrollTop=list.scrollTop;
      }
      if(shell.dataset.room!=="tape" || !deck.isConnected || shell.matches(".hidden,.deck-mini") || reducedMotion.matches)return finish();
      if(audio.error || shell.matches(".deck-off"))return finish(false);
      const dt=Math.min(65,Math.max(0,now-last));
      last=now;
      const ready=audio.readyState>=HTMLMediaElement.HAVE_FUTURE_DATA;
      rate+=((ready?1/1050:1/2100)-rate)*(1-Math.exp(-dt/95));
      progress+=dt*rate;
      if(progress>=1)return finish();
      if(outgoing && progress>=.5){
        outgoing=false;
        selectSlot(index);
        if(transfer!==swap)return;
      }
      swap.progress=progress;
      frame=requestAnimationFrame(step);
    }
    const on=(target,type,fn)=>target.addEventListener(type,fn,{signal:life.signal});
    on(document,"visibilitychange",()=>finish());
    on(window,"resize",()=>finish());
    on(audio,"error",()=>finish(false));
    on(audio,"play",()=>finish(false));
    on($("deck-power"),"click",()=>finish(false));
    timeout=setTimeout(()=>finish(),3200);
    frame=requestAnimationFrame(step);
  });
}

// The pointer sets the destination. The cassette must clear its slot first.
export let hand=null;
export function takeTape(node,track,index,x,y,exposed=0){
  hand?.cancel();
  const shell=$("now-playing-overlay"), row=node.closest(".candidate-item");
  const list=$("np-queue-list");
  const rect=node.closest(".candidate-item").getBoundingClientRect();
  const reveal=Math.min(3.2,Math.max(exposed,node.getBoundingClientRect().height)*4.93/rect.width);
  const slot={x:rect.left+rect.width/2,y:rect.bottom,width:rect.width,reveal,lip:4};
  let frame,last=performance.now(),action="hold",lift=0,dock=0,settle=0;
  const startScroll=list.scrollTop;
  // This hit target follows the moving cassette. Freeze it before lifting.
  const zone=shell.querySelector(".model-panel [data-part=lid]").getBoundingClientRect();
  const old=list.querySelector(".playing .shelf-media");
  const initial=shell.classList.contains("cassette-lifted") ? .16 :
    shell.classList.contains("cassette-open") ? .075 : 0;
  let near=false,px=x,py=y;
  function oldSlot(){
    if(!old?.isConnected)return null;
    const r=old.getBoundingClientRect(),bounds=list.getBoundingClientRect();
    const cy=r.bottom-4;
    return {x:r.left+r.width/2,width:r.width,reveal:(r.height-4)*4.93/r.width,
      y:Math.max(bounds.top+18,Math.min(bounds.bottom-18,cy))};
  }
  const life=new AbortController();
  document.addEventListener("visibilitychange",cancel,{signal:life.signal});
  window.addEventListener("resize",cancel,{signal:life.signal});
  const item=hand={node,track,index,slot,x,y,amount:0,lift:0,dock:0,cancel,
    vx:0,vy:0,px:x,py:y,eject:initial,oldSlot:oldSlot(),
    release(play){
      if(hand!==item || action!=="hold")return;
      action=play?"load":"return";
      item.play=play;
    }};
  function cancel(){
    if(hand!==item)return;
    hand=null;
    life.abort();
    cancelAnimationFrame(frame);
    old?.closest(".candidate-item")?.classList.remove("returning");
    row.classList.remove("empty-slot");
    shell.dispatchEvent(new Event("tape-paint"));
  }
  function tick(now){
    if(!node.isConnected || !list.clientWidth || shell.dataset.room!=="tape" ||
       document.hidden || shell.matches(".hidden,.deck-mini") || state.queue[index]!==track)return cancel();
    const dt=Math.max(0,Math.min(50,now-last));
    last=now;
    // Filter velocity in screen units per second. Position trails by only a few pixels.
    const blend=1-Math.exp(-dt/83);
    item.vx+=(Math.tanh((item.x-px)*.95/Math.max(1,dt))-item.vx)*blend;
    item.vy+=(Math.tanh((item.y-py)*.95/Math.max(1,dt))-item.vy)*blend;
    px=item.x;py=item.y;
    item.px=px-12*item.vx;
    item.py=py-12*item.vy;
    const margin=near?74:42;
    near=action==="load" || (action==="hold" && px>=zone.left-margin &&
      px<=zone.right+margin && py>=zone.top-margin && py<=zone.bottom+margin);
    // Hover stops at the open lid. Only a committed drop can eject the tape.
    // Clear the bay before the outgoing cassette starts moving.
    if(action==="load" && item.amount===1){
      lift=Math.min(1,lift+dt/290);
      item.lift=lift*lift*(3-2*lift);
    }
    const target=lift===1 ? .49 : near ? Math.max(initial,.075) : initial;
    item.eject+=Math.sign(target-item.eject)*Math.min(Math.abs(target-item.eject),dt/1420);
    if(action==="load" && old?.isConnected){
      item.oldSlot=oldSlot();
      old.closest(".candidate-item").classList.add("returning");
    }
    slot.y=rect.bottom+startScroll-list.scrollTop;
    item.amount=reducedMotion.matches ? Number(action!=="return") : Math.min(1,Math.max(0,item.amount+(action==="return"?-1:1)*dt/320));
    if(action==="return")slot.reveal+=(rect.height*4.93/rect.width-slot.reveal)*(1-Math.exp(-dt/65));
    if(action==="return" && !item.amount && item.eject===initial)return cancel();
    if(action==="load" && item.amount===1 && item.eject===.49){
      settle+=dt;
      dock=Math.min(1,Math.max(0,settle-75)/285);
      item.dock=dock*dock*(3-2*dock);
      if(dock===1){
        cancel();
        item.play();
        return;
      }
    }
    frame=requestAnimationFrame(tick);
  }
  row.classList.add("empty-slot");
  shell.dispatchEvent(new Event("tape-paint"));
  frame=requestAnimationFrame(tick);
  return item;
}
