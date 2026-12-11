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
const FALLBACK_PROD_SVG = '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#047857" stroke-width="1.9"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>';

const BHM = {
  stores: JSON.parse(localStorage.getItem("bhm_stores") || "[]"),
  cart: JSON.parse(localStorage.getItem("bhm_cart") || "{}"),
  orders: JSON.parse(localStorage.getItem("bhm_orders") || "[]"),
  user: JSON.parse(localStorage.getItem("bhm_logged_in_user") || "null"),
  cat: "All",
  q: "",
  slide: 0,
  activeModalProdId: null,

  init() {
    this.injectGlobalModals();
    this.updateAuthHeader();
    this.updateCartBadge();
    this.watchFirebaseAuth();
    this.listenStoresLive();

    const page = document.body.dataset.page;
    if (page === "home") this.initHome();
    if (page === "stores") this.initStores();
    if (page === "store") this.initStoreDetail();
    if (page === "cart") this.renderCart();
    if (page === "orders") this.renderOrders();
    if (page === "profile") this.renderProfile();
    if (page === "login") this.initLogin();
  },

  // --- GLOBAL MODALS (LOGO FULLSCREEN + PRODUCT DETAILS POPUP) ---
  injectGlobalModals() {
    if (document.getElementById("bhmGlobalModals")) return;
    const style = document.createElement("style");
    style.textContent = `
      .bhm-ovl{position:fixed;inset:0;z-index:999;background:rgba(11,17,30,.82);backdrop-filter:blur(5px);display:none;align-items:center;justify-content:center;padding:16px}
      .bhm-ovl.open{display:flex}
      .bhm-xbtn{position:absolute;top:14px;right:14px;width:38px;height:38px;border-radius:50%;background:rgba(15,23,42,.85);color:#FFF;border:1.5px solid rgba(255,255,255,.25);display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:10}
      .bhm-xbtn:active{transform:scale(.94)}
      .bhm-logo-box{position:relative;background:#131C2E;border:2px solid rgba(16,185,129,.45);border-radius:26px;padding:24px;max-width:360px;width:100%;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.5)}
      .bhm-logo-box img{width:100%;max-height:290px;object-fit:contain;border-radius:16px;display:block;margin:0 auto}
      .bhm-pmodal{position:relative;background:#FFF;border-radius:24px;max-width:410px;width:100%;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.4);animation:bhmPop .18s ease-out}
      @keyframes bhmPop{from{opacity:0;transform:scale(.95)}to{opacity:1;transform:scale(1)}}
      .bhm-pm-img{width:100%;aspect-ratio:1/1;background:#F1F5F9;display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative}
      .bhm-pm-img img{width:100%;height:100%;object-fit:cover;display:block}
      .bhm-pm-body{padding:18px}
      .bhm-pm-store{display:inline-block;font-size:11px;font-weight:800;color:#047857;background:#ECFDF5;padding:3px 9px;border-radius:6px;margin-bottom:6px}
      .bhm-pm-title{font-size:18px;font-weight:800;color:#0F172A;line-height:1.3;margin-bottom:4px}
      .bhm-pm-unit{font-size:13px;color:#64748B;margin-bottom:12px}
      .bhm-pm-badges{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
      .bhm-pm-bulk{font-size:11.5px;font-weight:800;color:#064E3B;background:#ECFDF5;border:1px solid rgba(4,120,87,.25);padding:4px 9px;border-radius:7px}
      .bhm-pm-baz{font-size:11.5px;font-weight:800;color:#B45309;background:#FEF3C7;padding:4px 9px;border-radius:7px}
      .bhm-pm-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:12px;border-top:1px solid #E2E8F0}
      .bhm-pm-price{font-size:20px;font-weight:800;color:#0F172A}
      .pimg-sq{width:100%;aspect-ratio:1/1;border-radius:12px;overflow:hidden;margin-bottom:9px;background:#F1F5F9;display:flex;align-items:center;justify-content:center;cursor:pointer;position:relative}
      .pimg-sq img{width:100%;height:100%;object-fit:cover;display:block}
    `;
    document.head.appendChild(style);

    const wrap = document.createElement("div");
    wrap.id = "bhmGlobalModals";
    wrap.innerHTML = `
      <div class="bhm-ovl" id="logoLightbox" onclick="if(event.target===this)BHM.closeLogoModal()">
        <div class="bhm-logo-box">
          <button type="button" class="bhm-xbtn" onclick="BHM.closeLogoModal()" aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
          <img src="${LOGO_URL}" alt="Baharagora Market"/>
          <div style="color:#FFF;font-size:17px;font-weight:800;margin-top:12px">Baharagora Market</div>
          <div style="color:#6EE7B7;font-size:12px;margin-top:3px">Baharagora's Own Hyperlocal Marketplace</div>
        </div>
      </div>

      <div class="bhm-ovl" id="prodDetailModal" onclick="if(event.target===this)BHM.closeProductModal()">
        <div class="bhm-pmodal" id="prodModalContent"></div>
      </div>
    `;
    document.body.appendChild(wrap);
  },

  openLogoModal(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const m = document.getElementById("logoLightbox");
    if (m) m.classList.add("open");
  },

  closeLogoModal() {
    const m = document.getElementById("logoLightbox");
    if (m) m.classList.remove("open");
  },

  openProductModal(prodId, e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const p = this.findProduct(prodId);
    if (!p) return;
    this.activeModalProdId = prodId;

    const modal = document.getElementById("prodDetailModal");
    const box = document.getElementById("prodModalContent");
    if (!modal || !box) return;

    const hasBulk = Number(p.bulkQty || 0) >= 2 && Number(p.bulkPrice || 0) > 0;

    box.innerHTML = `
      <button type="button" class="bhm-xbtn" onclick="BHM.closeProductModal()" aria-label="Close">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      <div class="bhm-pm-img">
        ${p.image
          ? `<img src="${p.image}" alt="${p.name}" onerror="this.outerHTML='${FALLBACK_PROD_SVG.replace(/'/g, "\\'")}'"/>`
          : FALLBACK_PROD_SVG}
      </div>
      <div class="bhm-pm-body">
        <a href="store.html?id=${p.storeId}" class="bhm-pm-store">${p.storeName} • ${p.storeTime || "25 mins"}</a>
        <h3 class="bhm-pm-title">${p.name}</h3>
        <div class="bhm-pm-unit">Pack Size / Unit: <strong>${p.unit}</strong></div>
        <div class="bhm-pm-badges">
          ${hasBulk ? `<span class="bhm-pm-bulk">Offer: Buy ${p.bulkQty}+ pcs @ Rs. ${p.bulkPrice}/pc</span>` : ""}
          ${p.bazaar ? `<span class="bhm-pm-baz">Bazaar Rate</span>` : ""}
          ${p.storeMinOrder > 0 ? `<span class="bhm-pm-baz">Store Min Order: Rs. ${p.storeMinOrder}</span>` : ""}
        </div>
        <div class="bhm-pm-foot">
          <div>
            <div style="font-size:11px;color:#64748B;font-weight:700">Price</div>
            <div class="bhm-pm-price">Rs. ${p.price}</div>
          </div>
          <div id="modalQtySlot">${this.qtyButtonHTML(p.id)}</div>
        </div>
      </div>
    `;
    modal.classList.add("open");
  },

  closeProductModal() {
    this.activeModalProdId = null;
    const modal = document.getElementById("prodDetailModal");
    if (modal) modal.classList.remove("open");
  },

  // --- GOOGLE LOGIN + AUTO SAVE CUSTOMER DATA TO FIRESTORE ---
  watchFirebaseAuth() {
    auth.onAuthStateChanged(async (fbUser) => {
      if (fbUser) {
        let saved = this.user || {};
        try {
          const doc = await db.collection("users").doc(fbUser.uid).get();
          if (doc.exists) saved = doc.data() || {};
        } catch (e) {}

        this.user = {
          uid: fbUser.uid,
          name: String(saved.name || fbUser.displayName || "Baharagora Customer"),
          email: String(fbUser.email || saved.email || ""),
          photo: String(fbUser.photoURL || saved.photo || ""),
          phone: String(saved.phone || ""),
          address: String(saved.address || "Baharagora")
        };

        localStorage.setItem("bhm_logged_in_user", JSON.stringify(this.user));
        this.updateAuthHeader();

        try {
          await db.collection("users").doc(fbUser.uid).set({
            uid: this.user.uid,
            name: this.user.name,
            email: this.user.email,
            photo: this.user.photo,
            phone: this.user.phone,
            address: this.user.address,
            lastLogin: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
        } catch (err) {
          this.toast("User Sync Error: " + (err.code || err.message));
        }

        this.listenMyOrdersLive();

        const page = document.body.dataset.page;
        if (page === "login") {
          const next = new URLSearchParams(location.search).get("next");
          location.href = next || "index.html";
        }
        if (page === "cart") this.renderCart();
        if (page === "profile") this.renderProfile();
        if (page === "orders") this.renderOrders();
      } else {
        this.user = null;
        localStorage.removeItem("bhm_logged_in_user");
        this.updateAuthHeader();
      }
    });
  },

  async signInWithGoogle() {
    const statusEl = document.getElementById("loginStatus");
    if (statusEl) statusEl.textContent = "Connecting to Google...";
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      await auth.signInWithPopup(provider);
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message || "Google Sign-In failed";
      this.toast("Login failed");
    }
  },

  async logout() {
    try { await auth.signOut(); } catch (e) {}
    this.user = null;
    localStorage.removeItem("bhm_logged_in_user");
    this.updateAuthHeader();
    this.toast("Logged out");
    if (document.body.dataset.page === "profile") this.renderProfile();
  },

  updateAuthHeader() {
    const ok = Boolean(this.user && this.user.uid);
    const mBtn = document.getElementById("mAuth");
    const mTxt = document.getElementById("mAuthTxt");
    const dBtn = document.getElementById("dAuth");
    const dTxt = document.getElementById("dAuthTxt");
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

  // --- LIVE STORES & PRODUCTS ---
  listenStoresLive() {
    db.collection("stores").onSnapshot((snap) => {
      this.stores = snap.docs
        .map(d => ({
          id: d.id,
          ...d.data(),
          products: Array.isArray(d.data().products) ? d.data().products : []
        }))
        .filter(s => s.name);

      localStorage.setItem("bhm_stores", JSON.stringify(this.stores));

      const page = document.body.dataset.page;
      if (page === "home") this.renderHome();
      if (page === "stores") this.renderStores("");
      if (page === "store") this.initStoreDetail();
      if (page === "cart") this.renderCart();
    }, (err) => {
      this.toast("Stores load error: " + err.code);
    });
  },

  listenMyOrdersLive() {
    if (!this.user || !this.user.uid) return;
    db.collection("orders")
      .where("uid", "==", this.user.uid)
      .onSnapshot((snap) => {
        const remoteList = snap.docs.map(d => d.data());
        if (remoteList.length > 0) {
          remoteList.sort((a, b) => {
            const ta = a.ts || (a.createdAt && a.createdAt.seconds ? a.createdAt.seconds * 1000 : 0);
            const tb = b.ts || (b.createdAt && b.createdAt.seconds ? b.createdAt.seconds * 1000 : 0);
            return tb - ta;
          });
          this.orders = remoteList;
          localStorage.setItem("bhm_orders", JSON.stringify(this.orders));
        }
        if (document.body.dataset.page === "orders") this.renderOrders();
      }, () => {});
  },

  getUnitPrice(product, qty) {
    const bQty = Number(product.bulkQty || 0);
    const bPrice = Number(product.bulkPrice || 0);
    if (bQty >= 2 && bPrice > 0 && qty >= bQty) {
      return bPrice;
    }
    return Number(product.price || 0);
  },

  toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("s");
    setTimeout(() => t.classList.remove("s"), 2300);
  },

  saveCart() {
    localStorage.setItem("bhm_cart", JSON.stringify(this.cart));
    this.updateCartBadge();
  },

  updateCartBadge() {
    const n = Object.values(this.cart).reduce((a, b) => a + b, 0);
    const bdg = document.getElementById("cBdg");
    if (bdg) {
      bdg.textContent = n;
      bdg.classList.toggle("h", n === 0);
    }
  },

  addItem(id) {
    this.cart[id] = (this.cart[id] || 0) + 1;
    this.saveCart();
    this.refreshView();
    this.toast(this.user ? "Added to cart" : "Added • Login with Google to buy");
  },

  changeQty(id, delta) {
    if (!this.cart[id]) return;
    this.cart[id] += delta;
    if (this.cart[id] <= 0) delete this.cart[id];
    this.saveCart();
    this.refreshView();
  },

  findProduct(id) {
    for (const s of this.stores) {
      const p = (s.products || []).find(x => x.id === id);
      if (p) {
        return {
          ...p,
          storeName: s.name,
          storeId: s.id,
          storeTime: s.time || "25 mins",
          storeMinOrder: Number(s.minOrder || 0)
        };
      }
    }
    return null;
  },

  qtyButtonHTML(id) {
    const n = this.cart[id] || 0;
    if (!n) {
      return `<button class="addb" onclick="event.preventDefault();event.stopPropagation();BHM.addItem('${id}')">+ Add</button>`;
    }
    return `<div class="qtyc" onclick="event.preventDefault();event.stopPropagation()">
      <button class="qtyb" onclick="BHM.changeQty('${id}',-1)">-</button>
      <span class="qtyv">${n}</span>
      <button class="qtyb" onclick="BHM.changeQty('${id}',1)">+</button>
    </div>`;
  },

  refreshView() {
    const page = document.body.dataset.page;
    if (page === "home") this.renderHome();
    if (page === "store") this.initStoreDetail();
    if (page === "cart") this.renderCart();
    if (this.activeModalProdId) {
      const slot = document.getElementById("modalQtySlot");
      if (slot) slot.innerHTML = this.qtyButtonHTML(this.activeModalProdId);
    }
  },

  // --- 4x4 SQUARE PRODUCT CARD WITH CLICK-TO-OPEN DETAIL POPUP ---
  productCardHTML(p, showStoreName = false) {
    const hasBulk = Number(p.bulkQty || 0) >= 2 && Number(p.bulkPrice || 0) > 0;
    return `
      <div class="pcard">
        <div>
          <div class="pimg-sq" onclick="BHM.openProductModal('${p.id}', event)">
            ${p.image
              ? `<img src="${p.image}" alt="${p.name}" onerror="this.outerHTML='${FALLBACK_PROD_SVG.replace(/'/g, "\\'")}'"/>`
              : FALLBACK_PROD_SVG}
          </div>
          ${showStoreName ? `<a href="store.html?id=${p.sid}" class="pstag" style="display:block">${p.sn}</a>` : ""}
          <div class="pnm" onclick="BHM.openProductModal('${p.id}', event)" style="cursor:pointer">${p.name}</div>
          <div class="pun">${p.unit}</div>
        </div>
        <div class="pbot">
          <div>
            <span class="ppr">Rs. ${p.price}</span>
            ${hasBulk ? `<div><span class="bbdg" style="background:#ECFDF5;color:#064E3B">${p.bulkQty}+ pcs @ Rs. ${p.bulkPrice}</span></div>` : ""}
            ${p.bazaar ? '<div><span class="bbdg">Bazaar Rate</span></div>' : ""}
          </div>
          ${this.qtyButtonHTML(p.id)}
        </div>
      </div>`;
  },

  initHome() {
    setInterval(() => this.goSlide(this.slide + 1), 3000);
    const qInp = document.getElementById("qInp");
    const clrBtn = document.getElementById("clrBtn");
    const catBar = document.getElementById("catBar");

    if (qInp) {
      qInp.oninput = (e) => {
        this.q = e.target.value;
        if (clrBtn) clrBtn.classList.toggle("v", this.q.length > 0);
        this.renderHome();
      };
    }
    if (clrBtn) {
      clrBtn.onclick = () => {
        this.q = "";
        if (qInp) qInp.value = "";
        clrBtn.classList.remove("v");
        this.renderHome();
      };
    }
    if (catBar) {
      catBar.onclick = (e) => {
        const b = e.target.closest(".pill");
        if (!b) return;
        document.querySelectorAll(".pill").forEach(x => x.classList.remove("a"));
        b.classList.add("a");
        this.cat = b.dataset.c;
        this.renderHome();
      };
    }
    this.renderHome();
  },

  goSlide(i) {
    const trk = document.getElementById("bTrk");
    if (!trk) return;
    this.slide = (i + 2) % 2;
    trk.style.transform = `translateX(-${this.slide * 100}%)`;
    document.querySelectorAll(".dot").forEach((d, idx) => d.classList.toggle("a", idx === this.slide));
  },

  renderHome() {
    const ql = this.q.trim().toLowerCase();
    const pSec = document.getElementById("pSec");
    const pCnt = document.getElementById("pCnt");
    const pGrid = document.getElementById("pGrid");

    if (ql && pSec && pGrid) {
      const m = [];
      this.stores.forEach(s => (s.products || []).forEach(p => {
        if (p.name.toLowerCase().includes(ql) || s.name.toLowerCase().includes(ql)) {
          m.push({ ...p, sn: s.name, sid: s.id });
        }
      }));
      pSec.classList.toggle("v", m.length > 0);
      if (pCnt) pCnt.textContent = m.length + " items";
      pGrid.innerHTML = m.map(p => this.productCardHTML(p, true)).join("");
    } else if (pSec) {
      pSec.classList.remove("v");
    }

    const fl = this.stores.filter(s =>
      (this.cat === "All" || s.category === this.cat) &&
      (!ql || s.name.toLowerCase().includes(ql) || (s.products || []).some(p => p.name.toLowerCase().includes(ql)))
    );
    const sCnt = document.getElementById("sCnt");
    const sGrid = document.getElementById("sGrid");
    const emp = document.getElementById("empBox");
    if (sCnt) sCnt.textContent = fl.length + " Stores";
    if (emp) emp.classList.toggle("v", fl.length === 0);
    if (sGrid) {
      sGrid.innerHTML = fl.map(s => `
        <a class="stile" href="store.html?id=${s.id}">
          <div class="spic" style="background:${s.bg}">${s.svg || ""}<span class="srat">${s.rating || "4.8"}</span></div>
          <div class="sbod"><h3 class="snm">${s.name}</h3><span class="stm">${s.time || "25 mins"}</span></div>
        </a>`).join("");
    }
  },

  initStores() {
    const qInp = document.getElementById("qInp");
    if (qInp) qInp.oninput = (e) => this.renderStores(e.target.value);
    this.renderStores("");
  },

  renderStores(q) {
    const ql = q.trim().toLowerCase();
    const fl = this.stores.filter(s => !ql || s.name.toLowerCase().includes(ql));
    const sCnt = document.getElementById("sCnt");
    const sGrid = document.getElementById("sGrid");
    const emp = document.getElementById("empBox");
    if (sCnt) sCnt.textContent = fl.length + " Stores";
    if (emp) emp.classList.toggle("v", fl.length === 0);
    if (sGrid) {
      sGrid.innerHTML = fl.map(s => `
        <a class="stile" href="store.html?id=${s.id}">
          <div class="spic" style="background:${s.bg}">${s.svg || ""}</div>
          <div class="sbod"><h3 class="snm">${s.name}</h3><span class="stm">${s.time || "25 mins"}</span></div>
        </a>`).join("");
    }
  },

  initStoreDetail() {
    const sid = new URLSearchParams(location.search).get("id");
    const store = this.stores.find(s => s.id === sid) || this.stores[0];
    const hero = document.getElementById("heroBox");
    const iCnt = document.getElementById("iCnt");
    const pWrap = document.getElementById("pWrap");
    if (!store || !hero || !pWrap) return;

    const minOrd = Number(store.minOrder || 0);
    hero.innerHTML = `<div class="hero">
      <div>
        <h2 style="font-size:20px;font-weight:800;margin-bottom:4px">${store.name}</h2>
        <p style="font-size:12.5px;color:rgba(255,255,255,.85)">${store.area || "Baharagora"} • ${store.time || "25 mins"}${minOrd > 0 ? ` • Min Order: Rs. ${minOrd}` : ""}</p>
      </div>
      <div class="bart" style="background:${store.bg}">${store.svg || ""}</div>
    </div>`;

    const prods = Array.isArray(store.products) ? store.products : [];
    if (iCnt) iCnt.textContent = prods.length + " items";
    pWrap.innerHTML = prods.length
      ? `<div class="pgrid">${prods.map(p => this.productCardHTML(p, false)).join("")}</div>`
      : '<div class="emp">No products listed yet</div>';
  },

  renderCart() {
    const cCnt = document.getElementById("cCnt");
    const cWrap = document.getElementById("cWrap");
    if (!cWrap) return;

    let cnt = 0, sub = 0, rows = "", requiredMinOrder = 0, minOrderStoreName = "";
    const storeSubtotals = {};

    for (const [id, q] of Object.entries(this.cart)) {
      const p = this.findProduct(id);
      if (p) {
        const unitRate = this.getUnitPrice(p, q);
        const lineTotal = unitRate * q;
        const isBulkApplied = unitRate < Number(p.price);
        cnt += q;
        sub += lineTotal;

        storeSubtotals[p.storeId] = (storeSubtotals[p.storeId] || 0) + lineTotal;
        if (p.storeMinOrder > 0 && storeSubtotals[p.storeId] < p.storeMinOrder) {
          requiredMinOrder = p.storeMinOrder;
          minOrderStoreName = p.storeName;
        }

        rows += `<div class="row">
          <div style="display:flex;align-items:center;gap:10px;min-width:0">
            <div onclick="BHM.openProductModal('${id}', event)" style="width:46px;height:46px;border-radius:10px;overflow:hidden;background:#F1F5F9;display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer">
              ${p.image ? `<img src="${p.image}" alt="${p.name}" style="width:100%;height:100%;object-fit:cover"/>` : FALLBACK_PROD_SVG}
            </div>
            <div>
              <div style="font-size:10.5px;font-weight:700;color:var(--em)">${p.storeName}</div>
              <div style="font-size:13.5px;font-weight:700">${p.name}</div>
              <div style="font-size:11.5px;color:var(--mut)">${p.unit} • Rs. ${unitRate} each ${isBulkApplied ? '<span style="color:#047857;font-weight:800">(Bulk Offer)</span>' : ""}</div>
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-size:14px;font-weight:800;margin-bottom:5px">Rs. ${lineTotal}</div>
            ${this.qtyButtonHTML(id)}
          </div>
        </div>`;
      }
    }

    this.updateCartBadge();
    if (cCnt) cCnt.textContent = cnt + " Items";

    if (!cnt) {
      cWrap.innerHTML = '<div class="emp"><div style="font-size:15px;font-weight:800">Cart is empty</div><a class="pbtn" style="max-width:200px;margin-top:14px" href="index.html">Browse Stores</a></div>';
      return;
    }

    const del = 20;
    const hr = new Date().getHours();
    const ln = (hr >= 22 || hr < 6) ? 15 : 0;
    const tot = sub + del + ln;
    const ok = Boolean(this.user && this.user.uid);

    cWrap.innerHTML = `<div class="grid2">
      <div class="box"><h3 style="font-size:15px;font-weight:800;margin-bottom:6px">Items</h3>${rows}</div>
      <div class="box">
        <h3 style="font-size:15px;font-weight:800;margin-bottom:12px">Bill Summary</h3>
        <div class="brow"><span>Subtotal</span><span>Rs. ${sub}</span></div>
        <div class="brow"><span>Delivery Fee</span><span>Rs. ${del}</span></div>
        ${ln ? `<div class="brow"><span>Late-Night Fee (10 PM - 6 AM)</span><span>Rs. ${ln}</span></div>` : ""}
        <div class="brow tot" style="margin-bottom:14px"><span>To Pay (COD / UPI)</span><span>Rs. ${tot}</span></div>
        ${requiredMinOrder > 0
          ? `<div class="lnot">${minOrderStoreName} requires a minimum order of Rs. ${requiredMinOrder}. Add more items from this store to checkout.</div>`
          : (!ok
              ? `<div class="lnot">Google Sign-In is required before placing your order.</div>
                 <a class="pbtn" href="login.html?next=cart.html">Login to Purchase • Rs. ${tot}</a>`
              : `<form onsubmit="BHM.placeOrder(event,${tot})">
                  <div class="fg"><label class="fl">Full Name</label><input id="cNm" class="finp" value="${this.user.name || ""}" required/></div>
                  <div class="fg"><label class="fl">Mobile Number (10 Digits)</label><input id="cPh" type="tel" pattern="[0-9]{10}" maxlength="10" class="finp" value="${this.user.phone || ""}" placeholder="Enter 10 digit mobile" required/></div>
                  <div class="fg"><label class="fl">Baharagora Delivery Address</label><input id="cAd" class="finp" value="${this.user.address || ""}" placeholder="House / Landmark / Area" required/></div>
                  <button type="submit" class="pbtn" id="placeOrdBtn">Place Order • Rs. ${tot}</button>
                </form>`)
        }
      </div>
    </div>`;
  },

  async placeOrder(e, tot) {
    e.preventDefault();
    const fbUser = auth.currentUser;
    if (!fbUser) {
      location.href = "login.html?next=cart.html";
      return;
    }

    const btn = document.getElementById("placeOrdBtn");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Saving Order...";
    }

    const name = document.getElementById("cNm").value.trim();
    const phone = document.getElementById("cPh").value.trim();
    const address = document.getElementById("cAd").value.trim();

    const storeIdSet = new Set();
    const itemsDetailed = [];
    const items = [];

    for (const [id, q] of Object.entries(this.cart)) {
      const p = this.findProduct(id);
      if (p) {
        const unitRate = this.getUnitPrice(p, q);
        if (p.storeId) storeIdSet.add(String(p.storeId));
        items.push(`${p.name} (${p.storeName}) x${q}`);
        itemsDetailed.push({
          productId: String(p.id),
          name: String(p.name),
          unit: String(p.unit || ""),
          storeId: String(p.storeId || ""),
          storeName: String(p.storeName || ""),
          qty: Number(q),
          unitPrice: Number(unitRate),
          lineTotal: Number(unitRate * q)
        });
      }
    }

    const storeIds = Array.from(storeIdSet);
    const orderId = "BHM-" + Math.floor(100000 + Math.random() * 900000);

    const customerProfile = {
      uid: fbUser.uid,
      name: String(name),
      email: String(fbUser.email || ""),
      photo: String(fbUser.photoURL || ""),
      phone: String(phone),
      address: String(address),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    const orderPayload = {
      id: orderId,
      uid: fbUser.uid,
      storeId: storeIds[0] || "",
      storeIds: storeIds,
      customer: String(name),
      email: String(fbUser.email || ""),
      phone: String(phone),
      address: String(address),
      items: items,
      itemsDetailed: itemsDetailed,
      total: Number(tot),
      status: "Confirmed • Out in 25 mins",
      ts: Date.now(),
      date: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    try {
      await db.collection("users").doc(fbUser.uid).set(customerProfile, { merge: true });
      await db.collection("orders").doc(orderId).set(orderPayload);
    } catch (err) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Place Order • Rs. " + tot;
      }
      alert("Firestore Error: " + (err.code || "") + " - " + (err.message || "Permission denied"));
      return;
    }

    this.user = {
      uid: fbUser.uid,
      name: String(name),
      email: String(fbUser.email || ""),
      photo: String(fbUser.photoURL || ""),
      phone: String(phone),
      address: String(address)
    };
    localStorage.setItem("bhm_logged_in_user", JSON.stringify(this.user));

    this.orders.unshift({ ...orderPayload, createdAt: null });
    localStorage.setItem("bhm_orders", JSON.stringify(this.orders));
    this.cart = {};
    this.saveCart();
    location.href = "orders.html";
  },

  renderOrders() {
    const oCnt = document.getElementById("oCnt");
    const oList = document.getElementById("oList");
    if (!oList) return;
    if (oCnt) oCnt.textContent = this.orders.length + " Orders";

    oList.innerHTML = this.orders.length
      ? this.orders.map(o => `
          <div class="ord-card">
            <div class="ord-top"><strong style="font-size:14px">Order #${o.id}</strong><span class="stbdg">${o.status}</span></div>
            <div style="font-size:12px;color:var(--mut);margin-bottom:6px">${o.date} • ${o.address}</div>
            <div style="font-size:13px;margin-bottom:8px">${(o.items || []).join(", ")}</div>
            <div style="font-size:14px;font-weight:800;color:var(--emd)">Total: Rs. ${o.total}</div>
          </div>`).join("")
      : '<div class="emp"><div style="font-size:15px;font-weight:800">No orders yet</div><div style="font-size:12.5px;color:var(--mut);margin-top:4px">Placed orders will appear here.</div><a class="pbtn" href="index.html">Browse Stores</a></div>';
  },

  renderProfile() {
    const pMain = document.getElementById("pMain");
    if (!pMain) return;

    if (!this.user || !this.user.uid) {
      pMain.innerHTML = `<div class="box" style="text-align:center;padding:28px 18px">
        <h2 style="font-size:18px;font-weight:800;margin-bottom:6px">Baharagora Market Account</h2>
        <p style="font-size:13px;color:var(--mut);margin-bottom:16px">Sign in with Google to manage your delivery address and view orders.</p>
        <a class="pbtn" href="login.html?next=profile.html">Login with Google</a>
      </div>`;
      return;
    }

    const ini = (this.user.name || "BM").split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
    pMain.innerHTML = `
      <div class="pban">
        <div class="avt">${this.user.photo ? `<img src="${this.user.photo}" style="width:100%;height:100%;object-fit:cover;border-radius:15px" alt=""/>` : ini}</div>
        <div>
          <h2 style="font-size:17px;font-weight:800">${this.user.name}</h2>
          <p style="font-size:12px;color:#A7F3D0">${this.user.email}</p>
          <p style="font-size:12px;color:#94A3B8">${this.user.phone ? "+91 " + this.user.phone : "Add mobile number below"}</p>
        </div>
      </div>
      <div class="qgrid">
        <a class="qcard" href="orders.html">My Orders (${this.orders.length})</a>
        <a class="qcard" href="cart.html">View Cart</a>
      </div>
      <div class="box">
        <form onsubmit="BHM.saveProfile(event)">
          <div class="fg"><label class="fl">Full Name</label><input id="pNm" class="finp" value="${this.user.name}" required/></div>
          <div class="fg"><label class="fl">Mobile Number (10 Digits)</label><input id="pPh" type="tel" pattern="[0-9]{10}" maxlength="10" class="finp" value="${this.user.phone || ""}" required/></div>
          <div class="fg"><label class="fl">Baharagora Delivery Address</label><input id="pAd" class="finp" value="${this.user.address || ""}" required/></div>
          <button type="submit" class="pbtn">Save Details</button>
        </form>
        <button type="button" class="dbtn" onclick="BHM.logout()">Sign Out</button>
      </div>`;
  },

  async saveProfile(e) {
    e.preventDefault();
    const fbUser = auth.currentUser;
    if (!fbUser) return;

    this.user = {
      uid: fbUser.uid,
      name: document.getElementById("pNm").value.trim(),
      email: String(fbUser.email || ""),
      photo: String(fbUser.photoURL || ""),
      phone: document.getElementById("pPh").value.trim(),
      address: document.getElementById("pAd").value.trim()
    };
    localStorage.setItem("bhm_logged_in_user", JSON.stringify(this.user));

    try {
      await db.collection("users").doc(fbUser.uid).set({
        ...this.user,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
      this.updateAuthHeader();
      this.renderProfile();
      this.toast("Profile saved to Firestore");
    } catch (err) {
      alert("Profile Save Error: " + (err.code || "") + " - " + (err.message || ""));
    }
  },

  initLogin() {
    const btn = document.getElementById("googleLoginBtn");
    if (btn) btn.onclick = () => this.signInWithGoogle();
  }
};

window.BHM = BHM;
document.addEventListener("DOMContentLoaded", () => BHM.init());
