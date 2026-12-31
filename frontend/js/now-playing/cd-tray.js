import { $, state, reducedMotion } from "../core/state.js";

let drive;
export const takeDisc=(...args)=>drive?.take(...args);
export const exchangeDisc=(...args)=>drive?.exchange(...args);

const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
const mix=(a,b,t)=>a+(b-a)*t;

export function mountTray({tray,disc,rails,vinyl=false},read,paint,panel,root,camera,point,stage,shelf){
  const shell=$("now-playing-overlay"),toggle=$("deck-cd");
  const options=read().options;
  let incoming=null;
  function detach(node){
    if(incoming.parent===root)return;
    incoming=shelf.take(node);
    incoming.visible=true;
  }
  const button=document.createElement("button");
  button.className="deck-touch";
  button.dataset.part="tray";
  button.setAttribute("aria-label",toggle.textContent);
  let inset=0,pressing=false;
  for(const type of ["pointerenter","pointerleave","pointerdown","pointerup","pointercancel"]){
    button.addEventListener(type,()=>{pressing=type==="pointerdown";paint();});
  }
  button.onclick=()=>toggle.click();
  if(!vinyl)panel.append(button);
  let open=0,drag=null,job=null,timeout,frameTime=0;
  const closed=tray?.position.z,travel=3.04;
  const front=tray?.children[0];
  const slot=i=>$("np-queue-list").querySelector('[data-slot="'+(i+1)+'"]');
  const parked=()=>vinyl?{x:-1.32,y:0,z:.66,tilt:0,size:1,yaw:0}:({x:tray.position.x,y:tray.position.y+.058*tray.scale.y,z:tray.position.z,tilt:-Math.PI/2,size:1});
  const visible=()=>!document.hidden && !shell.matches(".hidden,.deck-mini") && panel.clientWidth;
  const pose=(obj,p)=>{
    obj.position.set(p.x,p.y,p.z);
    obj.rotation.x=p.tilt;
    obj.rotation.y=p.yaw||0;
    obj.scale.setScalar(p.size);
  };
  const blend=(a,b,t)=>Object.fromEntries(Object.keys(b).map(k=>[k,mix(a[k]||0,b[k],ease(t))]));
  function project(x,y,size,tilt=0){
    const r=panel.getBoundingClientRect();
    const v=root.position.clone();
    const depth=root.localToWorld(v.set(0,0,4.2)).project(camera).z;
    v.set((x-r.left)*2/r.width-1,1-(y-r.top)*2/r.height,depth).unproject(camera);
    root.worldToLocal(v);
    return {x:v.x,y:v.y,z:v.z,size,tilt,yaw:0};
  }
  function sleeve(node){
    if(node && !node.isConnected)node=slot(Number(node.dataset.slot)-1);
    const r=node?.getBoundingClientRect(),list=$("np-queue-list").getBoundingClientRect();
    const panelRect=panel.getBoundingClientRect();
    if(!r?.width || !list.width)return project(panelRect.right-30,panelRect.top+panelRect.height*.45,0);
    const y=Math.max(list.top+21,Math.min(list.bottom-21,r.top+r.height/2));
    // Project the fully extracted 41px disc at the same size in either camera.
    const radius=vinyl?3.15:1.22;
    const depth=root.localToWorld(root.position.clone().set(0,0,4.2)).z;
    const perspective=vinyl?1:1-depth/camera.position.z;
    const size=20.5*15*perspective/(panelRect.width*root.scale.x*radius);
    const p=project(r.right-20.5+clearance,y,size,vinyl ? .23 : 0);
    if(vinyl)p.yaw=.05;
    return p;
  }
  const clearance=25;
  // Keep translation independent of the apparent radius and pitch. Both ends
  // meet the drawer projection with zero angular and radial velocity.
  function flight(from,to,progress){
    const p=blend(from,to,progress);
    const u=clamp(progress);
    const smooth=u*u*u*(10+u*(6*u-15));
    p.size=mix(from.size,to.size,smooth);
    p.tilt=mix(from.tilt,to.tilt,smooth);
    p.yaw=mix(from.yaw||0,to.yaw||0,smooth);
    return p;
  }
  const pull=shelf.pull;
  function reset(completed=false){
    clearTimeout(timeout);
    const node=job?.node || drag?.node;
    if(job && (completed || disc.parent!==root)){
      detach(node);
      if(disc.parent===root)shelf.recycle(disc);
      disc=incoming;
      disc.visible=true;
      pose(disc,parked());
      api.settled=true;
    }else if(incoming && incoming.parent===root){
      shelf.put(node,incoming,0);
    }
    shelf.release(node);
    shelf.unlock(node);
    shelf.unlock(job?.old);
    shelf.release(job?.old);

    job?.node?.classList.remove("cd-held");
    drag?.node.classList.remove("cd-held");
    job?.resolve?.(true);
    drag=job=null;
    toggle.disabled=false;
    incoming=null;
    stage(false);
    paint();
  }
  function near(x,y){
    const r=panel.getBoundingClientRect();
    const u=(x-r.left)/r.width,v=(y-r.top)/r.height;
    if(vinyl){
      const center=point(disc);
      return Math.hypot(u-center.x/100,(v-center.y/100)/1.38)<3.42*root.scale.x/15;
    }
    return u>.215 && u<.785 && v>.52 && v<1;
  }
  function take(node,index,x,y){
    if(job || drag || !visible())return;
    const initial=pull(node);
    incoming=shelf.get(node);
    const d={node,index,x,y,initial,start:sleeve(node),t:0,release(callback){
      if(d!==drag)return;
      if(callback && near(d.x,d.y) && state.queue[index]?.play_url){
        d.dropped=true;
        if(d.t<.2)d.commit=callback;
        else callback();
      }else{
        if(d.t<.2)d.partial=pull(node);
        d.back={...d.position};
        d.t=0;
        paint();
      }
    }};
    d.position=d.start;
    drag=d;
    node.classList.add("cd-held");
    toggle.disabled=true;
    paint();
    return d;
  }
  function exchange(previous,oldIndex,index,autoplay){
    const held=drag?.dropped && drag.index===index ? drag : null;
    if(job || (drag && !held))reset();
    if(!autoplay || !visible() || reducedMotion.matches || previous===state.queue[index]){
      if(held)reset();
      return null;
    }
    // Restored sessions deserialize the playing track separately from its row.
    const matches=t=>t && previous && (t===previous || (t.source===previous.source &&
      (previous.id!=null ? t.id===previous.id :
        previous.file_path ? t.file_path===previous.file_path : previous.play_url && t.play_url===previous.play_url)));
    const previousIndex=matches(state.queue[oldIndex]) ? oldIndex : state.queue.findIndex(matches);
    const old=previous && previousIndex>=0 ? slot(previousIndex) : null;
    const node=slot(index);
    if(previousIndex===index || !node?.getBoundingClientRect().width ||
       (previous && !old?.getBoundingClientRect().width) || node.closest(".queue-collapsed,.hidden")){
      if(held)reset();
      shelf.invalidate();
      return null;
    }
    shelf.reserve(old);
    incoming=held?incoming:shelf.get(node);
    drag=null;
    toggle.disabled=true;
    options.cdOpen=false;
    toggle.setAttribute("aria-pressed","false");
    return new Promise(resolve=>{
      const half=Math.ceil(state.queue.length/2);
      const flip=vinyl && !held && previousIndex>=0 && (previousIndex<half)!==(index<half);
      job={resolve,old,node,held:held?.position,previous,t:0,start:open,flip};
      if(held)node?.classList.add("cd-held");
      timeout=setTimeout(reset,7500);
      paint();
    });
  }
  function update(s){
    const dt=Math.min(.05,s.dt);
    if((job || drag) && !visible()){
      reset();
      open=0;
    }
    const j=job;
    if(j)j.t+=dt;
    const wait=vinyl ? .62:j ? Math.max(.22,(1-j.start)*.52) : 0;
    const insertAt=.17+.54;
    const out=j?.previous ? insertAt+.23 : 0;
    const t=j ? j.t-wait : 0;
    const loading=t-out;
    const approach=j?.held?.size>=.85 ? .43 : .56;
    const travelTime=loading-(j?.held?0:.24);
    // The arm and the tray use the same landing time reference.
    const load=travelTime-approach+.43;
    const hovering=drag && !drag.back && near(drag.x,drag.y);
    const goal=!vinyl && (options.cdOpen || hovering)?1:0;
    if(j){
      j.load=load;
      j.placed=load>=.62;
      if(loading>=0 && !j.held){
        if(travelTime<0){
          j.initial??=pull(j.node);
          shelf.slide(j.node,incoming,mix(j.initial,clearance,ease(loading/.24)));
        }else{
          j.node?.classList.add("cd-held");
          detach(j.node);
        }
      }
    }
    let settling=false;
    if(vinyl){
      api.hovering=hovering?Math.min(1,api.hovering+dt*7):0;
      panel.classList.toggle("changing-record",!!(j || drag));
    }else{
      if(j)open=mix(j.start,1,clamp(j.t/wait))*(1-clamp((load-.68)/.48));
      else open=s.reduced?goal:open+Math.sign(goal-open)*Math.min(Math.abs(goal-open),dt*2.1);
      // Short latch release, motor travel, then compression of the end stop.
      const extension=.042*ease(open/.12)+.966*ease((open-.18)/.74)-.008*ease((open-.92)/.08);
      // Keep the hit area stationary while taking up the latch slack.
      const target=!s.reduced && !job && !drag && goal===open && button.matches(":hover")
        ? (pressing ? .064 : .036) : 0;
      inset+=(target-inset)*(s.reduced?1:1-Math.exp(-dt*28));
      settling=Math.abs(inset-target)>.0003;
      if(!settling)inset=target;
      tray.position.z=closed+travel*extension-inset;
      rails.position.z=-.55+travel*extension*.52;
      if(frameTime!==open || !button.style.left){
        frameTime=open;
        const p=point(front);
        Object.assign(button.style,{left:p.x+"%",top:(p.y-4*open)+"%",width:(2.84*root.scale.x*100/15*camera.position.z/(camera.position.z-front.getWorldPosition(front.position.clone()).z))+"%",height:(6*tray.scale.y+10*open)+"%"});
        button.setAttribute("aria-expanded",String(open>.5));
      }
    }
    stage(!!(drag || j));
    const seat=parked();
    const lift=vinyl?{...seat,z:2.16}:{...seat,y:seat.y+.79,z:seat.z+.27};
    if(disc.parent===root){
      disc.visible=j ? !!out && t<insertAt : !!s.track;
      pose(disc,seat);
    }
    if(drag){
      const d=drag;
      d.t+=dt;
      if(d.back){
        const travel=d.partial==null ? .52 : 0;
        if(d.t<travel)d.position=flight(d.back,sleeve(d.node),d.t/travel);
        else{
          shelf.slide(d.node,incoming,mix(d.partial??clearance,0,ease((d.t-travel)/.21)));
          if(d.t>=travel+.21){reset();return true;}
        }
      }else if(d.t<.2){
        shelf.slide(d.node,incoming,mix(d.initial,clearance,ease(d.t/.2)));
      }else{
        detach(d.node);
        if(d.commit){
          pose(incoming,d.position);
          shelf.flush();
          d.commit();
          return true;
        }
        const margin=vinyl?Math.min(innerHeight*.33,panel.clientWidth*root.scale.x*3.15/15):panel.clientWidth*.11;
        const target=project(Math.min(innerWidth-margin,Math.max(margin,d.x)),
          Math.min(innerHeight-margin,Math.max(margin,d.y)),.94,vinyl ? .11:-.3);
        const follow=1-Math.exp(-dt*18);
        target.yaw=Math.max(-.24,Math.min(.24,(target.x-d.position.x)*.12));
        // Sample pointer inertia only for the destination. Never recursively
        // scale the disc toward full size on each pointer frame.
        d.follow??={...target};
        for(const key of ["x","y","z","yaw"])d.follow[key]=mix(d.follow[key],target[key],follow);
        d.position=flight(d.start,d.follow,(d.t-.2)/.52);
      }
      if(incoming.parent===root)pose(incoming,d.position);
    }else if(j){
      if(t>0 && t<out){
        if(t<insertAt)pose(disc,t<.17 ? blend(seat,lift,t/.17) : flight(lift,sleeve(j.old),(t-.17)/.54));
        else if(j.old){
          shelf.slide(j.old,disc,clearance*(1-ease((t-insertAt)/.23)));
        }
      }
      if(loading>=0 && j.old){
        if(disc.parent===root)shelf.put(j.old,disc,0);
      }
      if(j.held && !j.rest){
        const r=panel.getBoundingClientRect();
        const radius=3.15*root.scale.x*r.width/15;
        j.rest=vinyl ? project(Math.max(radius+10,r.left+r.width*.27),
          Math.max(radius+80,r.top+r.height*.17),.94,.08) :
          {x:-2.84,y:.42,z:4.2,size:.94,tilt:-.38,yaw:.09};
        j.rest.size=Math.max(j.held.size,j.rest.size);
      }
      if(incoming.parent===root){
        const start=j.rest||sleeve(j.node);
        const position=travelTime<0 && j.held ? flight(j.held,start,j.t/.46) :
          travelTime>=approach ? blend(lift,seat,(travelTime-approach)/.19) :
          flight(start,lift,travelTime/approach);
        if(j.flip && travelTime>=0 && travelTime<approach){
          const phase=ease(travelTime/approach);
          position.yaw+=Math.PI*(1-phase);
          position.z+=2.2*Math.sin(Math.PI*phase);
        }
        pose(incoming,position);
      }
      if(load>=(vinyl?1.26:1.18)){
        reset(true);
        return true;
      }
    }
    if(job || drag)shelf.flush();
    return settling || !!job || !!drag || goal!==open;
  }
  const api={take,exchange,update,hovering:0,
    get current(){return disc;},
    get incoming(){return incoming;},
    get motion(){return job;},
    get heldTrack(){return drag?state.queue[drag.index]:job?state.currentTrack:null;},
    dispose(){if(drive===api)drive=null;reset();shelf.dispose();}
  };
  drive=api;
  return api;
}
