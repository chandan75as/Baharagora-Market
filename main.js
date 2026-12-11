// ==========================================
// BAHARAGORA MARKET - CENTRAL BRAIN (main.js)
// ==========================================

// 1. Firebase Config (Reads securely from Render env-config.js)
const firebaseConfig = {
  apiKey: "AIzaSyDJpAJnpDwmgoTKFQfPcM-_viLC_2PsIBs",
  authDomain: "baharagora-market.firebaseapp.com",
  projectId: "baharagora-market",
  storageBucket: "baharagora-market.firebasestorage.app",
  messagingSenderId: "880763988361",
  appId: "1:880763988361:web:987f88ff6ee4acba955958",
  measurementId: "G-7J2D6YGGJY"
};
let auth = null;
let db = null;

if (typeof firebase !== "undefined" && firebaseConfig.apiKey) {
  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
  auth = firebase.auth();
  db = firebase.firestore();
}

// 2. Default Stores Data (Auto-syncs with Firestore 'stores' collection if available)
const DEFAULT_STORES = [
  {
    id: "shaw-general",
    name: "Shaw General Store",
    bg: "linear-gradient(135deg,#064E3B,#10B981)",
    svg: '<svg viewBox="0 0 64 64" fill="none"><rect x="12" y="22" width="40" height="30" rx="5" fill="#FFF" fill-opacity=".16" stroke="#FFF" stroke-width="2.5"/><path d="M8 22L14 12H50L56 22H8Z" fill="#A7F3D0" stroke="#FFF" stroke-width="2.5"/><rect x="25" y="34" width="14" height="18" rx="2" fill="#FFF"/></svg>',
    category: "Grocery",
    area: "Baharagora",
    time: "20 mins",
    rating: "4.9",
    products: [
      { id: "sg-1", name: "Miniket Steam Rice", unit: "5 kg", price: 265, bazaar: true },
      { id: "sg-2", name: "Kachi Ghani Mustard Oil", unit: "1 L", price: 148, bazaar: true },
      { id: "sg-3", name: "Toor Arhar Dal", unit: "1 kg", price: 155, bazaar: true },
      { id: "sg-4", name: "Aashirvaad Atta", unit: "5 kg", price: 235, bazaar: false }
    ]
  }
];

const BHM = {
  stores: JSON.parse(localStorage.getItem("bhm_stores") || "null") || DEFAULT_STORES,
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

  // --- AUTHENTICATION (GOOGLE SIGN-IN ONLY) ---
  watchFirebaseAuth() {
    if (!auth) return;
    auth.onAuthStateChanged(async (fbUser) => {
      if (fbUser) {
        let savedProfile = this.user || {};
        if (db) {
          try {
            const doc = await db.collection("users").doc(fbUser.uid).get();
            if (doc.exists) savedProfile = doc.data();
          } catch (e) {}
        }
        this.user = {
          uid: fbUser.uid,
          name: savedProfile.name || fbUser.displayName || "Baharagora Customer",
          email: fbUser.email || "",
          photo: fbUser.photoURL || "",
          phone: savedProfile.phone || "",
          address: savedProfile.address || "Baharagora"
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
    if (!auth) {
      this.toast("Firebase config missing. Check Render env.");
      return;
    }
    const statusEl = document.getElementById("loginStatus");
    if (statusEl) statusEl.textContent = "Connecting to Google...";
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      const res = await auth.signInWithPopup(provider);
      const u = res.user;
      if (db && u) {
        const ref = db.collection("users").doc(u.uid);
        const snap = await ref.get();
        if (!snap.exists) {
          await ref.set({
            uid: u.uid,
            name: u.displayName || "Customer",
            email: u.email || "",
            photo: u.photoURL || "",
            phone: "",
            address: "Baharagora",
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
          });
        }
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message || "Google Sign-In cancelled";
      this.toast("Login failed");
    }
  },

  async logout() {
    if (auth) {
      try { await auth.signOut(); } catch (e) {}
    }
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

  // --- FIRESTORE SYNC ---
  async loadStoresFromFirestore() {
    if (!db) return;
    try {
      const snap = await db.collection("stores").get();
      if (!snap.empty) {
        this.stores = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        localStorage.setItem("bhm_stores", JSON.stringify(this.stores));
        const page = document.body.dataset.page;
        if (page === "home") this.renderHome();
        if (page === "stores") this.renderStores("");
        if (page === "store") this.initStoreDetail();
      }
    } catch (e) {}
  },

  async syncOrdersFromFirestore() {
    if (!db || !this.user || !this.user.uid) return;
    try {
      const snap = await db.collection("orders")
        .where("uid", "==", this.user.uid)
        .orderBy("createdAt", "desc")
        .get();
      if (!snap.empty) {
        this.orders = snap.docs.map(d => d.data());
        localStorage.setItem("bhm_orders", JSON.stringify(this.orders));
      }
    } catch (e) {}
  },

  // --- TOAST & CART ---
  toast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("s");
    setTimeout(() => t.classList.remove("s"), 2000);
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
      if (p) return { ...p, storeName: s.name, storeId: s.id };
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
      pGrid.innerHTML = m.map(p => `
        <a class="pcard" href="store.html?id=${p.sid}">
          <div>
            <div class="pstag">${p.sn}</div>
            <div class="pnm">${p.name}</div>
            <div class="pun">${p.unit}</div>
          </div>
          <div class="pbot">
            <div>
              <span class="ppr">Rs. ${p.price}</span>
              ${p.bazaar ? '<div><span class="bbdg">Bazaar Rate</span></div>' : ""}
            </div>
            ${this.qtyButtonHTML(p.id)}
          </div>
        </a>`).join("");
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
          <div class="spic" style="background:${s.bg}">${s.svg}<span class="srat">${s.rating || "4.8"}</span></div>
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
          <div class="spic" style="background:${s.bg}">${s.svg}</div>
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

    hero.innerHTML = `<div class="hero">
      <div><h2 style="font-size:20px;font-weight:800;margin-bottom:4px">${store.name}</h2>
      <p style="font-size:12.5px;color:rgba(255,255,255,.85)">${store.time || "25 mins"}</p></div>
      <div class="bart" style="background:${store.bg}">${store.svg}</div>
    </div>`;

    const prods = store.products || [];
    if (iCnt) iCnt.textContent = prods.length + " items";
    pWrap.innerHTML = prods.length
      ? `<div class="pgrid">${prods.map(p => `
          <div class="pcard">
            <div><div class="pnm">${p.name}</div><div class="pun">${p.unit}</div></div>
            <div class="pbot">
              <div><span class="ppr">Rs. ${p.price}</span>${p.bazaar ? '<div><span class="bbdg">Bazaar Rate</span></div>' : ""}</div>
              ${this.qtyButtonHTML(p.id)}
            </div>
          </div>`).join("")}</div>`
      : '<div class="emp">No products listed yet</div>';
  },

  // --- CART & CHECKOUT ---
  renderCart() {
    const cCnt = document.getElementById("cCnt");
    const cWrap = document.getElementById("cWrap");
    if (!cWrap) return;

    let cnt = 0, sub = 0, rows = "";
    for (const [id, q] of Object.entries(this.cart)) {
      const p = this.findProduct(id);
      if (p) {
        cnt += q;
        sub += p.price * q;
        rows += `<div class="row">
          <div>
            <div style="font-size:10.5px;font-weight:700;color:var(--em)">${p.storeName}</div>
            <div style="font-size:13.5px;font-weight:700">${p.name}</div>
            <div style="font-size:11.5px;color:var(--mut)">${p.unit} • Rs. ${p.price}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:14px;font-weight:800;margin-bottom:5px">Rs. ${p.price * q}</div>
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
        ${!ok
          ? `<div class="lnot">Google Sign-In is required before placing your order.</div>
             <a class="pbtn" href="login.html?next=cart.html">Login to Purchase • Rs. ${tot}</a>`
          : `<form onsubmit="BHM.placeOrder(event,${tot})">
              <div class="fg"><label class="fl">Full Name</label><input id="cNm" class="finp" value="${this.user.name}" required/></div>
              <div class="fg"><label class="fl">Mobile Number (10 Digits)</label><input id="cPh" type="tel" pattern="[0-9]{10}" maxlength="10" class="finp" value="${this.user.phone || ""}" placeholder="Enter 10 digit mobile" required/></div>
              <div class="fg"><label class="fl">Baharagora Delivery Address</label><input id="cAd" class="finp" value="${this.user.address || ""}" placeholder="House / Landmark / Area" required/></div>
              <button type="submit" class="pbtn">Place Order • Rs. ${tot}</button>
            </form>`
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

    const items = Object.entries(this.cart).map(([id, q]) => {
      const p = this.findProduct(id);
      return p ? `${p.name} (${p.storeName}) x${q}` : "";
    }).filter(Boolean);

    const orderObj = {
      id: "BHM-" + Math.floor(100000 + Math.random() * 900000),
      uid: this.user.uid,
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

    this.orders.unshift(orderObj);
    localStorage.setItem("bhm_orders", JSON.stringify(this.orders));

    if (db) {
      try {
        await db.collection("users").doc(this.user.uid).set(this.user, { merge: true });
        await db.collection("orders").doc(orderObj.id).set({
          ...orderObj,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
      } catch (err) {}
    }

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
          <div class="ocard">
            <div class="otop"><strong style="font-size:14px">Order #${o.id}</strong><span class="stbdg">${o.status}</span></div>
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

    if (db && this.user.uid) {
      try {
        await db.collection("users").doc(this.user.uid).set(this.user, { merge: true });
      } catch (err) {}
    }
    this.updateAuthHeader();
    this.renderProfile();
    this.toast("Profile saved");
  },

  // --- LOGIN PAGE ---
  initLogin() {
    const btn = document.getElementById("googleLoginBtn");
    if (btn) btn.onclick = () => this.signInWithGoogle();
  }
};

window.BHM = BHM;
document.addEventListener("DOMContentLoaded", () => BHM.init());
