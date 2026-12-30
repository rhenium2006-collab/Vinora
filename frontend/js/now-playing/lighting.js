const storageKey = "vinora.room.light";
const clamp = value => Math.min(1, Math.max(0, value));

export function setupLighting(shell, paint) {
  const mode = document.getElementById("room-light-mode");
  const position = document.getElementById("light-position");
  const map = document.getElementById("light-map");
  const coordinates = document.getElementById("light-coordinates");
  const spot = document.getElementById("room-light");
  const glass = shell.querySelector(".np-lyrics-col");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const light = {};
  let fixed = {x:.25, y:.2};
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && ["off","fixed","follow"].includes(saved.mode)) {
      mode.value = saved.mode;
      if (Number.isFinite(saved.x) && Number.isFinite(saved.y))
        fixed = {x:clamp(saved.x), y:clamp(saved.y)};
    }
  } catch {}

  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify({mode:mode.value,...fixed})); } catch {}
  }
  function place(x,y) {
    light.x = x*2-1;
    light.y = y*2-1;
    // Move only the glow layer, without repainting the entire chassis.
    spot.style.transform = "translate3d("+((x-.5)*100)+"%,"+((y-.5)*100)+"%,0)";
    glass.style.setProperty("--reflection",light.enabled ? (12+x*76)+"%" : "-50%");
    glass.style.setProperty("--glare-angle",(105+24*y)+"deg");
    paint();
  }
  function update() {
    position.hidden = mode.value !== "fixed";
    light.enabled = mode.value !== "off";
    spot.hidden = !light.enabled;
    map.style.setProperty("--x",fixed.x*100+"%");
    map.style.setProperty("--y",fixed.y*100+"%");
    coordinates.value = "X "+Math.round(fixed.x*100)+"%   Y "+Math.round(fixed.y*100)+"%";
    if (mode.value === "fixed") place(fixed.x,fixed.y);
    else place(.25,.2);
  }
  mode.addEventListener("change",()=>{update();save();});
  reduced.addEventListener("change",update);
  shell.addEventListener("pointermove",event=>{
    if (!shell.dataset.room || mode.value!=="follow" || reduced.matches) return;
    place(clamp(event.clientX/window.innerWidth),clamp(event.clientY/window.innerHeight));
  },{passive:true});
  function drag(event) {
    const rect = map.getBoundingClientRect();
    fixed.x = clamp((event.clientX-rect.left)/rect.width);
    fixed.y = clamp((event.clientY-rect.top)/rect.height);
    update();
  }
  map.addEventListener("pointerdown",event=>{
    if (!event.isPrimary || event.button!==0) return;
    map.setPointerCapture(event.pointerId);
    drag(event);
  });
  map.addEventListener("pointermove",event=>{
    if (map.hasPointerCapture(event.pointerId)) drag(event);
  });
  map.addEventListener("lostpointercapture",save);
  map.addEventListener("keydown",event=>{
    const step = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[event.key];
    if (!step) return;
    event.preventDefault();
    fixed.x = clamp(fixed.x+step[0]*.05);
    fixed.y = clamp(fixed.y+step[1]*.05);
    update();
    save();
  });
  update();
  return light;
}
