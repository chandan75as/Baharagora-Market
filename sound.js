(()=>{
const SND_VER="1",SND_DIR="",DB_NAME="bhm_audio_db",STORE="clips";
const isVendor=Boolean(window.BG_SOUND_LIST&&!window.BHM_SOUND_LIST);
const MUTE_KEY=isVendor?"bg_sound_off":"bhm_sound_off";
const PEND_KEY="bhm_pending_snd";
const DEFAULT_LIST=window.BHM_SOUND_LIST||window.BG_SOUND_LIST||["button.mp3","home.mp3","stores.mp3","store.mp3","orders.mp3","cart.mp3","profile.mp3","login.mp3","logout.mp3","add.mp3","plus.mp3","minus.mp3","delete.mp3","close.mp3","save.mp3"];

const lG=(k,d=null)=>{try{const v=localStorage.getItem(k);return v===null?d:v}catch{return d}};
const lS=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const sG=k=>{try{return sessionStorage.getItem(k)}catch{return null}};
const sR=k=>{try{sessionStorage.removeItem(k)}catch{}};

let dbP=null,activeAudio=null,activeSrc=null,actx=null;
const mem=new Map();

const openDB=()=>{
  if(dbP)return dbP;
  if(!("indexedDB"in window))return Promise.resolve(null);
  dbP=new Promise(res=>{
    try{
      const r=indexedDB.open(DB_NAME,1);
      r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE)};
      r.onsuccess=()=>res(r.result);
      r.onerror=()=>res(null);
    }catch{res(null)}
  });
  return dbP;
};

const idbGet=async k=>{
  const d=await openDB();if(!d)return null;
  return new Promise(res=>{
    try{const tx=d.transaction(STORE,"readonly"),rq=tx.objectStore(STORE).get(k);rq.onsuccess=()=>res(rq.result||null);rq.onerror=()=>res(null)}
    catch{res(null)}
  });
};

const idbPut=async(k,v)=>{
  const d=await openDB();if(!d)return;
  try{const tx=d.transaction(STORE,"readwrite");tx.objectStore(STORE).put(v,k)}catch{}
};

const getCtx=()=>{
  if(!actx){const C=window.AudioContext||window.webkitAudioContext;if(C)try{actx=new C()}catch{}}
  if(actx&&actx.state==="suspended")try{actx.resume()}catch{}
  return actx;
};

const cacheKey=f=>`${SND_VER}:${f}`;
const fileUrl=f=>/^https?:\/\//i.test(f)?f:`${SND_DIR}${f}?v=${SND_VER}`;

const fetchBlob=async f=>{
  const k=cacheKey(f);
  if(mem.has(k))return mem.get(k);
  const cached=await idbGet(k);
  if(cached){mem.set(k,cached);return cached}
  try{
    const r=await fetch(fileUrl(f),{cache:"force-cache"});
    if(!r.ok)return null;
    const b=await r.blob();
    if(!b||!b.size)return null;
    mem.set(k,b);idbPut(k,b);return b;
  }catch{return null}
};

const stopAll=()=>{
  if(activeSrc){try{activeSrc.stop()}catch{}activeSrc=null}
  if(activeAudio){try{activeAudio.pause();activeAudio.currentTime=0}catch{}activeAudio=null}
};

const isMuted=()=>lG(MUTE_KEY)==="1"||lG("bhm_sound_off")==="1"&&!isVendor;

const toggleMute=()=>{
  const next=!isMuted();
  lS(MUTE_KEY,next?"1":"0");
  if(next)stopAll();
  return next;
};

const play=async(file,onEnd)=>{
  const done=()=>{if(typeof onEnd==="function"){const f=onEnd;onEnd=null;f()}};
  if(!file||isMuted())return done();
  stopAll();
  try{
    const blob=await fetchBlob(file);
    if(!blob)return done();
    const ctx=getCtx();
    if(ctx&&blob.arrayBuffer){
      try{
        const ab=await blob.arrayBuffer();
        const buf=await ctx.decodeAudioData(ab.slice(0));
        const src=ctx.createBufferSource();
        src.buffer=buf;src.connect(ctx.destination);
        activeSrc=src;
        src.onended=()=>{if(activeSrc===src)activeSrc=null;done()};
        src.start(0);
        return;
      }catch{}
    }
    const url=URL.createObjectURL(blob);
    const a=new Audio(url);
    a.preload="auto";activeAudio=a;
    const clean=()=>{URL.revokeObjectURL(url);if(activeAudio===a)activeAudio=null;done()};
    a.onended=clean;a.onerror=clean;
    const p=a.play();
    if(p&&p.catch)p.catch(clean);
  }catch{done()}
};

const preload=list=>{
  const arr=Array.isArray(list)?list:DEFAULT_LIST;
  arr.forEach(f=>{if(f)fetchBlob(f).catch(()=>{})});
};

// Auto-play for any element with data-sound="..."
document.addEventListener("click",e=>{
  const el=e.target.closest("[data-sound]");
  if(!el||el.hasAttribute("data-no-sound")||el.disabled)return;
  const f=el.getAttribute("data-sound");
  if(!f)return;
  getCtx();
  // Links with href are handled via pending sound on navigation pages
  const a=el.closest("a[href]");
  if(a){
    const h=a.getAttribute("href")||"";
    if(h&&h!=="#"&&a.target!=="_blank"){
      try{if(new URL(a.href,location.href).origin===location.origin){if(!isMuted())sessionStorage.setItem(PEND_KEY,f);return}}catch{}
    }
  }
  play(f);
},true);

// Play pending navigation sound after page loader clears
const runPending=()=>{
  const p=sG(PEND_KEY);
  if(!p)return;
  sR(PEND_KEY);
  if(isMuted())return;
  const fire=()=>play(p);
  const ldr=document.getElementById("bgLoader");
  if(ldr&&!ldr.classList.contains("hide"))setTimeout(fire,900);
  else setTimeout(fire,120);
};

// Preload silently after first interaction or short idle delay
let preloaded=false;
const bootPreload=()=>{if(preloaded)return;preloaded=true;preload(DEFAULT_LIST)};
["touchstart","pointerdown","click"].forEach(ev=>document.addEventListener(ev,()=>{getCtx();bootPreload()},{once:true,passive:true}));
setTimeout(bootPreload,1800);

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",runPending);
else runPending();

document.addEventListener("visibilitychange",()=>{if(document.hidden)stopAll()});
addEventListener("pagehide",stopAll);

const api={play,stopAll,isMuted,toggleMute,preload,version:SND_VER};
window.BHMSound=api;
window.BHM_SND=api;
window.BGSound=api;
})();
