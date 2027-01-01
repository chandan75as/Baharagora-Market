(()=>{
const SND_VER="3",SND_DIR="",DB_NAME="bhm_audio_db",STORE="clips";
const isVendor=Boolean(window.BG_SOUND_LIST&&!window.BHM_SOUND_LIST);
const MUTE_KEY=isVendor?"bg_sound_off":"bhm_sound_off";
const PEND_KEY="bhm_pending_snd",ENJOY_KEY="bhm_enjoy_ts",ENJOY_CD=10*60*1000;
const WELCOME_KEY="bhm_welcome_ts",WELCOME_CD=6*60*60*1000;
const STAY_KEY="bhm_session_start_ts",INFO_DONE_KEY="bhm_info_done",REG_PLAYED_KEY="bhm_reg_played";
const INFO_GAP_MS=5000;
const INFO_SCHEDULE=[
  {file:"information.mp3",ms:2*60*1000},
  {file:"information1.mp3",ms:4*60*1000},
  {file:"information2.mp3",ms:6*60*1000}
];
const BASE_LIST=window.BHM_SOUND_LIST||window.BG_SOUND_LIST||["button.mp3","home.mp3","stores.mp3","store.mp3","orders.mp3","order.mp3","order-confirm.mp3","cart.mp3","profile.mp3","login.mp3","logout.mp3","close.mp3","save.mp3","delete.mp3"];
const DEFAULT_LIST=Array.from(new Set([...BASE_LIST,"button.mp3","delete.mp3","order.mp3","order-confirm.mp3","orders.mp3","cart.mp3","cart-empty.mp3","enjoy.mp3","welcome.mp3","register.mp3","information.mp3","information1.mp3","information2.mp3"]));

const lG=(k,d=null)=>{try{const v=localStorage.getItem(k);return v===null?d:v}catch{return d}};
const lS=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const sG=k=>{try{return sessionStorage.getItem(k)}catch{return null}};
const sS=(k,v)=>{try{sessionStorage.setItem(k,v)}catch{}};
const sR=k=>{try{sessionStorage.removeItem(k)}catch{}};

let dbP=null,activeAudio=null,activeSrc=null,actx=null,tapTimes=[],blockedClip=null;
let isPlaying=false,lastSoundEndTs=Date.now();
const mem=new Map();

const openDB=()=>{
  if(dbP)return dbP;
  if(!("indexedDB"in window))return Promise.resolve(null);
  dbP=new Promise(res=>{
    try{
      const r=indexedDB.open(DB_NAME,1);
      r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE)};
      r.onsuccess=()=>res(r.result);r.onerror=()=>res(null);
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
  const k=cacheKey(f);if(mem.has(k))return mem.get(k);
  const cached=await idbGet(k);if(cached){mem.set(k,cached);return cached}
  try{
    const r=await fetch(fileUrl(f),{cache:"no-cache"});if(!r.ok)return null;
    const b=await r.blob();if(!b||!b.size)return null;
    mem.set(k,b);idbPut(k,b);return b;
  }catch{return null}
};

const markEnded=()=>{
  if(isPlaying){isPlaying=false;lastSoundEndTs=Date.now()}
};

const stopAll=()=>{
  if(activeSrc){try{activeSrc.stop()}catch{}activeSrc=null}
  if(activeAudio){try{activeAudio.pause();activeAudio.currentTime=0}catch{}activeAudio=null}
  markEnded();
};

const isMuted=()=>lG(MUTE_KEY)==="1"||(!isVendor&&lG("bhm_sound_off")==="1");
const toggleMute=()=>{const next=!isMuted();lS(MUTE_KEY,next?"1":"0");if(next){blockedClip=null;stopAll()}return next};

const getStoredUser=()=>{
  if(window.BHM&&BHM.user&&BHM.user.uid)return BHM.user;
  try{const u=JSON.parse(lG("bhm_user","null")||"null");return u&&u.uid?u:null}catch{return null}
};

const isLoggedIn=()=>Boolean(getStoredUser());

const getCartQty=()=>{
  let c=(window.BHM&&BHM.cart&&typeof BHM.cart==="object")?BHM.cart:null;
  if(!c){try{c=JSON.parse(lG("bhm_cart","{}")||"{}")}catch{c={}}}
  let t=0;
  for(const v of Object.values(c||{})){const n=Math.floor(Number(v)||0);if(n>0)t+=n}
  return t;
};

const playHtmlFallback=(file,blob,onEnd,isAuto)=>{
  const done=()=>{markEnded();if(typeof onEnd==="function"){const f=onEnd;onEnd=null;f()}};
  try{
    const url=blob?URL.createObjectURL(blob):fileUrl(file);
    const a=new Audio(url);
    a.preload="auto";activeAudio=a;isPlaying=true;
    const clean=()=>{if(blob)try{URL.revokeObjectURL(url)}catch{}if(activeAudio===a)activeAudio=null;done()};
    a.onended=clean;a.onerror=clean;
    const p=a.play();
    if(p&&p.catch)p.catch(()=>{clean();if(isAuto)blockedClip=file});
  }catch{done();if(isAuto)blockedClip=file}
};

const play=async(file,onEnd,isAuto=false)=>{
  const done=()=>{markEnded();if(typeof onEnd==="function"){const f=onEnd;onEnd=null;f()}};
  if(!file||isMuted())return done();
  stopAll();
  isPlaying=true;
  try{
    const blob=await fetchBlob(file);
    if(!blob){playHtmlFallback(file,null,done,isAuto);return}
    const ctx=getCtx();
    if(ctx&&ctx.state==="running"&&blob.arrayBuffer){
      try{
        const ab=await blob.arrayBuffer(),buf=await ctx.decodeAudioData(ab.slice(0));
        const src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);
        activeSrc=src;src.onended=()=>{if(activeSrc===src)activeSrc=null;done()};src.start(0);return;
      }catch{}
    }
    playHtmlFallback(file,blob,done,isAuto);
  }catch{playHtmlFallback(file,null,done,isAuto)}
};

const preload=list=>{(Array.isArray(list)?list:DEFAULT_LIST).forEach(f=>{if(f)fetchBlob(f).catch(()=>{})})};

const page=document.body&&document.body.dataset.page;

// Unlock blocked autoplay clip on first touch on new page
const tryUnlockBlocked=()=>{
  getCtx();
  if(blockedClip&&!isMuted()){
    const f=blockedClip;blockedClip=null;
    setTimeout(()=>play(f,null,false),20);
    return true;
  }
  return false;
};
["touchstart","pointerdown"].forEach(ev=>document.addEventListener(ev,()=>{tryUnlockBlocked()},{passive:true}));

// Auto click sound with cart-empty check, cart.html rules, and store.html spam/enjoy rule
document.addEventListener("click",e=>{
  if(tryUnlockBlocked())return;
  const el=e.target.closest("[data-sound]");
  if(!el||el.hasAttribute("data-no-sound")||el.disabled)return;
  let f=el.getAttribute("data-sound");if(!f)return;
  getCtx();

  const act=el.getAttribute("data-act");
  if(page==="store"&&(act==="add"||act==="qty"||act==="del")){
    const now=Date.now();
    tapTimes=tapTimes.filter(t=>now-t<2500);
    tapTimes.push(now);
    const lastEnjoy=Number(lG(ENJOY_KEY,"0")||0);
    if(tapTimes.length>=5&&now-lastEnjoy>=ENJOY_CD){
      lS(ENJOY_KEY,String(now));tapTimes=[];f="enjoy.mp3";
    }else f="button.mp3";
  }else if(page==="cart"){
    if(el.id==="clrAllBtn")f="delete.mp3";
    else if(act==="view"||act==="rm"||act==="qty"||act==="del-item"||el.id==="cfYes"||el.id==="cfNo"||el.id==="scmClose"||el.id==="scmSelectBtn"){
      f="button.mp3";
    }
  }

  const a=el.closest("a[href]");
  if(f==="cart.mp3"||(a&&/cart\.html/i.test(a.getAttribute("href")||""))){
    f=getCartQty()>0?"cart.mp3":"cart-empty.mp3";
  }

  if(a){
    const h=a.getAttribute("href")||"";
    if(h&&h!=="#"&&a.target!=="_blank"){
      try{if(new URL(a.href,location.href).origin===location.origin){if(!isMuted())sS(PEND_KEY,f);return}}catch{}
    }
  }
  play(f);
},true);

// Play pending navigation sound after loader clears (re-checks cart state!)
const runPending=()=>{
  let p=sG(PEND_KEY);if(!p)return;
  sR(PEND_KEY);if(isMuted())return;
  if(p==="cart.mp3"||p==="cart-empty.mp3"){
    p=getCartQty()>0?"cart.mp3":"cart-empty.mp3";
  }
  const fire=()=>play(p,null,true),ldr=document.getElementById("bgLoader");
  if(ldr&&!ldr.classList.contains("hide"))setTimeout(fire,900);else setTimeout(fire,120);
};

// Auto welcome.mp3 on login redirect (clears PEND_KEY to stop overlap!) OR every 6 hours
if(page==="login"){
  addEventListener("pagehide",()=>{sS("bhm_from_login","1")});
}else if(page==="home"){
  const fromLogin=/login\.html/i.test(document.referrer||"")||sG("bhm_from_login")==="1";
  const now=Date.now(),lastW=Number(lG(WELCOME_KEY,"0")||0);
  const dueForWelcome=isLoggedIn()&&(now-lastW>=WELCOME_CD);
  if(fromLogin){
    sR(PEND_KEY); // prevent login.mp3 / welcome.mp3 overlap
    sR("bhm_from_login");
  }
  if(fromLogin||dueForWelcome){
    if(!isMuted()){
      lS(WELCOME_KEY,String(now));
      const playWelcome=()=>play("welcome.mp3",null,true),ldr=document.getElementById("bgLoader");
      if(ldr&&!ldr.classList.contains("hide"))setTimeout(playWelcome,950);else setTimeout(playWelcome,150);
    }
  }
}

// Auto register.mp3 once when a first-time user opens registration/KYC form
const checkRegisterSound=()=>{
  if(isVendor||page==="login"||isMuted()||sG(REG_PLAYED_KEY)==="1")return;
  const u=getStoredUser();
  const hasKycForm=Boolean(document.querySelector("#kycForm,[data-register-form],#regForm"));
  const needsKyc=u&&(u.kycDone!==true||!u.phoneVerified)&&lG("bhm_kyc_"+u.uid)!=="1";
  if(hasKycForm||((page==="profile"||page==="register")&&needsKyc)){
    sS(REG_PLAYED_KEY,"1");
    setTimeout(()=>play("register.mp3",null,true),650);
  }
};

// Session stay timer for information.mp3 (2m), information1.mp3 (4m), information2.mp3 (6m) with 5s gap
const getInfoDone=()=>{
  try{const arr=JSON.parse(sG(INFO_DONE_KEY)||"[]");return Array.isArray(arr)?arr:[]}catch{return[]}
};
const markInfoDone=f=>{
  const arr=getInfoDone();
  if(!arr.includes(f)){arr.push(f);sS(INFO_DONE_KEY,JSON.stringify(arr))}
};

if(!isVendor){
  if(!sG(STAY_KEY))sS(STAY_KEY,String(Date.now()));
  setInterval(()=>{
    if(isMuted()||document.hidden||page==="login")return;
    if(isPlaying)return;
    const now=Date.now();
    if(now-lastSoundEndTs<INFO_GAP_MS)return;
    const stayStart=Number(sG(STAY_KEY)||now);
    const elapsed=now-stayStart;
    const done=getInfoDone();
    const due=INFO_SCHEDULE.find(x=>elapsed>=x.ms&&!done.includes(x.file));
    if(due){
      markInfoDone(due.file);
      play(due.file,null,true);
    }
  },2000);
}

let preloaded=false;
const bootPreload=()=>{if(preloaded)return;preloaded=true;preload(DEFAULT_LIST)};
["touchstart","pointerdown","click"].forEach(ev=>document.addEventListener(ev,()=>{getCtx();bootPreload()},{once:true,passive:true}));
setTimeout(bootPreload,1800);

const onReady=()=>{runPending();setTimeout(checkRegisterSound,450)};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",onReady);
else onReady();

document.addEventListener("visibilitychange",()=>{if(document.hidden)stopAll()});
addEventListener("pagehide",stopAll);

const api={play,stopAll,isMuted,toggleMute,preload,playRegister:()=>play("register.mp3"),version:SND_VER};
window.BHMSound=api;window.BHM_SND=api;window.BGSound=api;
})();
