const firebaseConfig = {
  apiKey: "AIzaSyDJpAJnpDwmgoTKFQfPcM-_viLC_2PsIBs",
  authDomain: "baharagora-market.firebaseapp.com",
  projectId: "baharagora-market",
  storageBucket: "baharagora-market.firebasestorage.app",
  messagingSenderId: "880763988361",
  appId: "1:880763988361:web:987f88ff6ee4acba955958",
  measurementId: "G-7J2D6YGGJY"
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

const auth = firebase.auth();
const db = firebase.firestore();
const LOGO_URL = "https://iili.io/oIW0Ilj.png";
const FALLBACK_SVG = '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#93C5FD" stroke-width="1.8"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/></svg>';

const DEFAULT_SETTINGS = {
  deliveryFee: 20,
  lateNightFee: 15,
  platformFee: 0,
  minGroceryOrder: 99,
  restaurantAdvancePct: 25,
  upiId: ""
};

const BHM_STORES_TTL = 10 * 60 * 1000;
const BHM_SETTINGS_TTL = 15 * 60 * 1000;
const BHM_USER_TTL = 10 * 60 * 1000;
const BHM_MIN_LOADER_MS = 1000;

const BHM = {
  stores: [],
  cart: {},
  orders: [],
  user: null,
  settings: { ...DEFAULT_SETTINGS },
  activeModalId: null,
  loaderStartTime: Date.now(),
  _loaderHiding: false,
  _ordersListening: false,

  extractYTId(url) {
    if (!url) return "";
    const m = String(url).trim().match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : (/^[a-zA-Z0-9_-]{11}$/.test(url.trim()) ? url.trim() : "");
  },

  getRemainingLoaderMs() {
    return Math.max(0, BHM_MIN_LOADER_MS - (Date.now() - (this.loaderStartTime || 0)));
  },

  showFullLoader() {
    if (document.getElementById("bhmFullLoader")) return;
    this.loaderStartTime = Date.now();
    this._loaderHiding = false;
    const svg = document.createElement("div");
    svg.innerHTML = '<svg style="display:none" aria-hidden="true"><defs><filter id="bhm-gooey"><feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur"/><feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9" result="gooey"/><feComposite in="SourceGraphic" in2="gooey" operator="atop"/></filter></defs></svg>';
    const st = document.createElement("style");
    st.textContent = `
      #bhmFullLoader{position:fixed;inset:0;z-index:9999;background:linear-gradient(135deg,#1E7CE0,#4AA6F8);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;transition:opacity .32s ease,visibility .32s ease}
      #bhmFullLoader.hide{opacity:0;visibility:hidden;pointer-events:none}
      .bg-logo-p{width:68px;height:68px;border-radius:50%;border:2.5px solid rgba(255,255,255,.9);overflow:hidden;box-shadow:0 10px 26px rgba(0,0,0,.2)}
      .bg-logo-p img{width:100%;height:100%;object-fit:cover;display:block}
      .bhm-gc{position:relative;width:140px;height:48px;display:flex;align-items:center;justify-content:center;filter:url('#bhm-gooey')}
      .bhm-gd{position:absolute;width:20px;height:20px;border-radius:50%;background:#FFFFFF}
      .bhm-gdc{width:24px;height:24px;animation:bhmP 1.4s infinite}
      .bhm-gdl{animation:bhmL 1.4s infinite}
      .bhm-gdr{animation:bhmR 1.4s infinite}
      @keyframes bhmP{0%,100%{transform:scale(1.15)}50%{transform:scale(.85)}}
      @keyframes bhmL{0%,100%{transform:translateX(0) scale(.9)}50%{transform:translateX(-34px) scale(1)}}
      @keyframes bhmR{0%,100%{transform:translateX(0) scale(.9)}50%{transform:translateX(34px) scale(1)}}
    `;
    document.head.appendChild(st);
    const el = document.createElement("div");
    el.id = "bhmFullLoader";
    el.innerHTML = `<div class="bg-logo-p"><img src="${LOGO_URL}" alt="Baharagora Market"/></div><div style="color:#FFF;font-size:18px;font-weight:800">Baharagora Market</div><div class="bhm-gc"><div class="bhm-gd bhm-gdl"></div><div class="bhm-gd bhm-gdc"></div><div class="bhm-gd bhm-gdr"></div></div>`;
    document.body.appendChild(svg);
    document.body.appendChild(el);
    setTimeout(() => this.hideFullLoader(), 2500);
  },

  hideFullLoader() {
    const el = document.getElementById("bhmFullLoader");
    if (!el || this._loaderHiding) return;
    this._loaderHiding = true;
    const wait = this.getRemainingLoaderMs();
    if (wait > 0) {
      setTimeout(() => {
        const node = document.getElementById("bhmFullLoader");
        if (node) node.classList.add("hide");
      }, wait);
    } else {
      el.classList.add("hide");
    }
  },

  async loadSettings(force) {
    const now = Date.now();
    let ts = 0;
    try { ts = Number(localStorage.getItem("bhm_settings_ts") || 0); } catch (e) {}
    const fresh = ts > 0 && (now - ts) < BHM_SETTINGS_TTL;
    if (!force && fresh) return;

    try {
      const doc = await db.collection("settings").doc("platformConfig").get();
      if (doc.exists) {
        this.settings = { ...DEFAULT_SETTINGS, ...doc.data() };
        try {
          localStorage.setItem("bhm_settings", JSON.stringify(this.settings));
          localStorage.setItem("bhm_settings_ts", String(now));
        } catch (e) {}
        if (window.onPageRender) window.onPageRender();
      }
    } catch (e) {}
  },

  async refreshStores(force) {
    const now = Date.now();
    let ts = 0;
    try { ts = Number(localStorage.getItem("bhm_stores_ts") || 0); } catch (e) {}
    const page = document.body.dataset.page || "";
    const reqStoreId = page === "store" ? new URLSearchParams(location.search).get("id") : "";
    const missingRequested = Boolean(reqStoreId && !this.stores.some(s => s.id === reqStoreId || s.uid === reqStoreId));
    const cacheFresh = this.stores.length > 0 && ts > 0 && (now - ts) < BHM_STORES_TTL && !missingRequested;

    if (!force && cacheFresh) {
      this.hideFullLoader();
      return;
    }

    try {
      const snap = await db.collection("stores").get();
      this.stores = snap.docs
        .map(d => ({
          id: d.id,
          ...d.data(),
          products: Array.isArray(d.data().products) ? d.data().products : []
        }))
        .filter(s => s.name && s.isApproved !== false && s.status !== "pending");
      try {
        localStorage.setItem("bhm_stores", JSON.stringify(this.stores));
        localStorage.setItem("bhm_stores_ts", String(now));
      } catch (e) {}
      if (window.onPageRender) window.onPageRender();
    } catch (e) {}
    this.hideFullLoader();
  },

  listenOrdersForPage(uid) {
    if (!uid || this._ordersListening) return;
    if ((document.body.dataset.page || "") !== "orders") return;
    this._ordersListening = true;
    db.collection("orders").where("uid", "==", uid).limit(30).onSnapshot(snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      this.orders = list;
      try { localStorage.setItem("bhm_orders", JSON.stringify(list)); } catch (e) {}
      if (window.onPageRender) window.onPageRender();
    }, () => {});
  },

  async refreshUser(fbUser, force) {
    if (!fbUser) return;
    const now = Date.now();
    const page = document.body.dataset.page || "";
    let cached = null;
    let userTs = 0;
    try {
      cached = JSON.parse(localStorage.getItem("bhm_user") || "null");
      userTs = Number(localStorage.getItem("bhm_user_ts") || 0);
    } catch (e) {}

    const sameUser = Boolean(cached && cached.uid === fbUser.uid);
    const cacheValid = sameUser && userTs > 0 && (now - userTs) < BHM_USER_TTL && cached.kycDone === true;
    const needFresh = force ||
      !cacheValid ||
      page === "profile" ||
      page === "login" ||
      (page === "cart" && (!cached || cached.phoneVerified !== true));

    let data = sameUser ? cached : {};
    let docExists = false;

    if (needFresh) {
      try {
        const doc = await db.collection("users").doc(fbUser.uid).get();
        if (doc.exists) {
          docExists = true;
          data = doc.data() || {};
          try { localStorage.setItem("bhm_user_ts", String(now)); } catch (e) {}
        } else {
          data = sameUser ? cached : {};
          try {
            localStorage.removeItem("bhm_kyc_" + fbUser.uid);
            localStorage.removeItem("bhm_user_ts");
          } catch (e) {}
        }
      } catch (e) {
        data = sameUser ? cached : {};
      }
    } else {
      docExists = true;
    }

    const pvCache = localStorage.getItem("bhm_pv_" + fbUser.uid);
    const kycCache = !docExists && localStorage.getItem("bhm_kyc_" + fbUser.uid) === "1";
    const phone = String(data.phone || "").trim();
    const pendingPhone = String(data.pendingPhone || "").trim();
    const address = String(data.address || "").trim();
    const phoneVerified = Boolean(data.phoneVerified === true || (pvCache && phone && phone === pvCache));
    if (phoneVerified && phone) {
      try { localStorage.setItem("bhm_pv_" + fbUser.uid, phone); } catch (e) {}
    }

    const kycDone = Boolean(
      data.kycDone === true ||
      kycCache ||
      ((phone || pendingPhone) && address)
    );
    if (kycDone) {
      try {
        localStorage.setItem("bhm_kyc_" + fbUser.uid, "1");
        sessionStorage.removeItem("bhm_kyc_bounce_" + fbUser.uid);
      } catch (e) {}
    }

    this.user = {
      uid: fbUser.uid,
      name: String(data.name || fbUser.displayName || "").trim(),
      email: String(fbUser.email || data.email || "").trim(),
      photo: String(fbUser.photoURL || data.photo || "").trim(),
      phone,
      phoneVerified,
      address,
      pendingOtp: data.pendingOtp || "",
      pendingPhone,
      kycDone
    };
    try { localStorage.setItem("bhm_user", JSON.stringify(this.user)); } catch (e) {}
    this.updateHeader();

    const bounceKey = "bhm_kyc_bounce_" + fbUser.uid;
    if (!kycDone && page !== "login" && page !== "profile") {
      let alreadyBounced = false;
      try { alreadyBounced = Boolean(sessionStorage.getItem(bounceKey)); } catch (e) {}
      if (!alreadyBounced) {
        try { sessionStorage.setItem(bounceKey, "1"); } catch (e) {}
        location.replace("login.html?next=" + encodeURIComponent(location.pathname.split("/").pop() || "index.html"));
        return;
      }
    }

    this.listenOrdersForPage(fbUser.uid);
    if (window.onAuthReady) window.onAuthReady(this.user);
    if (window.onPageRender) window.onPageRender();
  },

  init() {
    this.setupPopups();
    this.updateHeader();
    this.updateBadge();
    this.showFullLoader();
    if (window.onPageRender) window.onPageRender();

    const page = document.body.dataset.page || "";
    this.loadSettings(page === "cart" && (Date.now() - Number(localStorage.getItem("bhm_settings_ts") || 0) > 5 * 60 * 1000));
    this.refreshStores(false);

    auth.onAuthStateChanged(async fbUser => {
      if (!fbUser) {
        this.user = null;
        this.orders = [];
        try {
          localStorage.removeItem("bhm_user");
          localStorage.removeItem("bhm_user_ts");
          localStorage.removeItem("bhm_orders");
        } catch (e) {}
        this.updateHeader();
        if (window.onAuthReady) window.onAuthReady(null);
        if (window.onPageRender) window.onPageRender();
        return;
      }
      await this.refreshUser(fbUser, false);
    });
  },

  updateHeader() {
    const ok = Boolean(this.user && this.user.uid);
    const firstName = (this.user && this.user.name) ? this.user.name.split(" ")[0] : "";
    const mBtn = document.getElementById("mAuth"), mTxt = document.getElementById("mAuthTxt");
    const dBtn = document.getElementById("dAuth"), dTxt = document.getElementById("dAuthTxt");
    if (mBtn && mTxt) {
      mBtn.classList.toggle("in", ok);
      mBtn.href = ok ? "profile.html" : "login.html";
      mTxt.textContent = ok ? (firstName || "Account") : "Login";
    }
    if (dBtn && dTxt) {
      dBtn.classList.toggle("in", ok);
      dBtn.href = ok ? "profile.html" : "login.html";
      dTxt.textContent = ok ? ((firstName || "Account") + " • Account") : "Login to Purchase";
    }
  },

  toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("s");
    setTimeout(() => t.classList.remove("s"), 2200);
  },

  getUnitPrice(p, qty) {
    const bq = Number(p.bulkQty || 0), bp = Number(p.bulkPrice || 0);
    return (bq >= 2 && bp > 0 && qty >= bq) ? bp : Number(p.price || 0);
  },

  findProduct(id) {
    for (const s of this.stores) {
      const p = (s.products || []).find(x => x.id === id);
      if (p) {
        return {
          ...p,
          storeName: s.name,
          storeId: s.id,
          storeCategory: s.category || "Grocery",
          storeTime: s.time || "45 mins",
          storeMinOrder: Number(s.minOrder || 0)
        };
      }
    }
    return null;
  },

  isRestaurantCategory(cat) {
    return /hotel|restaurant|cafe|dhaba|food/i.test(String(cat || ""));
  },

  saveCart() {
    try { localStorage.setItem("bhm_cart", JSON.stringify(this.cart)); } catch (e) {}
    this.updateBadge();
    if (window.onPageRender) window.onPageRender();
    if (this.activeModalId) {
      const slot = document.getElementById("modalQtySlot");
      if (slot) slot.innerHTML = this.qtyBtn(this.activeModalId);
    }
  },

  updateBadge() {
    const n = Object.values(this.cart).reduce((a, b) => a + Number(b || 0), 0);
    const b = document.getElementById("cBdg");
    if (b) {
      b.textContent = n;
      b.classList.toggle("h", n === 0);
    }
  },

  add(id) {
    this.cart[id] = (this.cart[id] || 0) + 1;
    this.saveCart();
    this.toast(this.user ? "Added to cart" : "Added • Login to buy");
  },

  qty(id, d) {
    if (!this.cart[id]) return;
    this.cart[id] += d;
    if (this.cart[id] <= 0) delete this.cart[id];
    this.saveCart();
  },

  qtyBtn(id) {
    const n = this.cart[id] || 0;
    return n
      ? `<div class="qtyc" onclick="event.preventDefault();event.stopPropagation()"><button type="button" class="qtyb" onclick="BHM.qty('${id}',-1)">-</button><span class="qtyv">${n}</span><button type="button" class="qtyb" onclick="BHM.qty('${id}',1)">+</button></div>`
      : `<button type="button" class="addb" onclick="event.preventDefault();event.stopPropagation();BHM.add('${id}')">+ Add</button>`;
  },

  cardHTML(p, showStore = false) {
    const hb = Number(p.bulkQty || 0) >= 2 && Number(p.bulkPrice || 0) > 0;
    const esc = s => String(s || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
    return `<div class="pcard"><div><div class="pimg-sq" onclick="BHM.openProd('${esc(p.id)}',event)">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"/><div style="display:none;width:100%;height:100%;align-items:center;justify-content:center">${FALLBACK_SVG}</div>` : FALLBACK_SVG}</div>${showStore ? `<a href="store.html?id=${esc(p.sid)}" class="pstag" style="display:block">${esc(p.sn)}</a>` : ""}<div class="pnm" onclick="BHM.openProd('${esc(p.id)}',event)" style="cursor:pointer">${esc(p.name)}</div><div class="pun">${esc(p.unit)}</div></div><div class="pbot"><div><span class="ppr">Rs. ${Number(p.price || 0)}</span>${hb ? `<div><span class="bbdg" style="background:#EAF9EF;color:#2E9E55">${p.bulkQty}+ @ Rs. ${p.bulkPrice}</span></div>` : ""}${p.bazaar ? '<div><span class="bbdg">Bazaar Rate</span></div>' : ""}</div>${this.qtyBtn(p.id)}</div></div>`;
  },

  setupPopups() {
    if (document.getElementById("bhmPopups")) return;
    const st = document.createElement("style");
    st.textContent = `.bhm-ovl{position:fixed;inset:0;z-index:999;background:rgba(15,23,42,.82);backdrop-filter:blur(5px);display:none;align-items:center;justify-content:center;padding:16px}.bhm-ovl.open{display:flex}.bhm-x{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:50%;background:rgba(15,23,42,.88);color:#FFF;border:2px solid #FFF;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:10;font-weight:800}.bhm-lbox{position:relative;background:#1E7CE0;border:2px solid #FFF;border-radius:24px;padding:22px;max-width:340px;width:100%;text-align:center}.bhm-lbox img{width:100%;max-height:260px;object-fit:contain;border-radius:14px}.bhm-pmod{position:relative;background:#FFF;border-radius:22px;max-width:390px;width:100%;overflow:hidden}.bhm-pmi{width:100%;aspect-ratio:1/1;background:#F8FAFC;display:flex;align-items:center;justify-content:center;overflow:hidden}.bhm-pmi img{width:100%;height:100%;object-fit:contain}.pimg-sq{width:100%;aspect-ratio:1/1;border-radius:12px;overflow:hidden;margin-bottom:8px;background:#F8FAFC;display:flex;align-items:center;justify-content:center;cursor:pointer}.pimg-sq img{width:100%;height:100%;object-fit:contain;padding:4px}`;
    document.head.appendChild(st);
    const d = document.createElement("div");
    d.id = "bhmPopups";
    d.innerHTML = `<div class="bhm-ovl" id="logoOvl" onclick="if(event.target===this)this.classList.remove('open')"><div class="bhm-lbox"><button type="button" class="bhm-x" onclick="logoOvl.classList.remove('open')">×</button><img src="${LOGO_URL}" alt="Logo"/><div style="color:#FFF;font-size:17px;font-weight:800;margin-top:10px">Baharagora Market</div><div style="color:#EBF5FF;font-size:12px;margin-top:2px">BG Market is now online live</div></div></div><div class="bhm-ovl" id="prodOvl" onclick="if(event.target===this)BHM.closeProd()"><div class="bhm-pmod" id="prodModBox"></div></div>`;
    document.body.appendChild(d);
  },

  openLogo(e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    document.getElementById("logoOvl").classList.add("open");
  },

  openProd(id, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const p = this.findProduct(id);
    if (!p) return;
    this.activeModalId = id;
    const esc = s => String(s || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
    const hb = Number(p.bulkQty || 0) >= 2 && Number(p.bulkPrice || 0) > 0;
    document.getElementById("prodModBox").innerHTML = `<button type="button" class="bhm-x" onclick="BHM.closeProd()">×</button><div class="bhm-pmi">${p.image ? `<img src="${esc(p.image)}" alt="" onerror="this.style.display='none'"/>` : FALLBACK_SVG}</div><div style="padding:16px"><a href="store.html?id=${esc(p.storeId)}" style="display:inline-block;font-size:11px;font-weight:800;color:#1E7CE0;background:#EBF5FF;padding:3px 8px;border-radius:6px;margin-bottom:6px">${esc(p.storeName)} • ${esc(p.storeTime)}</a><h3 style="font-size:17px;font-weight:800;margin-bottom:3px">${esc(p.name)}</h3><div style="font-size:13px;color:#64748B;margin-bottom:10px">Unit: <strong>${esc(p.unit)}</strong></div>${hb ? `<div style="margin-bottom:10px"><span style="font-size:11.5px;font-weight:800;color:#2E9E55;background:#EAF9EF;padding:4px 8px;border-radius:6px">Offer: ${p.bulkQty}+ @ Rs. ${p.bulkPrice}/pc</span></div>` : ""}<div style="display:flex;align-items:center;justify-content:space-between;padding-top:10px;border-top:1px solid #E2E8F0"><strong style="font-size:19px">Rs. ${Number(p.price || 0)}</strong><div id="modalQtySlot">${this.qtyBtn(p.id)}</div></div></div>`;
    document.getElementById("prodOvl").classList.add("open");
  },

  closeProd() {
    this.activeModalId = null;
    document.getElementById("prodOvl").classList.remove("open");
  }
};

try { const s = JSON.parse(localStorage.getItem("bhm_stores") || "[]"); if (Array.isArray(s)) BHM.stores = s; } catch (e) {}
try { const c = JSON.parse(localStorage.getItem("bhm_cart") || "{}"); if (c && typeof c === "object" && !Array.isArray(c)) BHM.cart = c; } catch (e) {}
try { const o = JSON.parse(localStorage.getItem("bhm_orders") || "[]"); if (Array.isArray(o)) BHM.orders = o; } catch (e) {}
try { BHM.user = JSON.parse(localStorage.getItem("bhm_user") || "null"); } catch (e) {}
try { BHM.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("bhm_settings") || "{}") }; } catch (e) {}

window.BHM = BHM;
document.addEventListener("DOMContentLoaded", () => BHM.init());
