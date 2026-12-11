const firebaseConfig = {
  apiKey: "AIzaSyDJpAJnpDwmgoTKFQfPcM-_viLC_2PsIBs",
  authDomain: "baharagora-market.firebaseapp.com",
  projectId: "baharagora-market",
  storageBucket: "baharagora-market.firebasestorage.app",
  messagingSenderId: "880763988361",
  appId: "1:880763988361:web:987f88ff6ee4acba955958",
  measurementId: "G-7J2D6YGGJY"
};

if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const LOGO_URL = "https://iili.io/oIW0Ilj.png";
const FALLBACK_SVG = '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#047857" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/></svg>';

const BHM = {
  // Instant Local Database (0ms load)
  stores: JSON.parse(localStorage.getItem("bhm_stores") || "[]"),
  cart: JSON.parse(localStorage.getItem("bhm_cart") || "{}"),
  orders: JSON.parse(localStorage.getItem("bhm_orders") || "[]"),
  user: JSON.parse(localStorage.getItem("bhm_user") || "null"),
  activeModalId: null,

  init() {
    this.setupPopups();
    this.updateHeader();
    this.updateBadge();
    if (window.onPageRender) window.onPageRender();

    // Background Live Sync from Firestore
    db.collection("stores").onSnapshot(snap => {
      this.stores = snap.docs
        .map(d => ({ id: d.id, ...d.data(), products: Array.isArray(d.data().products) ? d.data().products : [] }))
        .filter(s => s.name);
      localStorage.setItem("bhm_stores", JSON.stringify(this.stores));
      if (window.onPageRender) window.onPageRender();
    }, () => {});

    auth.onAuthStateChanged(async fbUser => {
      if (!fbUser) {
        this.user = null;
        localStorage.removeItem("bhm_user");
        this.updateHeader();
        if (window.onAuthReady) window.onAuthReady(null);
        if (window.onPageRender) window.onPageRender();
        return;
      }

      let data = (this.user && this.user.uid === fbUser.uid) ? this.user : {};
      try {
        const doc = await db.collection("users").doc(fbUser.uid).get();
        if (doc.exists) data = { ...data, ...doc.data() };
      } catch (e) {}

      const kycDone = Boolean(data.phone && data.address && data.address !== "Baharagora");
      this.user = {
        uid: fbUser.uid,
        name: String(data.name || fbUser.displayName || ""),
        email: String(fbUser.email || data.email || ""),
        photo: String(fbUser.photoURL || data.photo || ""),
        phone: String(data.phone || ""),
        address: String(data.address || ""),
        kycDone
      };
      localStorage.setItem("bhm_user", JSON.stringify(this.user));
      this.updateHeader();

      // Force new user to complete KYC details before browsing/ordering
      const page = document.body.dataset.page;
      if (!kycDone && page !== "login") {
        location.href = "login.html?next=" + encodeURIComponent(location.pathname.split("/").pop() || "index.html");
        return;
      }

      db.collection("orders").where("uid", "==", fbUser.uid).onSnapshot(snap => {
        if (!snap.empty) {
          const list = snap.docs.map(d => d.data());
          list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
          this.orders = list;
          localStorage.setItem("bhm_orders", JSON.stringify(this.orders));
          if (window.onPageRender) window.onPageRender();
        }
      }, () => {});

      if (window.onAuthReady) window.onAuthReady(this.user);
      if (window.onPageRender) window.onPageRender();
    });
  },

  updateHeader() {
    const ok = Boolean(this.user && this.user.uid);
    const mBtn = document.getElementById("mAuth"), mTxt = document.getElementById("mAuthTxt");
    const dBtn = document.getElementById("dAuth"), dTxt = document.getElementById("dAuthTxt");
    if (mBtn && mTxt) {
      mBtn.classList.toggle("in", ok);
      mBtn.href = ok ? "profile.html" : "login.html";
      mTxt.textContent = ok ? this.user.name.split(" ")[0] : "Login";
    }
    if (dBtn && dTxt) {
      dBtn.classList.toggle("in", ok);
      dBtn.href = ok ? "profile.html" : "login.html";
      dTxt.textContent = ok ? this.user.name.split(" ")[0] + " • Account" : "Login to Purchase";
    }
  },

  toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("s");
    setTimeout(() => t.classList.remove("s"), 2200);
  },

  // Cart & Bulk Price Helpers
  getUnitPrice(p, qty) {
    const bq = Number(p.bulkQty || 0), bp = Number(p.bulkPrice || 0);
    return (bq >= 2 && bp > 0 && qty >= bq) ? bp : Number(p.price || 0);
  },

  findProduct(id) {
    for (const s of this.stores) {
      const p = (s.products || []).find(x => x.id === id);
      if (p) return { ...p, storeName: s.name, storeId: s.id, storeTime: s.time || "25 mins", storeMinOrder: Number(s.minOrder || 0) };
    }
    return null;
  },

  saveCart() {
    localStorage.setItem("bhm_cart", JSON.stringify(this.cart));
    this.updateBadge();
    if (window.onPageRender) window.onPageRender();
    if (this.activeModalId) {
      const slot = document.getElementById("modalQtySlot");
      if (slot) slot.innerHTML = this.qtyBtn(this.activeModalId);
    }
  },

  updateBadge() {
    const n = Object.values(this.cart).reduce((a, b) => a + b, 0);
    const b = document.getElementById("cBdg");
    if (b) { b.textContent = n; b.classList.toggle("h", n === 0); }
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
      ? `<div class="qtyc" onclick="event.preventDefault();event.stopPropagation()"><button class="qtyb" onclick="BHM.qty('${id}',-1)">-</button><span class="qtyv">${n}</span><button class="qtyb" onclick="BHM.qty('${id}',1)">+</button></div>`
      : `<button class="addb" onclick="event.preventDefault();event.stopPropagation();BHM.add('${id}')">+ Add</button>`;
  },

  cardHTML(p, showStore = false) {
    const hb = Number(p.bulkQty || 0) >= 2 && Number(p.bulkPrice || 0) > 0;
    return `<div class="pcard"><div>
      <div class="pimg-sq" onclick="BHM.openProd('${p.id}',event)">${p.image ? `<img src="${p.image}" alt="${p.name}" onerror="this.outerHTML='${FALLBACK_SVG.replace(/'/g, "\\'")}'"/>` : FALLBACK_SVG}</div>
      ${showStore ? `<a href="store.html?id=${p.sid}" class="pstag" style="display:block">${p.sn}</a>` : ""}
      <div class="pnm" onclick="BHM.openProd('${p.id}',event)" style="cursor:pointer">${p.name}</div>
      <div class="pun">${p.unit}</div>
    </div><div class="pbot"><div>
      <span class="ppr">Rs. ${p.price}</span>
      ${hb ? `<div><span class="bbdg" style="background:#ECFDF5;color:#064E3B">${p.bulkQty}+ pcs @ Rs. ${p.bulkPrice}</span></div>` : ""}
      ${p.bazaar ? '<div><span class="bbdg">Bazaar Rate</span></div>' : ""}
    </div>${this.qtyBtn(p.id)}</div></div>`;
  },

  // Lightbox & Product Detail Popups
  setupPopups() {
    if (document.getElementById("bhmPopups")) return;
    const st = document.createElement("style");
    st.textContent = `
      .bhm-ovl{position:fixed;inset:0;z-index:999;background:rgba(11,17,30,.82);backdrop-filter:blur(5px);display:none;align-items:center;justify-content:center;padding:16px}
      .bhm-ovl.open{display:flex}
      .bhm-x{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:50%;background:rgba(15,23,42,.88);color:#FFF;border:1.5px solid rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:10}
      .bhm-lbox{position:relative;background:#131C2E;border:2px solid rgba(16,185,129,.45);border-radius:24px;padding:22px;max-width:350px;width:100%;text-align:center}
      .bhm-lbox img{width:100%;max-height:280px;object-fit:contain;border-radius:14px}
      .bhm-pmod{position:relative;background:#FFF;border-radius:22px;max-width:400px;width:100%;overflow:hidden}
      .bhm-pmi{width:100%;aspect-ratio:1/1;background:#F1F5F9;display:flex;align-items:center;justify-content:center;overflow:hidden}
      .bhm-pmi img{width:100%;height:100%;object-fit:cover}
      .pimg-sq{width:100%;aspect-ratio:1/1;border-radius:12px;overflow:hidden;margin-bottom:8px;background:#F1F5F9;display:flex;align-items:center;justify-content:center;cursor:pointer}
      .pimg-sq img{width:100%;height:100%;object-fit:cover}
    `;
    document.head.appendChild(st);
    const d = document.createElement("div");
    d.id = "bhmPopups";
    d.innerHTML = `
      <div class="bhm-ovl" id="logoOvl" onclick="if(event.target===this)this.classList.remove('open')">
        <div class="bhm-lbox">
          <button type="button" class="bhm-x" onclick="logoOvl.classList.remove('open')">X</button>
          <img src="${LOGO_URL}" alt="Logo"/>
          <div style="color:#FFF;font-size:17px;font-weight:800;margin-top:10px">Baharagora Market</div>
          <div style="color:#6EE7B7;font-size:12px;margin-top:2px">BG Market is now online live</div>
        </div>
      </div>
      <div class="bhm-ovl" id="prodOvl" onclick="if(event.target===this)BHM.closeProd()">
        <div class="bhm-pmod" id="prodModBox"></div>
      </div>`;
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
    const hb = Number(p.bulkQty || 0) >= 2 && Number(p.bulkPrice || 0) > 0;
    document.getElementById("prodModBox").innerHTML = `
      <button type="button" class="bhm-x" onclick="BHM.closeProd()">X</button>
      <div class="bhm-pmi">${p.image ? `<img src="${p.image}" alt="${p.name}" onerror="this.outerHTML='${FALLBACK_SVG.replace(/'/g, "\\'")}'"/>` : FALLBACK_SVG}</div>
      <div style="padding:16px">
        <a href="store.html?id=${p.storeId}" style="display:inline-block;font-size:11px;font-weight:800;color:#047857;background:#ECFDF5;padding:3px 8px;border-radius:6px;margin-bottom:6px">${p.storeName} • ${p.storeTime}</a>
        <h3 style="font-size:18px;font-weight:800;margin-bottom:3px">${p.name}</h3>
        <div style="font-size:13px;color:#64748B;margin-bottom:10px">Unit: <strong>${p.unit}</strong></div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
          ${hb ? `<span style="font-size:11.5px;font-weight:800;color:#064E3B;background:#ECFDF5;padding:4px 8px;border-radius:6px">Offer: ${p.bulkQty}+ pcs @ Rs. ${p.bulkPrice}/pc</span>` : ""}
          ${p.bazaar ? `<span style="font-size:11.5px;font-weight:800;color:#B45309;background:#FEF3C7;padding:4px 8px;border-radius:6px">Bazaar Rate</span>` : ""}
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;padding-top:10px;border-top:1px solid #E2E8F0">
          <strong style="font-size:19px">Rs. ${p.price}</strong>
          <div id="modalQtySlot">${this.qtyBtn(p.id)}</div>
        </div>
      </div>`;
    document.getElementById("prodOvl").classList.add("open");
  },

  closeProd() {
    this.activeModalId = null;
    document.getElementById("prodOvl").classList.remove("open");
  }
};

window.BHM = BHM;
document.addEventListener("DOMContentLoaded", () => BHM.init());
