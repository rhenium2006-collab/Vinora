import { bindMixer } from "./mixer.js";
import { EQ_FREQS } from "../player/equalizer.js";
import { discShelf } from "./disc-shelf.js";
import { mountTray } from "./cd-tray.js";
import { transfer, hand } from "./tape-transfer.js";
// Local geometry in centimetre-like units. The face lies in XY, towards +Z.
import { bindDeck } from "./deck-touch.js";
import * as T from "../vendor/three.module.min.js";
import { RoundedBoxGeometry } from "../vendor/RoundedBoxGeometry.js";

function texture(w,h,paint) {
  const canvas=document.createElement("canvas");
  canvas.width=w; canvas.height=h;
  paint(canvas.getContext("2d"),w,h);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function finish(color,metalness=.1,roughness=.46,map=null) {
  return new T.MeshStandardMaterial({color,metalness,roughness,map});
}

function group(parent,x=0,y=0,z=0) {
  const g=new T.Group();
  parent.add(g); g.position.set(x,y,z);
  return g;
}

function mesh(parent,geometry,material,x,y,z) {
  const obj=new T.Mesh(geometry,material);
  parent.add(obj); obj.position.set(x,y,z);
  obj.castShadow=obj.receiveShadow=true;
  return obj;
}
function box(p,m,x,y,z,w,h,d,r=.04) {
  // Sub-pixel bevels cost hundreds of triangles on each tick or grille bar.
  const edge=Math.min(r,w/2,h/2,d/2);
  const geometry=edge<.011 ? new T.BoxGeometry(w,h,d)
    : new RoundedBoxGeometry(w,h,d,edge<.05?1:2,r);
  return mesh(p,geometry,m,x,y,z);
}
function disk(p,m,x,y,z,r,d) {
  const geo=new T.CylinderGeometry(r,r,d,r>1?112:r>.4?48:r>.15?32:20);
  geo.rotateX(Math.PI/2);
  return mesh(p,geo,m,x,y,z);
}
function rim(p,m,x,y,z,r,t=.02) {
  return mesh(p,new T.TorusGeometry(r,t,t>.035?8:6,r>1?96:r>.4?56:32),m,x,y,z);
}
function pipe(p,m,path,r) {
  const line=new T.CatmullRomCurve3(path.map(v=>new T.Vector3(...v)));
  return mesh(p,new T.TubeGeometry(line,64,r,12,false),m,0,0,0);
}
function decal(p,map,x,y,z,w,h) {
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  const obj=mesh(p,new T.PlaneGeometry(w,h),mat,x,y,z);
  obj.castShadow=obj.receiveShadow=false;
  return obj;
}
function print(p,text,x,y,z,w,h,color="#eee3ca",font="bold Arial") {
  const map=texture(Math.max(96,Math.min(1300,Math.round(w/h*128))),128,(c,W,H)=>{
    c.font=font.replace(" "," 94px ");
    c.fillStyle=color;c.textAlign="center";c.textBaseline="middle";
    c.fillText(text,W/2,H*.53,W*.92);
  });
  return decal(p,map,x,y,z,w,h);
}
function grain(wood) {
  return texture(1024,512,(c,w,h)=>{
    c.fillStyle=wood?"#854424":"#b5bec5"; c.fillRect(0,0,w,h);
    let seed=47;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    for(let i=0;i<4000;i++) {
      const y=rand()*h,x=rand()*w;
      c.strokeStyle=rand()<.47?"#23090024":"#ffd09421";
      if(!wood)c.strokeStyle=rand()<.5?"#ffffff19":"#26374512";
      c.lineWidth=rand()*(wood?2:.8);
      c.beginPath();c.moveTo(x,y);
      if(wood)c.bezierCurveTo(x+90,y+8*Math.sin(y/23),x+146,y-8,x+rand()*570,y+4);
      else c.lineTo(x+rand()*350,y);
      c.stroke();
    }
  });
}
// Satin aluminium with a broad reflection across the grain.
function satin(tint=0xffffff){
  const map=grain(false);
  const c=map.image.getContext("2d");
  const band=c.createLinearGradient(0,0,1024,100);
  ["#656b76","#ffffff","#a9adb7","#f7f3eb","#888d97"].forEach((color,i)=>band.addColorStop(i/4,color));
  c.globalAlpha=.46;
  c.fillStyle=band;
  c.fillRect(0,0,1024,512);
  return finish(tint,.49,.32,map);
}
function equipment(root,controls,machined=false) {
  const black=finish(0x18191c,.28),silver=finish(0xd8dce0,.82,.23);
  const brass=finish(0xe3b474,.8,.28),rubber=finish(0x08090b,0,.72);
  const keyMetal=machined?satin():null;
  const ivory=finish(0xf8e8c2,.2),orange=finish(0xee5221,.24,.29);
  function screw(x,y,z) {
    disk(root,black,x,y,z,.079,.04);
    disk(root,silver,x,y,z+.02,.059,.04);
    box(root,black,x,y,z+.043,.094,.014,.006).rotation.z=x+y;
  }
  function volume(x,y,z,r,m) {
    const g=group(root,x,y,z);
    disk(g,rubber,0,0,0,r*1.22,.07);
    rim(g,m,0,0,.05,r*1.16,.024);
    disk(g,m,0,0,.2,r,.34);
    const ridges=new T.InstancedMesh(new T.BoxGeometry(.017,r*.07,.27),m,80);
    for(let i=0;i<80;i++){
      const a=i*Math.PI/40;
      ridges.setMatrixAt(i,new T.Matrix4().makeRotationZ(a).setPosition(-r*Math.sin(a),r*Math.cos(a),.2));
    }
    g.add(ridges);
    disk(g,black,0,0,.385,r*.87,.044);
    rim(g,m,0,0,.41,r*.81,.013);
    const lathe=texture(256,256,c=>{
      c.translate(128,128);
      for(let i=0;i<360;i++) {
        c.rotate(Math.PI/180);
        c.fillStyle="rgba(255,245,224,"+(.025+.25*Math.pow(Math.cos(i*Math.PI/180+.72),8))+")";
        c.fillRect(0,0,99,2);
      }
      for(let r=4;r<100;r+=3){
        c.strokeStyle="#ffffff16";c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
      }
    });
    const sheen=decal(g,lathe,0,0,.412,2*r,2*r);
    controls.sheen=sheen;
    const pointer=group(g,0,0,.425);
    box(pointer,ivory,0,r*.56,0,.046,r*.46,.02);
    controls.volume=pointer;
    return pointer;
  }
  function buttons(x,y,z,w,h,m,accent,round=false) {
    ["prev","play","next"].forEach((id,i)=>{
      const g=group(root,x+(i-1)*w,y,z);
      const cap=i===1?accent:(keyMetal||m);
      let keycap;
      if(round) {
        disk(g,rubber,0,0,0,h*.54,.07);
        keycap=disk(g,cap,0,0,.12,h*.46,.21);
        rim(g,brass,0,0,.21,h*.43,.016);
      } else {
        box(g,rubber,0,0,0,w,h+.09,.1,machined ? .014:.06);
        keycap=box(g,cap,0,0,.14,w*.91,h,.23,machined ? .016:.065);
        if(machined)box(g,silver,0,h*.47,.25,w*.85,.009,.009,0);
      }
      const top=group(g,0,0,round ? .23 : .264);
      if(machined)top.scale.setScalar(.78);
      top.userData.keycap=keycap;
      controls[id]=top;
      const ink=cap===black?ivory:black;
      const tri=new T.Shape();
      tri.moveTo(-.085,-.116);tri.lineTo(.115,0);tri.lineTo(-.085,.116);
      const icon=mesh(top,new T.ShapeGeometry(tri),ink,0,0,0);
      if(i===0)icon.rotation.z=Math.PI;
      if(i!==1)box(top,ink,i===0?-.135:.135,0,0,.035,.23,.012);
      else {
        const pause=group(top);
        for(const side of [-1,1])box(pause,ink,.065*side,0,0,.066,.22,.016);
        controls.playState=on=>{icon.visible=!on;pause.visible=on;};
      }
    });
  }
  return {black,silver,brass,rubber,ivory,orange,screw,volume,buttons};
}

function vinyl(root,controls) {
  root.rotation.set(-.23,-.05,0,"YXZ");
  const {black,silver,brass,rubber,ivory,screw,volume,buttons}=equipment(root,controls,true);
  const plate=group(root,-1.32,0,.14);
  disk(plate,rubber,0,0,.09,3.36,.18);
  disk(plate,satin(),0,0,.29,3.29,.27);
  rim(plate,silver,0,0,.426,3.266,.023);
  rim(plate,brass,0,0,.156,3.321,.016);
  for(let i=0;i<3;i++)rim(plate,black,0,0,.21+i*.075,3.284,.018);
  disk(plate,black,0,0,.45,3.23,.09);
  const record=finish(0x101014,.18,.56);
  const lines=texture(1024,1024,c=>{
    c.translate(512,512);
    for(let r=175;r<510;r+=3) {
      c.lineWidth=r%55<4?3:1;c.strokeStyle=r%55<4?"#010103cf":"#a4adc238";
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
    }
    for(let i=0;i<360;i++){
      c.fillStyle="rgba(200,210,230,"+(.21*Math.pow(Math.cos((i-31)*Math.PI/180),30))+")";
      c.beginPath();c.moveTo(0,0);c.arc(0,0,508,i*Math.PI/180,(i+1.2)*Math.PI/180);c.fill();
    }
  });
  function makeRecord(refresh=()=>{}){
    const body=group(root,-1.32,0,.66);
    disk(body,record,0,0,0,3.15,.068);
    const reverse=group(body,0,0,-.055);
    reverse.rotation.y=Math.PI;
    disk(reverse,finish(0xc69048),0,0,0,1.04,.026);
    rim(reverse,brass,0,0,.017,.98,.012);
    print(reverse,"Vinora",0,.44,.03,1.42,.43,"#271c16","italic Georgia");
    const grooves=decal(body,lines,0,0,.037,6.3,6.3);
    const label=group(body,0,0,.055);
    disk(label,finish(0xac3822),0,0,0,1.04,.026);
    rim(label,brass,0,0,.017,.98,.012);
    print(label,"Vinora",0,.5,.03,1.42,.43,"#ffeac7","italic Georgia");
    print(label,"STEREO    •    LP",0,-.46,.03,1.24,.15);
    const art=texture(512,512,()=>{});
    const sticker=decal(label,art,0,0,.045,1.93,1.93);
    sticker.visible=false;
    let cover,loader;
    function updateCover(url){
      if(url===cover)return;
      cover=url;
      sticker.visible=false;
      if(loader)loader.onload=null;
      if(!url)return;
      const image=loader=new Image();
      image.crossOrigin="anonymous";
      image.onload=()=>{
        const side=Math.min(image.naturalWidth,image.naturalHeight);
        if(!side)return;
        const c=art.image.getContext("2d");
        c.clearRect(0,0,512,512);
        c.save();
        c.beginPath();c.arc(256,256,254,0,Math.PI*2);c.clip();
        c.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,512,512);
        c.restore();
        art.needsUpdate=true;
        sticker.visible=true;
        refresh();
        controls.repaint();
      };
      image.src=url;
    }
    body.record={label,grooves,updateCover,dispose(){if(loader)loader.onload=null;}};
    return body;
  }
  const original=makeRecord();
  controls.discs={disc:original,create:makeRecord,vinyl:true};
  controls.cleanup=()=>controls.drive.current.record.dispose();
  disk(plate,silver,0,0,.666,.085,.22);
  const pivot=group(root,3.17,2.05,.13);
  disk(pivot,black,0,0,.17,.76,.34);
  disk(pivot,brass,0,0,.4,.67,.13);
  disk(pivot,black,0,0,.63,.51,.34);
  // Bearing yoke and cueing saddle support the moving arm.
  const arm=group(pivot,0,0,.78);
  for(const side of [-1,1]){
    box(pivot,brass,side*.39,0,.73,.105,.29,.39,.045);
    disk(pivot,silver,side*.4,0,.82,.1,.18).rotation.y=Math.PI/2;
    box(root,brass,3.19+side*.16,-.82,.86,.064,.22,.29,.02);
  }
  box(root,rubber,3.19,-.82,.79,.39,.24,.065);
  disk(root,brass,3.19,-.82,.19,.32,.12);
  pipe(arm,silver,[[0,.92,0],[0,0,0],[0,-2.4,0],[-.09,-3.42,0],[-.47,-4.05,-.085]],.091);
  disk(arm,silver,0,0,.075,.355,.19);
  disk(arm,black,0,0,.18,.27,.04);
  for(let i=0;i<6;i++)disk(arm,i%2?black:silver,0,.6+i*.1,0,.29,.105).rotation.x=Math.PI/2;
  const head=group(arm,-.57,-4.18,-.1);
  head.rotation.z=-.52;
  box(head,black,0,0,0,.46,.8,.22);
  box(head,brass,0,-.07,-.17,.31,.55,.15);
  box(head,ivory,0,-.24,-.26,.08,.12,.07);
  box(head,silver,.4,0,.03,.54,.047,.045);
  box(root,black,3.19,-.82,.45,.48,.29,.63);
  box(root,satin(0xffdec0),1.45,3.02,.165,2.24,.63,.069,.014);
  print(root,"Vinora",1.45,3.02,.204,2,.52,"#3f2411","italic Georgia");
  print(root,"33 ⅓    •    45",3.1,-2.31,.145,1.85,.21);
  disk(root,black,4.28,.55,.16,.125,.085);
  const lamp=finish(0xd34c19);
  disk(root,lamp,4.28,.55,.218,.081,.055);
  print(root,"POWER",4.28,.23,.15,.72,.16);
  volume(4.06,-1.47,.18,.45,brass);
  box(root,satin(0x777a80),3.16,-2.96,.105,2.63,.79,.09,.018);
  buttons(3.16,-2.96,.19,.83,.57,silver,satin(0xffcb98));
  // Match the transport width and the separate seek display's brass bezel.
  box(root,black,3.16,-3.81,.16,2.63,.59,.16,.045);
  box(root,brass,3.16,-3.81,.239,2.53,.51,.025,.012);
  const trace=texture(480,96,()=>{});
  trace.generateMipmaps=false;
  trace.minFilter=T.LinearFilter;
  decal(root,trace,3.16,-3.81,.256,2.47,.46).material.toneMapped=false;
  const consoleCtx=trace.image.getContext("2d");
  consoleCtx.setTransform(2,0,0,2,0,0);
  let traceRevision=-1;
  const gold=consoleCtx.createLinearGradient(0,0,0,48);
  gold.addColorStop(0,"#ffc36699");
  gold.addColorStop(1,"#db772000");
  function vinylTrace(levels){
    consoleCtx.fillStyle="#170f09";
    consoleCtx.fillRect(0,0,240,48);
    consoleCtx.fillStyle="#50351d";
    for(let x=8;x<240;x+=8)consoleCtx.fillRect(x,3,.5,42);
    for(let y=9;y<=45;y+=9)consoleCtx.fillRect(0,y,240,.5);
    if(!levels.some(Boolean))return;
    consoleCtx.beginPath();
    consoleCtx.moveTo(0,45-levels[0]*41);
    for(let i=0;i<levels.length-1;i++){
      const x=i*8+4,y=45-levels[i]*41;
      consoleCtx.quadraticCurveTo(x,y,x+4,45-(levels[i]+levels[i+1])*20.5);
    }
    consoleCtx.lineTo(240,45-levels[levels.length-1]*41);
    consoleCtx.lineWidth=2;
    consoleCtx.strokeStyle="#ffd990";
    consoleCtx.stroke();
    consoleCtx.lineTo(240,48);
    consoleCtx.lineTo(0,48);
    consoleCtx.fillStyle=gold;
    consoleCtx.fill();
  }
  // Recess the time display below the platter in deck coordinates.
  box(root,black,-1.32,-3.81,.16,3.12,.59,.16,.045);
  box(root,brass,-1.32,-3.81,.239,3.02,.51,.025,.012);
  const display=texture(720,112,()=>{});
  decal(root,display,-1.32,-3.81,.256,2.96,.46);
  controls.timeDisplay=text=>{
    const c=display.image.getContext("2d");
    c.fillStyle="#050504";c.fillRect(0,0,720,112);
    if(text){
      c.font="600 66px monospace";c.textAlign="center";c.textBaseline="middle";
      c.fillStyle=c.shadowColor="#ffbb67";c.shadowBlur=8;c.fillText(text,360,58,678);
      c.shadowBlur=0;
    }
    display.needsUpdate=true;
    controls.repaint?.();
  };
  controls.timeDisplay("");
  Object.assign(controls,{plate,arm,head});
  let angle=0,lift=0,lastTurn=0,speed=0;
  return (s,dt)=>{
    if(traceRevision!==s.spectrum.revision){
      traceRevision=s.spectrum.revision;
      vinylTrace(s.spectrum.tape);
      trace.needsUpdate=true;
    }
    const moving=controls.drive.update(s);
    const change=controls.drive.motion;
    const current=controls.drive.current.record;
    const next=controls.drive.incoming?.record;
    if(controls.drive.settled){
      controls.drive.settled=false;
      speed=s.options.rpm;
    }
    const {label,grooves}=current;
    current.updateCover((change ? change.previous : s.track)?.cover);
    next?.updateCover(controls.drive.heldTrack?.cover);
    if(change && !change.started){
      Object.assign(change,{started:true,angle,lift});
    }
    if(change && change.placed && next){
      next.label.rotation.z-=dt*s.options.rpm*Math.PI/30;
    }
    lamp.emissive.setHex(s.playing && !s.options.dark?0xff5b0a:0);
    label.rotation.z-=s.touch.turn-lastTurn;
    lastTurn=s.touch.turn;
    const rpm=s.running ? s.options.rpm : 0;
    if(s.reduced || s.touch.dragging)speed=0;
    else speed+=(rpm-speed)*(1-Math.exp(-dt*(rpm?5:3.8)));
    label.rotation.z-=dt*speed*Math.PI/30;
    grooves.rotation.z=.12*s.lightX+.034*Math.sin(label.rotation.z);
    const engaged=s.touch.cue ? 1 : s.touch.arm ?? (s.touch.dragging ? Math.min(1,Math.abs(angle)/.445) : Number(s.playing));
    const target=engaged*(-.445-.37*s.progress);
    const distance=Math.abs(target-angle);
    const raised=!s.reduced && (s.touch.cue || distance>.026) ? 1 : 0;
    lift+=((s.reduced?0:raised)-lift)*(s.reduced?1:1-Math.exp(-dt*16));
    if(s.touch.cue)angle=target;
    else if(s.reduced || !raised || lift>.7) angle+=(target-angle)*(s.reduced?1:1-Math.exp(-dt*7));
    if(change){
      const ramp=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
      const {t,load}=change;
      angle=change.angle*(1-ramp((t-.15)/.34))-.445*ramp((load-.71)/.34);
      lift=change.lift+(1-change.lift)*ramp(t/.14)-ramp((t-.49)/.11)
        +ramp((load-.59)/.12)-ramp((load-1.07)/.17);
    }else if(controls.drive.hovering)lift=Math.max(lift,controls.drive.hovering);
    arm.rotation.z=angle;
    const ready=!s.reduced && !change && !s.playing && !s.touch.dragging && ["arm","needle"].includes(s.touch.hover);
    const pitch=-.085*lift-(ready ? .016 : 0);
    arm.rotation.x+=(pitch-arm.rotation.x)*(ready?1-Math.exp(-dt*26):1);
    return Math.abs(pitch-arm.rotation.x)>.0002 || moving || Math.abs(target-angle)>.001 || Math.abs(raised-lift)>.002 || (!s.running && speed>.04);
  };
}

function tape(root,controls) {
  root.rotation.set(-.11,0,0,"YXZ");
  const {black,silver,brass,rubber,orange,ivory,screw,volume,buttons}=equipment(root,controls);
  const alloy=finish(0xffffff,.58,.37,grain(false));
  const blue=finish(0x173d62,.42,.29);
  box(root,alloy,0,-3.31,.3,5.76,1.36,.28,.08);
  for(const x of [-2.72,2.72])screw(x,-3.31,.45);
  box(root,blue,0,.78,.68,5.48,4.27,.16,.08);
  box(root,rubber,0,.83,.78,5.16,3.84,.12);
  box(root,rubber,0,.89,.805,4.91,3.35,.05);
  for(const x of [-1.27,1.27]){
    disk(root,silver,x,.59,.85,.29,.04);
    disk(root,black,x,.59,.88,.16,.02);
  }
  // Separate hinge and spindle. The tape clears the frame before it turns.
  const tray=group(root,0,-1.12,1.91);
  const pivot=group(root,0,.89,1.35);
  controls.tapeCentre=pivot;
  const shellEdge=finish(0x535966,.32,.29);
  // Two moulded halves and a recessed seam, visible as the cassette turns.
  box(pivot,shellEdge,0,0,.119,4.91,3.35,.218,.068);
  box(pivot,black,0,0,-.266,4.91,3.35,.502,.068);
  // Rear moulding and the two write-protect recesses on the upper edge.
  box(pivot,shellEdge,0,1.655,-.45,4.77,.045,.062,.014);
  box(pivot,finish(0x78818a,.28,.35),0,1.68,.112,4.72,.017,.043,.007);
  for(const side of [-1,1]){
    box(pivot,rubber,side*1.78,1.68,-.228,.47,.022,.29,.01);
    box(pivot,shellEdge,side*1.78,1.694,-.32,.37,.012,.074,.005);
  }
  for(const x of [-2.28,2.28])for(const y of [-1.48,1.48]){
    disk(pivot,rubber,x,y,.242,.078,.02);
    disk(pivot,silver,x,y,.254,.049,.012);
    box(pivot,black,x,y,.262,.066,.012,.006,.002);
  }
  const faceplate=box(pivot,black.clone(),0,0,.207,4.85,3.29,.052,.026);
  faceplate.name="housing";
  // Head bridge with openings for the capstans and alignment pins.
  const bridge=new T.Shape();
  bridge.moveTo(-1.78,-1.74);bridge.lineTo(1.78,-1.74);
  bridge.lineTo(1.59,-1.11);bridge.lineTo(-1.59,-1.11);bridge.closePath();
  function aperture(shape,x,y,r){
    const hole=new T.Path();
    hole.absarc(x,y,r,0,Math.PI*2,true);
    shape.holes.push(hole);
  }
  for(const x of [-1.34,-.89,0,.89,1.34]){
    const y=x===0?-1.3:-1.49,r=Math.abs(x)>1?.112:.084;
    aperture(bridge,x,y,r);
    disk(pivot,rubber,x,y,.245,r+.013,.012);
  }
  const mould={depth:.105,bevelThickness:.012,bevelSize:.012,bevelSegments:1,curveSegments:12};
  mesh(pivot,new T.ExtrudeGeometry(bridge,mould),shellEdge,0,0,.256);
  for(const side of [-1,1]){
    for(let i=0;i<6;i++)box(pivot,shellEdge,side*1.98,-1.21-i*.048,.24,.32,.016,.012);
  }
  // The tape passes behind five edge openings, with a pressure pad in the centre.
  box(pivot,rubber,0,-1.706,-.04,3.55,.044,.72);
  const tapeY=-1.779,tapeThickness=.016,guideRadius=.14;
  // Keep the roller tangent to the inner side of the tape with a small clearance.
  const guideY=tapeY+tapeThickness/2+guideRadius+.004;
  box(pivot,finish(0xc48657,.34,.46),0,tapeY,-.045,3.36,tapeThickness,.215);
  box(pivot,shellEdge,0,-1.73,-.39,3.55,.12,.07);
  for(const side of [-1,1]){
    disk(pivot,silver,side*1.43,guideY,-.045,guideRadius,.18);
    for(const x of [.54,.95,1.72])box(pivot,black,x*side,-1.756,-.025,.139,.144,.75,.018);
  }
  box(pivot,brass,0,-1.747,-.048,.57,.04,.31);
  print(pivot,"VINORA   /   TYPE II",0,-1.57,.379,1.26,.13);
  for(const sign of [-1,1]){
    box(pivot,shellEdge,sign*2.36,0,.235,.036,2.94,.022,.01);
    for(let k=-4;k<=4;k++)box(pivot,rubber,sign*2.455,k*.092,.106,.015,.028,.108,.006);
  }
  box(pivot,rubber,0,0,0,4.93,3.37,.045,.02);
  const cassette=group(pivot,0,-.89,-.70);
  const firstPart=root.children.length;
  controls.lid=box(root,ivory,0,1.75,.94,4.46,.99,.04);
  const stripe=box(root,orange.clone(),0,1.36,.97,4.45,.16,.04);
  print(root,"♪", -2.045,1.83,.973,.26,.36,"#22232a");
  print(root,"C90",1.94,1.86,.973,.45,.26,"#33343b");
  const title=print(root,"HIGH BIAS   •   TYPE II",-.10,1.85,.974,3.52,.72,"#282832");
  function writeName(name,map=title.material.map){
    if(name===map.name)return;
    map.name=name;
    const c=map.image.getContext("2d");
    const {width,height}=map.image;
    c.clearRect(0,0,width,height);
    c.fillStyle="#222832";c.textAlign="center";c.textBaseline="middle";
    const text=name.trim(),fits=line=>c.measureText(line).width<=width-8;
    c.font="bold 52px sans-serif";
    if(fits(text)){
      c.fillText(text,width/2,height/2);
    }else{
      const chars=Array.from(text);
      let first,second;
      const subtitle=chars.findIndex(ch=>ch==="(" || ch==="（");
      if(subtitle>0){
        for(const size of [48,45,42,39]){
          c.font="bold "+size+"px sans-serif";
          const main=chars.slice(0,subtitle).join("").trim(),sub=chars.slice(subtitle).join("");
          if(fits(main) && fits(sub)){first=main;second=sub;break;}
        }
      }
      for(const size of [48,45,42,39]){
        if(first && fits(second))break;
        c.font="bold "+size+"px sans-serif";
        let cut=1;
        while(cut<chars.length && fits(chars.slice(0,cut+1).join("")))cut++;
        // Keep a subtitle or a whole word together when both lines fit.
        for(let i=cut;i>0;i--){
          if(!fits(chars.slice(i).join("").trim()))break;
          if(/[（(]/.test(chars[i]) || /\s/.test(chars[i-1])){cut=i;break;}
        }
        first=chars.slice(0,cut).join("").trim();
        second=chars.slice(cut).join("").trim();
        if(fits(second))break;
      }
      if(!fits(second)){
        const tail=Array.from(second).slice(0,80);
        while(tail.length && !fits(tail.join("")+"…"))tail.pop();
        second=tail.join("")+"…";
      }
      if(!second){c.fillText(first,width/2,height/2);map.needsUpdate=true;return;}
      c.fillText(first,width/2,height*.275);
      c.fillText(second,width/2,height*.735);
    }
    map.needsUpdate=true;
  }
  // Recessed spool sockets and a central inspection window.
  const plate=new T.Shape();
  plate.moveTo(-2.19,-.97);plate.lineTo(2.19,-.97);
  plate.lineTo(2.19,.25);plate.lineTo(-2.19,.25);plate.closePath();
  const windowCut=new T.Path();
  windowCut.moveTo(-.69,-.61);windowCut.lineTo(-.69,.01);
  windowCut.lineTo(.69,.01);windowCut.lineTo(.69,-.61);windowCut.closePath();
  plate.holes.push(windowCut);
  const reels=[];
  box(pivot,finish(0xaaa89c),0,-.30,.245,1.45,.70,.015);
  for(const x of [-1.27,1.27]){
    aperture(plate,x,-.30,.472);
    // Only the inner arc of each winding can be seen through the window.
    const roll=mesh(root,new T.CircleGeometry(.995,24,(x<0?0:Math.PI)-.59,1.18),
      finish(0x573326),x,.59,.963);
    roll.name=x<0?"supply":"takeup";
    for(const r of [.88,.94,.98]){
      mesh(roll,new T.RingGeometry(r,r+.009,24,1,(x<0?0:Math.PI)-.59,1.18),
        finish(0x311c17),0,0,.004);
    }
    disk(root,rubber,x,.59,.976,.48,.017);
    const hub=group(root,x,.59,.99);
    disk(hub,ivory,0,0,.013,.355,.036);
    disk(hub,rubber,0,0,.039,.276,.027);
    for(let i=0;i<6;i++){
      const tooth=group(hub);tooth.rotation.z=i*Math.PI/3;
      box(tooth,ivory,0,.244,.062,.083,.108,.031);
    }
    rim(root,black,x,.59,1.107,.474,.024);
    controls[x<0?"left":"right"]=hub;
    reels.push({roll,hub});
  }
  mesh(pivot,new T.ExtrudeGeometry(plate,{...mould,depth:.125,curveSegments:24}),
    finish(0x242832,.22,.38),0,0,.27);
  const pane=texture(320,144,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,w,h);
    for(const [t,alpha] of [[0,.26],[.32,.05],[.33,.22],[.58,.03],[1,.16]])
      g.addColorStop(t,"rgba(221,241,255,"+alpha+")");
    c.fillStyle=g;c.fillRect(0,0,w,h);
    c.fillStyle="#eee4ca";
    for(let i=0;i<=10;i++)c.fillRect(10+i*30,h-(i%5?13:27),3,27);
  });
  decal(pivot,pane,0,-.30,.387,1.37,.61);
  for(let i=0;i<3;i++)box(pivot,[orange,brass,ivory][i],0,-.832-i*.049,.416,3.98,.03,.012);
  const reflection=texture(512,256,(c,w,h)=>{
    const grad=c.createLinearGradient(0,0,w,h);
    for(const [offset,opacity] of [[0,.18],[.28,.025],[.281,.16],[.45,.08],[.451,.01],[1,.1]])
      grad.addColorStop(offset,"rgba(196,229,255,"+opacity+")");
    c.fillStyle=grad;c.fillRect(0,0,w,h);
  });
  for(const part of root.children.slice(firstPart))cassette.add(part);

  // Clip only the cassette at the lip of the drawer, never the chassis.
  const lip=new T.Plane(new T.Vector3(0,1,0).normalize(),100);
  const finishes=new Map();
  pivot.traverse(part=>{
    if(!part.material)return;
    const original=part.material;
    if(!finishes.has(original)){
      const m=original.clone();
      m.clippingPlanes=[lip];m.clipShadows=true;
      finishes.set(original,m);
    }
    part.material=finishes.get(original);
  });
  // Tape cross-section is conserved as the take-up reel fills.
  function windRoll(roll,fraction){
    const radius=Math.sqrt(.49+.62*Math.max(0,Math.min(1,fraction)));
    roll.scale.set(radius,radius,1);
    return radius;
  }
  const colors=[0xdd6539,0x429d99,0xd49d41];
  const housings=[0x343338,0x284658,0x917047];
  // One live drawer scene. Objects leave this scene for the deck during a drag.
  const list=document.getElementById("np-queue-list");
  const rack=new T.Scene(),lens=new T.OrthographicCamera(0,1,0,-1,.1,5000);
  lens.position.z=2500;
  rack.environment=root.parent.environment;
  const lamp=new T.DirectionalLight(0xfff2e0,2);
  lamp.position.set(-4,6,10);
  rack.add(lamp,new T.HemisphereLight(0xfff6ed,0x8293aa,1));
  const drawer=new T.WebGLRenderer({alpha:true,antialias:true});
  drawer.localClippingEnabled=true;
  drawer.setPixelRatio(Math.min(devicePixelRatio,2));
  const layer=drawer.domElement;
  layer.className="live-tapes";
  layer.setAttribute("aria-hidden","true");
  list.after(layer);
  const active=new Map(),pool=[];
  const pitchAngle=.48;
  const topEdge=1.675*Math.cos(pitchAngle)+.517*Math.sin(pitchAngle);
  // Shared moulded partitions. The front rail masks the tape below its slot.
  const divider=new T.Group();
  const enamel=finish(0x293441,.34,.42),lining=finish(0x0c121b,.04,.83);
  // Rack coordinates are pixels. Only the outer lip needs a rounded edge.
  function railBox(parent,m,x,y,z,w,h,d,r){
    const shape=r>=1.2 ? new RoundedBoxGeometry(w,h,d,1,r) : new T.BoxGeometry(w,h,d);
    return mesh(parent,shape,m,x,y,z);
  }
  const rail=group(divider,0,1,0);
  rail.rotation.x=pitchAngle;
  railBox(rail,enamel,0,0,0,208,5,10,1.2);
  railBox(rail,finish(0x65778a,.42,.34),0,2.48,4,203,.72,1.15,.3);
  railBox(rail,lining,0,2.4,0,197,.7,5,.3);
  for(const side of [-1,1]){
    railBox(rail,enamel,side*102,3,0,6,11,12,1.3);
    railBox(rail,lining,side*99,2,1,2,8,9,.6);
  }
  const shade=texture(8,64,(c,w,h)=>{
    const gradient=c.createLinearGradient(0,0,0,h);
    gradient.addColorStop(0,"#03060900");
    gradient.addColorStop(.52,"#03060940");
    gradient.addColorStop(1,"#030609ec");
    c.fillStyle=gradient;c.fillRect(0,0,w,h);
  });
  decal(divider,shade,0,10,-8,201,13);
  decal(divider,shade,0,-6,-9,201,8).rotation.z=Math.PI;
  const well=group(divider,0,0,-320);
  well.name="well";
  railBox(well,lining,0,31,0,203,62,4,1);
  for(const sign of [-1,1]){
    const guide=railBox(well,enamel,sign*99,31,6,5,61,11,1);
    guide.rotation.y=-sign*.3;
  }
  decal(well,shade,0,47,13,194,30).rotation.z=Math.PI;
  decal(well,shade,0,9,13,194,18);
  // One instance per visible slot, sharing each rail, guide and shadow mesh.
  const rails=[];
  divider.traverse(part=>{
    if(part.isMesh)rails.push({part,batch:null});
  });
  function reserveRails(count){
    if(!count || rails[0].batch?.instanceMatrix.count>=count)return;
    const capacity=Math.max(16,count*2);
    for(const entry of rails){
      const {part,batch}=entry;
      if(batch){rack.remove(batch);batch.dispose();}
      const instances=new T.InstancedMesh(part.geometry,part.material,capacity);
      instances.instanceMatrix.setUsage(T.DynamicDrawUsage);
      instances.frustumCulled=false;
      rack.add(instances);
      entry.batch=instances;
    }
  }
  // Project each mesh once in rack coordinates. Skip geometry behind the lip
  // before submitting draw calls, retaining the clip plane for partial meshes.
  const template=pivot.clone();
  template.position.set(0,0,0);
  template.rotation.set(pitchAngle,0,0);
  template.scale.setScalar(1);
  windRoll(template.getObjectByName("supply"),1);
  windRoll(template.getObjectByName("takeup"),0);
  template.updateMatrixWorld(true);
  const limits=[];
  const boundsBox=new T.Box3();
  template.traverse(part=>{
    if(!part.material)return;
    const geometry=part.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    boundsBox.copy(geometry.boundingBox).applyMatrix4(part.matrixWorld);
    limits.push(topEdge-boundsBox.max.y);
  });
  function expose(item,depth){
    if(item.depth===depth)return;
    item.depth=depth;
    item.parts.forEach((part,i)=>part.layers.set(limits[i]<=depth?0:1));
  }
  function createTape(){
    const body=template.clone(),plane=lip.clone(),materials=new Map(),parts=[];
    const label=texture(title.material.map.image.width,title.material.map.image.height,()=>{});
    body.traverse(part=>{
      const source=part.material;
      if(!source)return;
      parts.push(part);
      if(!materials.has(source)){
        const m=source.clone();
        if(m.isMeshStandardMaterial)m.envMapIntensity=.55;
        m.clippingPlanes=[plane];
        if(source===title.material)m.map=label;
        materials.set(source,m);
      }
      part.material=materials.get(source);
    });
    return {body,plane,materials,label,parts};
  }
  function acquire(node){
    if(active.has(node))return active.get(node);
    const item=pool.pop() || createTape();
    const variant=Number(node.dataset.tape);
    item.materials.get(faceplate.material).color.setHex(housings[variant]);
    item.materials.get(stripe.material).color.setHex(colors[variant]);
    writeName(node.getAttribute("aria-label") || "C90",item.label);
    active.set(node,item);
    return item;
  }
  let dragged=null,frame=0;
  function invalidate(){
    if(!frame)frame=requestAnimationFrame(renderDrawer);
  }
  controls.presentDrawer=()=>{cancelAnimationFrame(frame);renderDrawer();};
  function renderDrawer(){
    frame=0;
    const w=list.classList.contains("hidden") ? 0 : list.clientWidth,h=list.clientHeight;
    layer.hidden=!w || !h;
    const bounds=list.getBoundingClientRect();
    if(w && h){
      layer.style.left=list.offsetLeft+"px";
      layer.style.top=list.offsetTop+"px";
      if(w!==lens.right || h!==-lens.bottom){
        lens.right=w;lens.bottom=-h;lens.updateProjectionMatrix();
        drawer.setSize(w,h);
      }
    }
    const shown=new Set();
    let used=0;
    // Uniform slot pitch lets us find the new range in the scroll frame itself.
    // Include one neighbour for the lifted edge, then test its exact bounds.
    const rows=list.children;
    const first=w && h && rows[0]?.getBoundingClientRect();
    const pitch=first?.height || 0;
    const start=pitch ? Math.max(0,Math.floor((bounds.top-first.top)/pitch)-1) : 0;
    const stop=pitch ? Math.min(rows.length,start+Math.ceil(h/pitch)+4) : 0;
    reserveRails(stop-start);
    for(let i=start;i<stop;i++){
      const row=rows[i],node=row.querySelector(".shelf-media");
      if(!node)continue;
      const r=node.getBoundingClientRect();
      const bottom=r.bottom-bounds.top-list.clientTop;
      if(bottom<=0 || bottom-r.height>=h || !r.width)continue;
      const x=r.left-bounds.left-list.clientLeft+r.width/2;
      divider.position.set(x,-bottom,125);
      divider.scale.x=r.width/200;
      well.scale.y=row.offsetHeight/62;
      divider.updateMatrixWorld(true);
      for(const {batch,part} of rails)batch.setMatrixAt(used,part.matrixWorld);
      used++;
      if(node===dragged || row.matches(".empty-slot"))continue;
      if(!transfer && row.matches(".playing") && !returned)continue;
      shown.add(node);
      const item=acquire(node);
      const {body,plane}=item;
      if(body.parent!==rack)rack.add(body);
      const scale=r.width/4.93;
      expose(item,(r.height-4)/scale);
      body.scale.setScalar(scale);
      body.position.set(x,r.height-bottom-topEdge*scale,(r.height-row.offsetHeight)*6);
      body.rotation.set(pitchAngle,0,0);
      plane.constant=bottom-4;
    }
    for(const [node,item] of active){
      if(shown.has(node) || dragged===node || hand?.node===node)continue;
      item.body.removeFromParent();
      active.delete(node);
      pool.push(item);
    }
    for(const {batch} of rails){
      if(!batch)continue;
      batch.count=used;
      batch.instanceMatrix.needsUpdate=true;
    }
    if(w && h)drawer.render(rack,lens);
    if(!controls.scrolling && [...shown].some(node=>node.getAnimations().length))invalidate();
  }
  const changes=new MutationObserver(invalidate);
  changes.observe(list,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
  const sizing=new ResizeObserver(invalidate);
  sizing.observe(list);
  invalidate();
  let scrollEnd;
  function scrollRack(){
    if(!controls.scrolling)list.classList.add("rack-scrolling");
    controls.scrolling=true;
    clearTimeout(scrollEnd);
    scrollEnd=setTimeout(()=>{
      controls.scrolling=false;
      list.classList.remove("rack-scrolling");
      invalidate();
    },110);
    invalidate();
  }
  list.addEventListener("scroll",scrollRack,{passive:true});
  const events=["transitionrun","transitionend","transitioncancel","pointerover","pointerout"];
  events.forEach(type=>list.addEventListener(type,invalidate));
  controls.cleanup=()=>{
    clearTimeout(scrollEnd);
    list.removeEventListener("scroll",scrollRack);
    list.classList.remove("rack-scrolling");
    events.forEach(type=>list.removeEventListener(type,invalidate));
    sizing.disconnect();changes.disconnect();
    cancelAnimationFrame(frame);
    layer.remove();
    for(const item of [...pool,...active.values()]){
      item.body.removeFromParent();
      item.label.dispose();
      item.materials.forEach(m=>m.dispose());
    }
    for(const {batch} of rails)batch?.dispose();
    divider.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
    shade.dispose();
    drawer.dispose();
  };
  let returned=false;
  function shelfPose(body,plane,slot,path){
    const end=controls.drawerPoint(slot);
    const ease=(a,b)=>{
      const t=Math.max(0,Math.min(1,(path-a)/(b-a)));
      return t*t*(3-2*t);
    };
    const across=ease(.16,.36),insert=ease(.36,.49);
    const bank=ease(.18,.35),lift=Math.sin(Math.PI*across);
    // Turn about the long axis only after the spine clears the rack.
    body.scale.setScalar(1+(end.scale-1)*across);
    body.position.x+=(end.x-body.position.x)*across;
    body.position.y+=(end.y+1.85*end.scale-body.position.y)*across+.42*lift-(3.6-(slot.reveal || 0))*end.scale*insert;
    body.rotation.set(-.35+(pitchAngle-root.rotation.x+.35)*bank,.30*(1-across)+.19*lift,-.09*lift,"ZXY");
    plane.constant=path>=.36?-plane.normal.dot(end.world)-end.lip:100;
  }
  controls.inFlight=()=>travel>0;
  const door=group(tray);
  let travel=0;
  const glass=decal(door,reflection,0,1.93,0,5.1,3.82);
  for(const x of [-2.55,2.55])box(door,blue,x,1.93,0,.09,3.88,.11);
  for(const y of [0,3.86])box(door,blue,0,y,0,5.17,.1,.11);
  box(door,silver,0,3.78,.04,1.15,.09,.09);
  let opening=0;
  for(const x of [-2.26,2.26])box(root,silver,x,-1.13,1.04,.51,.115,.14);
  let previous,wind=0,lastTurn=0,progress;
  controls.eject=box(root,black,-2.42,-2,.68,.78,.56,.14,.05);
  print(root,"⏏",-2.42,-2,.76,.39,.37);
  box(root,blue,.47,-2,.65,4.76,.84,.13,.05);
  const display=texture(480,72,()=>{});
  display.generateMipmaps=false;
  display.minFilter=T.LinearFilter;
  decal(root,display,.47,-2,.72,4.6,.7).material.toneMapped=false;
  const pixels=display.image.getContext("2d");
  let revision=-1;
  buttons(-.68,-3.34,.54,1.21,.79,black,orange);
  volume(2.07,-3.30,.56,.49,silver);
  return (s,dt)=>{
    if(revision!==s.spectrum.revision){
      revision=s.spectrum.revision;
      pixels.fillStyle="#07131b";
      pixels.fillRect(0,0,480,72);
      s.spectrum.tape.forEach((level,i)=>{
        for(let j=0;j<10;j++){
          pixels.fillStyle=j>=level*10?"#142b36":j>=8?"#ff7841":"#68e4da";
          pixels.fillRect(i*16+2,61-j*6,12,4);
        }
      });
      display.needsUpdate=true;
    }
    const smooth=x=>x*x*(3-2*x);
    const approach=(x,to,rate)=>s.reduced?to:x+Math.sign(to-x)*Math.min(Math.abs(to-x),dt*rate);
    const phase=transfer?.progress;
    const goal=Number(s.options.open || travel>0);
    const outgoing=transfer && phase<.5;
    const path=transfer?(outgoing?phase:1-phase):(hand?.eject ?? 0);
    const ramp=(a,b)=>smooth(Math.min(1,Math.max(0,(path-a)/(b-a))));
    if(transfer || hand){
      opening=ramp(0,.075);
      travel=ramp(.075,.16);
    }else{
      opening=approach(opening,goal,3.8);
      travel=approach(travel,Number(!!s.options.lifted && opening===1),4);
    }
    tray.rotation.x=smooth(opening)*1.56;
    const amount=smooth(travel);
    pivot.position.set(0,.89+.18*amount,1.35+2.6*amount);
    pivot.rotation.set(-.35*amount,.30*amount,0);
    pivot.scale.setScalar(1);
    lip.constant=100;
    const destination=transfer?.slot ?? hand?.oldSlot;
    pivot.visible=!hand || (path<.49 && (path<=.16 || !!hand.oldSlot));
    if(destination && path>=.16)shelfPose(pivot,lip,destination,path);
    if(transfer || hand)controls.keepInside(pivot);
    const selected=hand?.node || null;
    const back=hand?.eject===.49 || transfer?.progress>=.5;
    if(selected!==dragged || back!==returned){
      dragged=selected;returned=back;
      if(dragged){
        const item=acquire(dragged);
        expose(item,Infinity);
        root.add(item.body);
      }
      cancelAnimationFrame(frame);
      renderDrawer();
    }
    if(hand){
      const {body:held,plane:heldLip}=acquire(hand.node);
      const pointer=controls.drawerPoint({x:hand.px,y:hand.py});
      const free=1-hand.dock;
      held.position.set(pointer.x*free,1.07+(pointer.y-1.07)*free,3.95);
      shelfPose(held,heldLip,hand.slot,.49-.33*hand.amount);
      held.rotation.x+=.27*free*smooth(Math.max(0,(hand.amount-.55)/.45));
      held.rotation.y-=.22*free*smooth(Math.max(0,(hand.amount-.55)/.45));
      const swing=free*smooth(Math.max(0,(hand.amount-.55)/.45));
      held.rotation.y+=hand.vx*.21*swing;
      held.rotation.x-=hand.vy*.18*swing;
      held.rotation.z-=(hand.vx*.105+hand.vy*.045)*swing;
      // Move aside on a shallow arc, then settle above the spindles.
      const clearance=hand.lift*free;
      held.position.x+=(-2.05-pointer.x)*clearance-.24*Math.sin(Math.PI*hand.dock);
      held.position.y+=(2.76-pointer.y)*clearance+.16*Math.sin(Math.PI*hand.dock);
      held.rotation.x+=(-.22-held.rotation.x)*clearance;
      held.rotation.y+=(.14-held.rotation.y)*clearance;
      held.rotation.z+=(.055-held.rotation.z)*clearance;
      // Keep the selected cassette on a separate depth plane during ejection.
      const depth=4.6*swing;
      held.position.z+=depth;
      held.position.y+=depth*Math.tan(root.rotation.x);
      controls.keepInside(held,hand.amount<.39);
    }
    const slot=outgoing?transfer.oldIndex:s.slot;
    faceplate.material.color.setHex(housings[Math.max(0,slot)%3]);
    stripe.material.color.setHex(colors[Math.max(0,slot)%3]);
    writeName((outgoing?transfer.previous:s.track)?.title || "HIGH BIAS   •   TYPE II");
    const stop=.68-.08*opening-(s.touch.hover==="eject" && !s.reduced ? .035 : 0);
    controls.eject.position.z+=(stop-controls.eject.position.z)*(s.reduced?1:1-Math.exp(-dt*32));
    glass.position.x=.045*s.lightX;
    if(previous && s.track && s.track!==previous)wind=.56;
    previous=s.track;
    wind=s.reduced?0:Math.max(0,wind-dt);
    // Ease towards the accumulated hand rotation even between pointer events.
    const follow=s.reduced || s.touch.dragging ? 1 : 1-Math.exp(-dt*32);
    const step=(s.touch.turn-lastTurn)*follow;
    lastTurn+=step;
    progress ??= s.progress;
    if(!outgoing)progress=transfer ? 0 : progress+(s.progress-progress)*follow;
    reels.forEach(({roll,hub},i)=>{
      const radius=windRoll(roll,i?progress:1-progress);
      hub.rotation.z-=step*.7/radius;
      if(!s.touch.dragging && (s.running || wind))hub.rotation.z-=dt*(2.8+wind*66)/radius;
    });
    return Math.abs(stop-controls.eject.position.z)>.001 || !!hand || !!transfer || travel!==Number(!!s.options.lifted) || goal!==Number(s.options.open) || goal!==opening || wind>0 || Math.abs(s.touch.turn-lastTurn)>.0005 || Math.abs(progress-s.progress)>.0001;
  };
}

function radio(root,controls) {
  root.rotation.set(-.1,0,0,"YXZ");
  const {black,brass,orange,volume,buttons}=equipment(root,controls);
  controls.tuning=volume(-6.29,0,.45,.74,brass);
  box(root,brass,-1.76,0,.45,6.62,1.84,.2,.1);
  box(root,black,-1.76,0,.56,6.42,1.72,.12);
  const scale=texture(1024,360,(c,w,h)=>{
    const grad=c.createLinearGradient(0,0,0,h);
    ["#291506","#b96820","#f6b54c","#b57126","#462508"].forEach((v,i)=>grad.addColorStop(i/4,v));
    c.fillStyle=grad;c.fillRect(0,0,w,h);c.fillStyle="#391f0e";
    c.scale(1,2);c.textAlign="center";c.font="bold 38px monospace";
    for(let i=0;i<=50;i++){
      const left=65+i*17.88;
      c.fillRect(left,71,3,i%5?19:37);
      if(i%10===0)c.fillText(88+i*.4,left,57);
    }
    c.font="bold 25px monospace";c.fillText("F M     •     M H z",512,146);

  });
  const panel=decal(root,scale,-1.76,0,.63,6.27,1.55);
  controls.seek=panel;
  controls.seekSpan=6.27*894/1024;
  const needle=box(root,orange,-1.76,0,.682,.045,1.52,.054);
  const shadow=box(root,finish(0x522205),-1.76,0,.647,.024,1.48,.01);
  const glass=decal(root,texture(512,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,480,180);
    for(const [x,color] of [[0,"#fff1"],[.3,"#fff0"],[.55,"#fff2"],[.553,"#fff0"],[1,"#fff1"]])g.addColorStop(x,color);
    c.fillStyle=g;c.fillRect(0,0,w,h);
    c.fillStyle="#fff5";c.fillRect(0,1,w,2);
  }),-1.76,0,.74,6.17,1.52);
  let glow=.66,position;
  buttons(3.65,0,.46,1.11,.95,black,brass,true);
  volume(6.25,0,.44,.82,brass);
  return (s,dt)=>{
    const target=s.options.dark ? .36 : s.options.night?1.32:s.playing?1:.66;
    glow+=(target-glow)*(s.reduced?1:1-Math.exp(-dt*4));
    if(position===undefined || s.reduced)position=s.progress;
    position+=(s.progress-position)*(1-Math.exp(-dt*16));
    controls.tuning.rotation.z=(.5-position)*Math.PI*1.5;
    needle.position.x=-1.76+controls.seekSpan*(position-.5);
    shadow.position.x=needle.position.x+.04-.025*s.lightX;
    glass.position.x=-1.76+.08*s.lightX;
    panel.material.color.setScalar(glow);
    return Math.abs(position-s.progress)>.0001 || Math.abs(glow-target)>.002;
  };
}

function compactDisc(root,controls){
  const {black,silver,brass,rubber,buttons,volume,orange}=equipment(root,controls,true);
  const pearl=satin(0xfff5ea);
  // A slightly elevated view exposes the cabinet tops and the depth of the deck.

  const veneer=grain(true);
  veneer.center.set(.5,.5);
  veneer.rotation=Math.PI/2;
  const walnut=finish(0xffe4bd,.09,.34,veneer);
  const cone=finish(0xa0afbd,.38,.39),collar=finish(0x364453,.22,.44);
  const slate=finish(0x536577,.14,.55), graphite=finish(0x49474a,.22,.42);
  const champagne=finish(0xe1bd88,.58,.33), ceramic=finish(0xe3dac8,.12,.47);
  const surround=finish(0x22262b,.04,.54);
  const trim=finish(0xc8c1b6,.58,.32),paper=finish(0xe9c182,.42,.39);
  const cones=[];
  // Reuse the diaphragm and dust cap across the three monitor sizes.
  // Axial section, in units of driver radius. Only the diaphragm and dome travel.
  function turned(profile){
    const geo=new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),48);
    geo.rotateX(Math.PI/2);
    return geo;
  }
  const membrane=turned([[.78,.215],[.71,.2],[.6,.135],[.38,.042],[.25,.015],[0,.015]]);
  const bezel=turned([[1,0],[1,.16],[.975,.23],[.94,.245],[.89,.245],[.85,.19],[.82,.18]]);
  const cap=new T.SphereGeometry(1,24,12);
  // Soft contact shading beneath the mounting flange, shared by all drivers.
  const occlusion=texture(128,128,c=>{
    const shade=c.createRadialGradient(64,64,44,64,64,64);
    shade.addColorStop(0,"#090705ed");
    shade.addColorStop(.48,"#09070580");
    shade.addColorStop(1,"#09070500");
    c.fillStyle=shade;c.fillRect(0,0,128,128);
  });
  const contact=new T.MeshBasicMaterial({map:occlusion,transparent:true,depthWrite:false});
  const patch=new T.PlaneGeometry(2.44,2.44);
  function driver(parent,channel,x,y,r,hz,material=cone){
    const shade=mesh(parent,patch,contact,x+.018*r,y-.04*r,.042);
    shade.scale.setScalar(r);
    shade.castShadow=shade.receiveShadow=false;
    const unit=group(parent,x,y,.045);
    unit.scale.setScalar(r);
    mesh(unit,bezel,graphite,0,0,0);
    rim(unit,material===paper?champagne:trim,0,0,.24,.954,.022);
    rim(unit,surround,0,0,.196,.778,.088);
    const driver=group(unit);
    mesh(driver,membrane,material,0,0,0);
    mesh(driver,cap,black,0,0,.055).scale.set(.325,.325,.25);
    cones.push({driver,channel,band:EQ_FREQS.indexOf(hz),
      excursion:hz<=125 ? .105 : hz<=1000 ? .078 : .055});
  }
  function monitor(parent,w,h,d,m=walnut,face=slate){
    box(parent,m,0,0,-d/2-.12,w,h,d-.24,.095);
    box(parent,rubber,0,0,-.213,w-.055,h-.055,.094,.04);
    const baffle=face.clone();
    baffle.map=texture(256,256,c=>{
      const light=c.createLinearGradient(0,0,94,256);
      light.addColorStop(0,"#ffffff");
      light.addColorStop(.6,"#dfdfdf");
      light.addColorStop(1,"#ababab");
      c.fillStyle=light;c.fillRect(0,0,256,256);
    });
    box(parent,baffle,0,0,-.082,w-.12,h-.12,.21,.075);
    for(const side of [-1,1])for(const end of [-1,1])
      disk(parent,trim,side*(w/2-.155),end*(h/2-.155),.026,.032,.016);
  }
  const centre=group(root,0,6.42,-3.09);
  monitor(centre,4.86,1.78,.91,champagne,collar);
  driver(centre,null,0,-.15,.32,4000,paper);
  box(centre,rubber,0,.49,.04,.84,.21,.08,.04);
  controls.strips=[];
  const meterScreens=[];
  function buildDesk(desk,bank){
    const map=texture(600,180,(c,w,h)=>{
      c.fillStyle="#121419";c.fillRect(0,0,w,h);
      c.font="bold 21px monospace";c.textAlign="center";
      for(let j=0;j<5;j++){
        const x=60+j*120,hz=EQ_FREQS[bank*5+j];
        c.fillStyle="#353940";c.fillRect(x-58,0,116,h);
        c.fillStyle="#e8e4d7";c.fillText(hz>=1000?hz/1000+"k":hz,x,57);
        c.fillStyle="#080a0d";c.fillRect(x-5,63,10,103);
        for(let k=0;k<=8;k++){
          c.fillStyle=k===4?"#ffae5e":"#a3acb5";
          for(const side of [-1,1])c.fillRect(x+side*37,65+k*12.4,-side*(k%4?9:20),2);
        }
      }
    });
    map.generateMipmaps=false;map.minFilter=T.LinearFilter;
    decal(desk,map,0,0,.012,5.24,1.4).material.toneMapped=false;
    const c=map.image.getContext("2d"),last=Array(5).fill(-1);
    meterScreens.push(levels=>{
      for(let j=0;j<5;j++){
        const n=Math.round((levels?.[bank*5+j]||0)*8);
        if(last[j]===n)continue;
        last[j]=n;
        const x=j*120;
        c.fillStyle="#08101b";c.fillRect(x+3,0,114,36);
        for(let k=0;k<8;k++){
          c.fillStyle=k>=n?"#203148":k>=6?"#ffad52":"#6bd3ff";
          for(let col=0;col<5;col++)c.fillRect(x+10+col*21,31-k*4,16,3);
        }
        map.needsUpdate=true;
      }
    });
    for(let j=0;j<5;j++){
      const x=(j-2)*5.24/5,cap=group(desk,x,-.19,.08);
      box(cap,silver,0,0,0,.46,.14,.086,.015);
      box(cap,black,0,0,.046,.45,.025,.008,0);
      controls.strips.push({cap,top:group(desk,x,.194,.12),bottom:group(desk,x,-.574,.12)});
    }
  }
  for(const [i,side] of [-1,1].entries()){
    driver(centre,i,side*1.57,-.12,.68,1000);
    box(centre,rubber,side*1.57,.67,.036,1.38,.12,.04,.01);
    const main=group(root,side*8.57,2.86,-1.58);
    monitor(main,4.55,3.74,2.42);
    for(const sign of [-1,1]){
      driver(main,i,side*1.22,sign*.89,.85,sign<0?32:64);
      box(main,rubber,-side*.61,sign*1.59,.04,1.53,.14,.05,.012);
    }
    box(main,collar,-side*.7,0,.002,1.82,2.66,.076,.035);
    driver(main,i,-side*.7,-.27,.61,250);
    driver(main,i,-side*.7,.79,.33,8000,champagne);
    // Stand-mounted near fields and smaller wooden reference monitors.
    const near=group(root,side*6.89,-.52,.04);
    monitor(near,3.98,1.9,1.89,walnut,graphite);
    box(near,collar,0,-1.02,-.93,4.2,.14,1.91,.02);
    for(const sign of [-1,1]){
      box(near,collar,sign*1.67,-2.47,-.88,.26,2.76,.56,.035);
      box(near,trim,sign*1.67,-1.18,-.88,.31,.18,.62,.025);
      driver(near,i,sign*1.23,0,.53,sign===side?125:500,paper);
      driver(near,i,sign*.31,.32,.24,sign===side?2000:4000);
    }
    driver(near,i,0,-.31,.19,16000,trim);
    const small=group(root,side*3.84,-1.84,.72);
    small.rotation.y=-side*.025;
    box(small,walnut,0,0,-.59,1.32,1.44,1.18,.058);
    driver(small,i,0,0,.56,500,ceramic);
    box(small,graphite,0,-.775,-.62,1.27,.11,1.16,.03);
    box(small,collar,0,-1.35,-.62,.72,1.04,.78,.045);
    box(small,black,0,-1.93,-.62,1.24,.12,1.18,.03);
    const desk=group(root,side*7.39,-2.96,1.08);
    desk.rotation.x=-.48;
    box(desk,black,0,0,-.21,5.4,1.49,.4,.05);
    buildDesk(desk,i);
    box(desk,walnut,0,-.76,-.14,5.44,.095,.45,.02);
  }
  box(root,walnut,0,-3.94,-.22,20.8,.22,4.34,.05);
  box(root,brass,0,2.21,-3.84,10.68,5.94,.32,.04);
  box(root,black,0,2.21,-3.62,10.33,5.63,.2,.035);
  const jacket=texture(768,768,()=>{});
  const art=decal(root,jacket,0,2.21,-3.5,1,1);
  art.material.toneMapped=false;
  function fitJacket(ratio){
    const width=Math.min(10.15,5.46*ratio);
    art.scale.set(width,width/ratio,1);
  }
  let url=null,request;
  function cover(src){
    if(src===url)return;
    url=src;
    if(request)request.onload=null;
    fitJacket(1);
    const c=jacket.image.getContext("2d");
    const sky=c.createLinearGradient(0,0,340,768);
    sky.addColorStop(0,"#101733");sky.addColorStop(.7,"#535780");sky.addColorStop(1,"#eeab7c");
    c.fillStyle=sky;c.fillRect(0,0,768,768);
    c.fillStyle="#f8dfbd";c.beginPath();c.arc(470,360,133,0,2*Math.PI);c.fill();
    for(let n=0;n<6;n++){
      c.fillStyle=["#ad8790","#806a83","#555578","#343957","#222844","#141b30"][n];
      c.beginPath();c.moveTo(0,768);
      for(let x=0;x<=768;x+=2)c.lineTo(x,440+n*51+52*Math.sin(.007*x+n*1.3)+12*Math.sin(.019*x+n));
      c.lineTo(768,768);c.fill();
    }
    c.fillStyle="#fff2db";c.font="italic 62px Georgia";c.fillText("Vinora",50,100);
    jacket.needsUpdate=true;
    if(!src)return;
    const image=request=new Image();image.crossOrigin="anonymous";
    image.onload=()=>{
      const w=image.naturalWidth,h=image.naturalHeight,a=Math.min(w,h);
      if(!a || image!==request)return;
      fitJacket(w/h);
      c.clearRect(0,0,768,768);
      c.drawImage(image,0,0,768,768);
      jacket.needsUpdate=true;controls.repaint();
    };
    image.src=src;
  }
  controls.cleanup=()=>{if(request)request.onload=null;};
  // Compress the chassis about the floor, keeping circular controls round.
  const thickness=.75;
  const deckY=y=>-3.83+(y+3.83)*thickness;
  const chassis=group(root,0,deckY(0),0);
  chassis.scale.y=thickness;
  for(const x of [-2.36,2.36])box(chassis,black,x,-3.71,.15,.58,.24,.68,.05);
  // Split the fascia around the travelling carriage, leaving a real open bay.
  box(chassis,black,0,-2.55,-2.14,6.04,2.14,.14,.035);
  box(chassis,black,0,-1.65,-1.03,6.04,.34,2.08,.045);
  box(chassis,black,0,-2.995,-1.03,6.04,1.25,2.08,.045);
  box(chassis,black,1.51,-2.095,-1.03,3.02,.55,2.08,.015);
  box(chassis,black,-2.93,-2.095,-1.03,.18,.55,2.08,.015);
  box(chassis,black,0,-1.58,.31,6.04,.2,.82,.035);
  box(chassis,black,0,-3.51,.31,6.04,.22,.82,.035);
  for(let i=-9;i<=9;i++)box(chassis,rubber,i*.21,-1.475,-.91,.093,.014,1.33,0);
  // Mill one continuous face with a 2.83 × .55 aperture.
  const fascia=new T.Shape();
  fascia.moveTo(-2.985,-3.41);
  fascia.lineTo(2.985,-3.41);fascia.lineTo(2.985,-1.52);
  fascia.lineTo(-2.985,-1.52);fascia.closePath();
  const bay=new T.Path();
  bay.moveTo(-2.835,-2.37);bay.lineTo(-2.835,-1.82);
  bay.lineTo(-.005,-1.82);bay.lineTo(-.005,-2.37);bay.closePath();
  fascia.holes.push(bay);
  const faceGeometry=new T.ExtrudeGeometry(fascia,{depth:.56,bevelSize:.007,bevelThickness:.01,bevelSegments:1});
  const uv=faceGeometry.getAttribute("uv");
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/5.97+.5,(uv.getY(i)+3.41)/1.89);
  mesh(chassis,faceGeometry,pearl,0,0,.23);
  box(chassis,silver,0,-1.51,.42,5.99,.024,.76,.008);
  box(chassis,brass,0,-3.426,.758,5.98,.018,.045,.004);
  box(chassis,black,.64,-2.51,.805,1.39,1.5,.052,.012);
  box(chassis,rubber,.64,-2.095,.82,1.24,.55,.08);
  const display=texture(216,88,()=>{});
  display.generateMipmaps=false;
  display.minFilter=T.LinearFilter;
  const screen=decal(chassis,display,.64,-2.095,.87,1.16,.46);
  screen.material.toneMapped=false;
  const pixels=display.image.getContext("2d");
  let revision=-1;
  function spectrum({bands,meters,drivers,revision:next}, reduced){
    if(revision===next)return;
    revision=next;
    for(const update of meterScreens)update(meters);
    pixels.fillStyle="#0a1016";
    pixels.fillRect(0,0,216,88);
    for(let i=0;i<bands.length;i++){
      const lit=Math.round(bands[i]*10);
      for(let j=0;j<10;j++){
        pixels.fillStyle=j>=lit?"#242322":j>=8?"#ff7841":"#ffca78";
        pixels.fillRect(3+i*12,76-j*8,9,6);
      }
    }
    display.needsUpdate=true;
    for(const {driver,channel,band,excursion} of cones){
      const level=channel===null ? Math.max(drivers[0][band],drivers[1][band]) : drivers[channel][band];
      const travel=reduced ? 0 : excursion*level*level;
      // Keep the outer edge at the surround while the dome moves forward.
      driver.position.z=travel;
      driver.scale.z=1-travel/.215;
    }
  }
  volume(2.08,deckY(-2.42),.86,.447,silver);
  buttons(.64,deckY(-2.92),.86,.43,.30,silver,satin(0xffcb98));
  print(chassis,"V I N O R A     /     C D - 9 0",0,-3.51,.723,2.14,.114);
  const tray=group(root,-1.42,deckY(-2.17),-.63);
  tray.scale.y=thickness;
  controls.tray=box(tray,pearl,0,.075,1.368,2.814,.536,.13,.006);
  box(tray,rubber,0,.075,1.294,2.828,.548,.026,0);
  box(tray,silver,0,-.069,-.05,2.68,.12,2.67,.014);
  const bed=group(tray);
  bed.rotation.x=-Math.PI/2;
  disk(bed,rubber,0,0,0,1.28,.028);
  rim(bed,black,0,0,.016,1.26,.023);
  print(tray,"⏏",0,.075,1.437,.22,.2,"#17181a");
  disk(root,black,-2.42,deckY(-2.89),.82,.133,.065);
  disk(root,silver,-2.42,deckY(-2.89),.866,.102,.04);
  box(chassis,orange,-1.98,-2.89,.812,.1,.037,.02);
  const disc=group(root);
  const prism=texture(512,512,c=>{
    const g=c.createConicGradient(0,256,256);
    ["#a95815","#ffe79e","#f7b849","#f9e8bf","#c17412","#ffd45a","#fff8d3","#a95815"].forEach((v,i)=>g.addColorStop(i/7,v));
    c.fillStyle=g;c.fillRect(0,0,512,512);
  });
  mesh(disc,new T.RingGeometry(.15,1.205,96),finish(0xffffff,.24,.32,prism),0,0,0);
  rim(disc,silver,0,0,0,1.204,.016);
  rim(disc,silver,0,0,0,.151,.02);
  rim(disc,brass,0,0,0,.324,.012);

  // Nested slides stay engaged in the chassis even at full extension.
  const rails=group(chassis,-1.42,-2.315,0);
  for(const side of [-1,1]){
    const x=side*1.24;
    box(chassis,rubber,-1.42+x,-2.325,-.48,.18,.085,2.48,.015);
    box(chassis,silver,-1.42+side*1.375,-2.22,-.46,.046,.14,2.43,.012);
    box(rails,silver,side*1.36,.162,0,.055,.094,2.56,.012);
    box(rails,silver,x,0,0,.115,.068,2.56,.012);
    box(tray,black,x,-.111,-.18,.155,.065,2.4,.01);
    box(tray,silver,side*1.338,-.025,-.05,.032,.11,2.65,.009);
    disk(tray,black,x,-.035,1.278,.049,.022);
  }
  box(rails,black,0,0,.89,2.54,.06,.105,.01);
  controls.discs={tray,disc,create:()=>disc.clone(),rails};
  return s=>{
    cover(s.track?.cover || "");
    spectrum(s.spectrum,s.reduced);
    return controls.drive.update(s);
  };
}

export function mountModel(face,key,read,preview) {
  const canvas=document.createElement("canvas");
  canvas.setAttribute("aria-hidden","true");
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"low-power"});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.86;
  const scene=new T.Scene();
  const aspect={vinyl:1.38,tape:.9,radio:7.4,cd:1.94}[key];
  face.style.setProperty("--model-aspect",aspect);
  const height=15/aspect;
  const distance=22;
  const camera=key==="cd"
    ? new T.PerspectiveCamera(2*Math.atan(height/(2*distance))*180/Math.PI,aspect,.1,90)
    : new T.OrthographicCamera(-7.5,7.5,height/2,-height/2,.1,90);
  if(key==="cd"){
    // Shift the lens down from eye level, keeping cabinet verticals parallel.
    camera.position.set(0,3.65,distance);
    camera.setViewOffset(15,height,0,camera.position.y,15,height);
  }else camera.position.z=28;
  camera.updateMatrixWorld();
  // Broad studio panels provide reflections even when the room has no photo.
  scene.environment=texture(512,256,(c,w,h)=>{
    c.fillStyle="#625851";c.fillRect(0,0,w,h);
    c.fillStyle="#d2d9e2";c.fillRect(0,0,w,120);
    c.fillStyle="#fff";c.fillRect(64,24,87,166);c.fillRect(391,62,25,152);
    c.fillStyle="#241e22";c.fillRect(201,105,93,94);
  });
  scene.environment.mapping=T.EquirectangularReflectionMapping;
  scene.add(new T.HemisphereLight(0xfff6ed,0x8293aa,.8));
  const light=new T.DirectionalLight(0xffefd8,2.15);
  light.position.set(-5,9,10);
  light.castShadow=true;
  const shadowSize=key==="tape" || key==="radio"?512:1024;
  light.shadow.mapSize.set(shadowSize,shadowSize);
  Object.assign(light.shadow.camera,{left:-9,right:9,top:9,bottom:-9,near:.1,far:34});
  light.shadow.normalBias=.018;
  light.shadow.bias=-.00025;
  scene.add(light);
  const edge=new T.DirectionalLight(0xbcdcff,.86);
  edge.position.set(5,3,-4);scene.add(edge);
  renderer.localClippingEnabled=key==="tape";
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const root=group(scene),controls={};
  const animate=({vinyl,tape,radio,cd:compactDisc})[key](root,controls);
  root.traverse(obj=>{if(obj.material?.isMeshStandardMaterial)obj.material.envMapIntensity=.65;});
  // The studio has a fixed field of view independent of artwork aspect and tray travel.
  const bounds=key==="cd" ? null : new T.Box3().setFromObject(root,true);
  const size=bounds?.getSize(new T.Vector3());
  const fit=size ? Math.min(14.4/size.x,height*.94/size.y) : 15/23.2;
  if(key==="cd"){
    // Exclude the room from auto-framing. Shadow receivers stay fixed to the feet.
    const floor=box(root,new T.ShadowMaterial({opacity:.56}),0,-3.89,2,36,.12,12,0);
    const wall=box(root,new T.ShadowMaterial({opacity:.32}),0,4.67,-4.06,36,17,.12,0);
    floor.castShadow=wall.castShadow=false;
  }
  root.scale.setScalar(fit);
  if(bounds)root.position.copy(bounds.getCenter(new T.Vector3())).multiplyScalar(-fit);
  else root.position.set(0,-1.36*fit,0);
  root.updateMatrixWorld(true);
  if(key==="cd"){
    const seam=root.localToWorld(new T.Vector3(0,-3.83,-4)).project(camera);
    face.style.setProperty("--floor-y",(1-seam.y)*50+"%");
  }
  const surface=face.firstElementChild;
  const targets=[],keys=[];
  for(const name of ["prev","play","next","volume","seek"]) {
    const anchor=controls[name];
    if(!anchor)continue;
    const element=surface.querySelector(name==="volume"?".room-volume":name==="seek"?".radio-seek":'[data-key="'+name+'"]');
    const pt=anchor.getWorldPosition(new T.Vector3());
    const magnification=key==="cd"?distance/(distance-pt.z):1;
    pt.project(camera);
    element.style.left=(pt.x+1)*50+"%";
    element.style.top=(1-pt.y)*50+"%";
    if(name==="seek") {
      element.style.width=controls.seekSpan*fit*Math.cos(root.rotation.y)/15*100+"%";
      element.style.height="75%";
    }
    if(name==="volume")element.style.width=(key==="radio"?1.96:key==="cd"?1.08:1.13)*magnification*fit/15*100+"%";
    if(name==="play" || name==="prev" || name==="next") {
      // Project the resting cap, excluding the rubber base and icon.
      const bounds=new T.Box3().setFromObject(anchor.userData.keycap,true);
      const projected=bounds.applyMatrix4(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const lo=projected.min,hi=projected.max;
      Object.assign(element.style,{
        left:(lo.x+hi.x+2)*25+"%",top:(2-lo.y-hi.y)*25+"%",
        width:(hi.x-lo.x)*50+"%",height:(hi.y-lo.y)*50+"%",
      });
      const base=anchor.parent.position.z;
      const button={name,part:anchor.parent,base,down:false};
      keys.push(button);
      element.onpointerenter=()=>{button.hover=true;paint();};
      element.onpointerleave=()=>{button.hover=false;paint();};
      const press=down=>{button.down=down;paint();};
      element.addEventListener("pointerdown",()=>press(true));
      for(const type of ["pointerup","pointerleave","pointercancel"])element.addEventListener(type,()=>press(false));
    }
    targets.push(element);
  }
  const panel=document.createElement("div");
  panel.className="model-panel";
  panel.append(canvas,...targets);
  // WebKit drops live canvas filters for a frame when the transfer stage
  // moves between layers. Keep the cabinet silhouette on the stationary panel.
  const cabinetShadow=key==="cd" ? document.createElement("canvas") : null;
  if(cabinetShadow){
    cabinetShadow.className="cabinet-shadow";
    cabinetShadow.setAttribute("aria-hidden","true");
    panel.append(cabinetShadow);
  }
  function cacheCabinetShadow(){
    if(!cabinetShadow || wide || cabinetShadow.dataset.ready)return;
    const w=cabinetShadow.width=Math.min(1100,face.clientWidth);
    const h=cabinetShadow.height=Math.round(w/aspect);
    if(!w || !h)return;
    const ctx=cabinetShadow.getContext("2d");
    // Draw the source offscreen so only its two soft contact shadows remain.
    for(const [x,y,blur,color] of [[1,3,4,"#0008"],[4,9,12,"#0005"]]){
      ctx.shadowColor=color;
      ctx.shadowOffsetX=w+x;
      ctx.shadowOffsetY=y;
      ctx.shadowBlur=blur;
      ctx.drawImage(canvas,-w,0,w,h);
    }
    cabinetShadow.dataset.ready="true";
  }
  face.append(panel);
  face.classList.add("has-model");
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let frame=0,last=0,dead=false,visible=false;
  function point(anchor){
    const p=anchor.getWorldPosition(new T.Vector3()).project(camera);
    return {x:(1+p.x)*50,y:(1-p.y)*50};
  }
  controls.repaint=paint;
  if(controls.strips){
    const cleanup=controls.cleanup;
    const unbind=bindMixer(panel,controls.strips,point,paint);
    controls.cleanup=()=>{unbind();cleanup?.();};
  }
  if(controls.discs){
    const cleanup=controls.cleanup;
    const shelf=discShelf(root,controls.discs.create,controls.discs.vinyl);
    controls.presentDrawer=()=>shelf.flush();
    controls.drive=mountTray(controls.discs,read,paint,panel,root,camera,point,stage,shelf);
    controls.cleanup=()=>{cleanup();controls.drive.dispose();};
  }
  const deck=bindDeck(panel,key,controls,point,fit/15*100,paint,preview);
  function paint() {
    if(!dead && visible && !frame)frame=requestAnimationFrame(draw);
  }
  // Extend the orthographic viewport while a tape is outside the deck.
  // Keep the original camera for hit testing and the exact same pixels per unit.
  let wide=null,viewport;
  const frustum=new T.Frustum(),viewProjection=new T.Matrix4();
  const centre=new T.Vector3(),axis=new T.Vector3();
  function containDisc(body){
    if(!body?.visible || body.parent!==root)return;
    body.updateWorldMatrix(true,false);
    centre.setFromMatrixPosition(body.matrixWorld);
    axis.setFromMatrixColumn(body.matrixWorld,2).normalize();
    const scale=fit*body.scale.x;
    const radius=(key==="vinyl"?3.15:1.22)*scale;
    const halfDepth=(key==="vinyl" ? .104 : .023)*scale;
    // Support distance of the tilted cylinder against each side of the
    // actual viewport. Translate parallel to the screen to preserve depth.
    for(let i=0;i<4;i++){
      const plane=frustum.planes[i],n=plane.normal;
      const dot=Math.abs(n.dot(axis));
      const extent=radius*Math.sqrt(Math.max(0,1-dot*dot))+halfDepth*dot;
      const gap=extent-plane.distanceToPoint(centre);
      if(gap>0)centre.addScaledVector(new T.Vector3(n.x,n.y,0),gap/(n.x*n.x+n.y*n.y));
    }
    body.position.copy(root.worldToLocal(centre));
  }
  function stage(enabled){
    if(!enabled && !wide)return;
    if(enabled && wide && key==="tape")return;
    if(!enabled){
      panel.prepend(canvas);
      canvas.removeAttribute("style");
      canvas.classList.remove("transfer-stage");
      wide=null;
      sizeCanvas(false);
      paint();
      return;
    }
    const r=panel.getBoundingClientRect();
    if(!r.width || !r.height)return;
    if(wide && viewport.w===innerWidth && viewport.h===innerHeight &&
       ["left","top","width","height"].every(k=>viewport.rect[k]===r[k]))return;
    viewport={w:innerWidth,h:innerHeight,rect:r};
    const px=r.width/15;
    const cx=r.left+r.width/2,cy=r.top+r.height/2;
    const left=0;
    wide=camera.clone();
    if(key==="cd"){
      // Expand the existing frustum without moving the projected tray.
      wide.aspect=camera.aspect;
      Object.assign(wide.view,{fullWidth:r.width,fullHeight:r.height,offsetX:-r.left,
        offsetY:-r.top+camera.view.offsetY*px,width:innerWidth,height:innerHeight});
    }else Object.assign(wide,{left:(left-cx)/px,right:(innerWidth-cx)/px,top:cy/px,bottom:(cy-innerHeight)/px});
    wide.updateProjectionMatrix();
    if(controls.drive){
      wide.updateMatrixWorld();
      viewProjection.multiplyMatrices(wide.projectionMatrix,wide.matrixWorldInverse);
      // Inset the clipping planes by eight CSS pixels for the rim and shadow.
      viewProjection.premultiply(new T.Matrix4().makeScale(
        innerWidth/Math.max(1,innerWidth-16),innerHeight/Math.max(1,innerHeight-16),1));
      frustum.setFromProjectionMatrix(viewProjection);
    }
    controls.drawerPoint=slot=>{
      const world=new T.Vector3((slot.x-cx)/px,(cy-slot.y)/px,0);
      return {world,lip:(slot.lip || 0)/px,scale:Math.min(1,(slot.width || 4.93*fit*px)/(4.93*fit*px)),x:(world.x-root.position.x)/fit,
        y:((world.y-root.position.y)/fit+Math.sin(root.rotation.x)*3.95)/Math.cos(root.rotation.x)};
    };
    // Constrain the projected shell, including its depth, not just the cursor.
    const shellBounds=new T.Box3(new T.Vector3(-2.48,-1.84,-.53),new T.Vector3(2.48,1.72,.43));
    const toolbar=document.querySelector("#now-playing-overlay .np-topbar");
    const ceiling=wide.top-(toolbar?.getBoundingClientRect().bottom || 0)/px;
    const projected=new T.Box3();
    controls.keepInside=(body,clipped=false)=>{
      body.updateWorldMatrix(true,false);
      projected.copy(shellBounds).applyMatrix4(body.matrixWorld);
      const pad=7/px;
      const dx=Math.max(0,wide.left+pad-projected.min.x)+Math.min(0,wide.right-pad-projected.max.x);
      const dy=(clipped?0:Math.max(0,wide.bottom+pad-projected.min.y))+Math.min(0,ceiling-pad-projected.max.y);
      body.position.x+=dx/fit;
      body.position.y+=dy/(fit*Math.cos(root.rotation.x));
    };
    const ratio=Math.min(devicePixelRatio,1.5,1500/innerHeight,Math.sqrt(2100000/((innerWidth-left)*innerHeight)));
    renderer.setSize((innerWidth-left)*ratio,innerHeight*ratio,false);
    canvas.classList.add("transfer-stage");

    Object.assign(canvas.style,{left:left+"px",width:innerWidth-left+"px",height:innerHeight+"px"});
    // Expand over the queue, but stay beneath the room's ambient light.
    const room=face.closest("#now-playing-overlay");
    if(canvas.parentNode!==room)room.append(canvas);
  }
  function draw(now) {
    frame=0;
    if(!visible || dead || document.hidden)return;
    // Leave the GPU available for scrolling while the deck only winds reels.
    if(controls.scrolling && !wide && !hand && !transfer && now-last<49){
      paint();
      return;
    }
    const s=read();
    s.touch=deck.touch;
    s.reduced=reduced.matches;
    s.running=s.playing && !s.reduced;
    const dt=Math.min(.06,(now-last)/1000);
    last=now;
    s.dt=dt;
    controls.volume.rotation.z=(.5-s.volume)*Math.PI*1.5;
    controls.playState(s.playing);
    const {enabled}=s.light;
    const blend=s.reduced ? 1 : 1-Math.exp(-dt*16);
    const follow=(from,to)=>from==null || Math.abs(from-to)<.001 ? to : from+(to-from)*blend;
    const x=controls.lx=follow(controls.lx,s.light.x);
    const y=controls.ly=follow(controls.ly,s.light.y);
    s.lightX=enabled ? x : 0;
    // Keep the key light above the CD cabinet even near the bottom controls.
    light.position.set(enabled ? x*9 : -5,enabled ? (key==="cd" ? 6-y*3 : -y*9) : 9,10);
    light.castShadow=enabled;
    light.intensity=enabled ? 1.45*s.options.brightness : 1.15;
    light.color.set(s.options.tint);
    if(controls.reflection!==s.options.reflection){
      controls.reflection=s.options.reflection;
      root.traverse(o=>{if(o.material?.isMeshStandardMaterial)o.material.envMapIntensity=.32*controls.reflection;});
    }
    controls.sheen.rotation.z=enabled ? x*.47-y*.24 : 0;
    if(key==="tape")stage(!!hand || !!transfer || !!s.options.lifted || controls.inFlight());
    let moving=animate(s,dt) || Math.abs(x-s.light.x)+Math.abs(y-s.light.y)>.002;
    if(wide && controls.drive){
      containDisc(controls.drive.current);
      containDisc(controls.drive.incoming);
    }
    for(const button of keys){
      const locked=key==="tape" && button.name==="play" && s.playing;
      const target=button.base-(button.down ? .12 : (locked ? .065 : 0)+(button.hover && !s.reduced ? .029 : 0));
      button.part.position.z+=(target-button.part.position.z)*(s.reduced?1:1-Math.exp(-dt*32));
      moving ||= Math.abs(target-button.part.position.z)>.001;
    }
    deck.align();
    {
      // Rotating labels, hidden reels and speaker cones leave the silhouette unchanged.
      // Refresh during mechanical movement, plus the final settled frame.
      const shadows=renderer.shadowMap;
      shadows.autoUpdate=false;
      const signature=[light.position.x,light.position.y,enabled,!!wide,s.options.open].join(",");
      shadows.needsUpdate=!!wide || !!moving || controls.shadowMoving || signature!==controls.shadowKey;
      controls.shadowMoving=!!moving;
      controls.shadowKey=signature;
    }
    renderer.render(scene,wide||camera);
    cacheCabinetShadow();
    if(moving || (key==="tape" && wide && !transfer && !s.options.lifted) || (s.running && key!=="radio" && key!=="cd"))paint();
  }
  function sizeCanvas(repaint=true){
    if(wide)return;
    const width=face.clientWidth,height=face.clientHeight;
    if(!width || !height)return;
    const ratio=Math.min(devicePixelRatio,2,key==="tape"?1200/height:1800/width,Math.sqrt(1450000/(width*height)));
    const w=Math.floor(width*ratio),h=Math.floor(height*ratio);
    if(canvas.width===w && canvas.height===h)return;
    renderer.setSize(w,h,false);
    // Resizing clears WebGL immediately. Repaint before the browser composites.
    if(repaint && visible && !dead){
      cancelAnimationFrame(frame);
      draw(performance.now());
    }
  }
  function present(){
    if(dead || !face.clientWidth || !face.clientHeight)return;
    visible=true;
    controls.presentDrawer?.();
    sizeCanvas();
  }
  const resize=new ResizeObserver(()=>{if(wide && controls.drive)paint();else if(wide)stage(false);else sizeCanvas();});
  resize.observe(face);
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(!visible && wide)stage(false);paint();});
  observer.observe(face);
  document.addEventListener("visibilitychange",paint);
  reduced.addEventListener("change",paint);
  function dispose(){
    dead=true;
    if(wide)canvas.remove();
    controls.cleanup?.();
    deck.dispose();
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange",paint);
    reduced.removeEventListener("change",paint);
    observer.disconnect();resize.disconnect();
    scene.traverse(obj=>{
      if(obj.isInstancedMesh)obj.dispose();
      obj.geometry?.dispose();
      obj.material?.map?.dispose();
      obj.material?.dispose();
    });
    light.shadow.dispose();
    scene.environment.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    panel.remove();
    face.classList.remove("has-model");
  }
  return {paint,present,dispose};
}
