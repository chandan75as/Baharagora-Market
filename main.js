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

const FALLBACK_PROD_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#047857" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/></svg>';

const BHM = {
  stores: JSON.parse(localStorage.getItem("bhm_stores") || "[]"),
  cart: JSON.parse(localStorage.getItem("bhm_cart") || "{}"),
  orders: JSON.parse(localStorage.getItem("bhm_orders") || "[]"),
  user: JSON.parse(localStorage.getItem("bhm_logged_in_user") || "null"),
  cat: "All",
  q: "",
  slide: 0,

  init() {
    this.updateAuthHeader();
    this.updateCartBadge();
    this.watchFirebaseAuth();
    this.loadStoresFromFirestore();

    const page = document.body.dataset.page;
    if (page === "home") this.initHome();
    if (page === "stores") this.initStores();
    if (page === "store") this.initStoreDetail();
    if (page === "cart") this.renderCart();
    if (page === "orders") this.renderOrders();
    if (page === "profile") this.renderProfile();
    if (page === "login") this.initLogin();
  },

  // --- GOOGLE SIGN-IN ---
  watchFirebaseAuth() {
    auth.onAuthStateChanged(async (fbUser) => {
      if (fbUser) {
        let saved = this.user || {};
        try {
          const doc = await db.collection("users").doc(fbUser.uid).get();
          if (doc.exists) saved = doc.data();
        } catch (e) {}

        this.user = {
          uid: fbUser.uid,
          name: saved.name || fbUser.displayName || "Baharagora Customer",
          email: fbUser.email || "",
          photo: fbUser.photoURL || "",
          phone: saved.phone || "",
          address: saved.address || "Baharagora"
        };
        localStorage.setItem("bhm_logged_in_user", JSON.stringify(this.user));
        this.updateAuthHeader();
        await this.syncOrdersFromFirestore();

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
      const res = await auth.signInWithPopup(provider);
      const u = res.user;
      if (u) {
        await db.collection("users").doc(u.uid).set({
          uid: u.uid,
          name: u.displayName || "Customer",
          email: u.email || "",
          photo: u.photoURL || "",
          lastLogin: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }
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

  // --- FIRESTORE STORES SYNC (WITH 5-MIN CACHE TO SAVE READS) ---
  async loadStoresFromFirestore(force = false) {
    const lastSync = Number(localStorage.getItem("bhm_stores_ts") || 0);
    const isFresh = (Date.now() - lastSync) < 300000; // 5 minutes cache
    if (!force && isFresh && this.stores.length > 0) return;

    try {
      const snap = await db.collection("stores").get();
      this.stores = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(s => s.name);

      localStorage.setItem("bhm_stores", JSON.stringify(this.stores));
      localStorage.setItem("bhm_stores_ts", String(Date.now()));

      const page = document.body.dataset.page;
      if (page === "home") this.renderHome();
      if (page === "stores") this.renderStores("");
      if (page === "store") this.initStoreDetail();
      if (page === "cart") this.renderCart();
    } catch (err) {
      console.error("Firestore stores error:", err);
    }
  },

  async syncOrdersFromFirestore() {
    if (!this.user || !this.user.uid) return;
    try {
      const snap = await db.collection("orders")
        .where("uid", "==", this.user.uid)
        .get();
      const list = snap.docs.map(d => d.data());
      list.sort((a, b) => {
        const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : 0;
        const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : 0;
        return tb - ta;
      });
      this.orders = list;
      localStorage.setItem("bhm_orders", JSON.stringify(this.orders));
    } catch (e) {}
  },

  // --- PRICING HELPER (SUPPORTS BULK QTY OFFER) ---
  getUnitPrice(product, qty) {
    const bQty = Number(product.bulkQty || 0);
    const bPrice = Number(product.bulkPrice || 0);
    if (bQty >= 2 && bPrice > 0 && qty >= bQty) {
      return bPrice;
    }
    return Number(product.price || 0);
  },

  // --- TOAST & CART ---
  toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("s");
    setTimeout(() => t.classList.remove("s"), 2100);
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
  },

  productCardHTML(p, showStoreName = false) {
    const hasBulk = Number(p.bulkQty || 0) >= 2 && Number(p.bulkPrice || 0) > 0;
    return `
      <div class="pcard">
        <div>
          ${p.image ? `<div style="width:100%;height:110px;border-radius:10px;overflow:hidden;margin-bottom:8px;background:#F1F5F9"><img src="${p.image}" alt="${p.name}" style="width:100%;height:100%;object-fit:cover;display:block" onerror="this.parentElement.style.display='none'"/></div>` : ""}
          ${showStoreName ? `<div class="pstag">${p.sn}</div>` : ""}
          <div class="pnm">${p.name}</div>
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

  // --- HOME PAGE ---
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
      pGrid.innerHTML = m.map(p => `<a href="store.html?id=${p.sid}" style="display:block">${this.productCardHTML(p, true)}</a>`).join("");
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

  // --- STORES DIRECTORY ---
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

  // --- SINGLE STORE CATALOG ---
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
        <p style="font-size:12.5px;color:rgba(255,255,255,.85)">${store.time || "25 mins"}${minOrd > 0 ? ` • Min Order: Rs. ${minOrd}` : ""}</p>
      </div>
      <div class="bart" style="background:${store.bg}">${store.svg || ""}</div>
    </div>`;

    const prods = store.products || [];
    if (iCnt) iCnt.textContent = prods.length + " items";
    pWrap.innerHTML = prods.length
      ? `<div class="pgrid">${prods.map(p => this.productCardHTML(p, false)).join("")}</div>`
      : '<div class="emp">No products listed yet</div>';
  },

  // --- CART & CHECKOUT (WITH BULK PRICE + MIN ORDER VALIDATION) ---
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
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--em)">${p.storeName}</div>
            <div style="font-size:13.5px;font-weight:700">${p.name}</div>
            <div style="font-size:11.5px;color:var(--mut)">${p.unit} • Rs. ${unitRate} each ${isBulkApplied ? '<span style="color:#047857;font-weight:800">(Bulk Offer Applied)</span>' : ""}</div>
          </div>
          <div style="text-align:right">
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
                  <div class="fg"><label class="fl">Full Name</label><input id="cNm" class="finp" value="${this.user.name}" required/></div>
                  <div class="fg"><label class="fl">Mobile Number (10 Digits)</label><input id="cPh" type="tel" pattern="[0-9]{10}" maxlength="10" class="finp" value="${this.user.phone || ""}" placeholder="Enter 10 digit mobile" required/></div>
                  <div class="fg"><label class="fl">Baharagora Delivery Address</label><input id="cAd" class="finp" value="${this.user.address || ""}" placeholder="House / Landmark / Area" required/></div>
                  <button type="submit" class="pbtn">Place Order • Rs. ${tot}</button>
                </form>`)
        }
      </div>
    </div>`;
  },

  async placeOrder(e, tot) {
    e.preventDefault();
    if (!this.user || !this.user.uid) {
      location.href = "login.html?next=cart.html";
      return;
    }
    const name = document.getElementById("cNm").value.trim();
    const phone = document.getElementById("cPh").value.trim();
    const address = document.getElementById("cAd").value.trim();

    let primaryStoreId = "";
    const items = Object.entries(this.cart).map(([id, q]) => {
      const p = this.findProduct(id);
      if (p) {
        if (!primaryStoreId) primaryStoreId = p.storeId;
        return `${p.name} (${p.storeName}) x${q}`;
      }
      return "";
    }).filter(Boolean);

    const orderObj = {
      id: "BHM-" + Math.floor(100000 + Math.random() * 900000),
      uid: this.user.uid,
      storeId: primaryStoreId,
      email: this.user.email,
      date: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }),
      customer: name,
      phone,
      address,
      items,
      total: tot,
      status: "Confirmed • Out in 25 mins"
    };

    this.user.name = name;
    this.user.phone = phone;
    this.user.address = address;
    localStorage.setItem("bhm_logged_in_user", JSON.stringify(this.user));

    try {
      await db.collection("users").doc(this.user.uid).set(this.user, { merge: true });
      await db.collection("orders").doc(orderObj.id).set({
        ...orderObj,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    } catch (err) {
      this.toast("Order Save Error: " + err.code);
      return;
    }

    this.orders.unshift(orderObj);
    localStorage.setItem("bhm_orders", JSON.stringify(this.orders));
    this.cart = {};
    this.saveCart();
    location.href = "orders.html";
  },

  // --- ORDERS PAGE ---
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

  // --- PROFILE PAGE ---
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
    if (!this.user) return;
    this.user.name = document.getElementById("pNm").value.trim();
    this.user.phone = document.getElementById("pPh").value.trim();
    this.user.address = document.getElementById("pAd").value.trim();
    localStorage.setItem("bhm_logged_in_user", JSON.stringify(this.user));

    try {
      await db.collection("users").doc(this.user.uid).set(this.user, { merge: true });
    } catch (err) {}
    this.updateAuthHeader();
    this.renderProfile();
    this.toast("Profile saved");
  },

  initLogin() {
    const btn = document.getElementById("googleLoginBtn");
    if (btn) btn.onclick = () => this.signInWithGoogle();
  }
};

window.BHM = BHM;
document.addEventListener("DOMContentLoaded", () => BHM.init());
