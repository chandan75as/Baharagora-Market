async placeOrder(e, tot) {
    e.preventDefault();
    if (!this.user || !this.user.uid) {
      location.href = "login.html?next=cart.html";
      return;
    }
    const name = document.getElementById("cNm").value.trim();
    const phone = document.getElementById("cPh").value.trim();
    const address = document.getElementById("cAd").value.trim();

    const storeIdSet = new Set();
    const items = Object.entries(this.cart).map(([id, q]) => {
      const p = this.findProduct(id);
      if (p) {
        if (p.storeId) storeIdSet.add(p.storeId);
        return `${p.name} (${p.storeName}) x${q}`;
      }
      return "";
    }).filter(Boolean);

    const storeIds = Array.from(storeIdSet);
    const orderObj = {
      id: "BHM-" + Math.floor(100000 + Math.random() * 900000),
      uid: this.user.uid,
      storeId: storeIds[0] || "",
      storeIds: storeIds,
      email: this.user.email,
      ts: Date.now(),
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
