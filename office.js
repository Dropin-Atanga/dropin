"use strict";
async function office() {
  var _a, _b;
  const main = el("main", { class: "home stack" });
  $("#app").replaceChildren(main);
  main.append(el("p", { class: "row hint" }, el("span", { class: "spin" }), "Loading…"));
  let ok = false, inn = false, mail = "";
  try {
    inn = !!await auth.token();
    if (inn) {
      ok = (await rpc("dl_me", {}, true)).office;
      if (!ok) mail = ((_b = (_a = (await auth.c.auth.getSession()).data.session) == null ? void 0 : _a.user) == null ? void 0 : _b.email) || "";
    }
  } catch (e) {
    main.replaceChildren(el("h1", {}, "Office"), el("p", { class: "msg bad" }, e.message), el("button", { type: "button", onclick: office }, "Try again"));
    return;
  }
  if (!ok) {
    main.replaceChildren(...[el("h1", {}, "Office"), el("p", {}, inn ? "You are signed in" + (mail ? " as " + mail : "") + ". That is not the office account, so you cannot approve riders here. Sign out and use the Dropin office email." : "For Dropin staff. Sign in with the office email."), !inn && store.has("g2g-account") && el("button", { class: "primary big1", type: "button", onclick: () => {
      localStorage.setItem("g2g-same", "1");
      location.reload();
    } }, "Continue with the account on this phone"), inn ? el("button", { class: "primary big1", type: "button", onclick: async () => {
      if (sameIn()) {
        localStorage.removeItem("g2g-same");
        return location.reload();
      }
      await auth.out();
      office();
    } }, sameIn() ? "Use the office email" : "Sign out and switch account") : el("div", { class: "loc" }, accountForm("", office)), el("a", { class: "btn quiet", href: appUrl("") }, "I want to send a package")].filter(Boolean));
    return;
  }
  let pins = null, sub = "vendors", shops = null, shopErr = "", data = null, L_ = null, known = null, feedN = 8, tab = "live", map = null, sig = "", first = true, open = null;
  const was = {}, sh = shell(0.6);
  hello.when("", null, () => true);
  $("#app").replaceChildren(sh.root);
  sh.over.append(logo(), el("button", { class: "round", type: "button", "aria-label": "Your account", onclick: () => {
    const d = openDialog("Office", el("div", { class: "db stack" }, alerts.row(), modeRow(), el("a", { class: "btn", href: appUrl("") }, "Customer app"), el("a", { class: "btn", href: appUrl("rider/") }, "Rider app"), el("button", { type: "button", onclick: () => {
      d.close();
      priceForm();
    } }, "Prices"), el("button", { type: "button", onclick: async () => {
      d.close();
      await auth.out();
      office();
    } }, "Sign out")));
  } }, ic("user")));
  const live = (o) => !["Delivered", "Not delivered", "Cancelled", "No rider found"].includes(o.state), when = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ", " + clock(t);
  function draw() {
    const O = data.orders, R = data.riders, L = O.filter(live), pend = R.filter((r) => {
      var _a2, _b2;
      return ((_a2 = r.docs) == null ? void 0 : _a2.state) === "sent" && r.state !== "off" || r.state === "pending" && ((_b2 = r.docs) == null ? void 0 : _b2.state) !== "fix" || r.ride === "pending";
    }).sort((a, b) => {
      var _a2, _b2;
      return new Date(((_a2 = a.docs) == null ? void 0 : _a2.sent) || 8e15) - new Date(((_b2 = b.docs) == null ? void 0 : _b2.sent) || 8e15);
    }), bad = O.filter((o) => o.dispute === "open"), day = O.filter((o) => o.state === "Delivered" && new Date(o.at).toDateString() === (/* @__PURE__ */ new Date()).toDateString());
    if (map) {
      const m = [];
      for (const o of L) {
        m.push({ key: o.id + "a", ...o.a, icon: "package", kind: o.state === "Finding a rider" ? "now" : "", title: o.from, click: () => openOrder(o.id) });
        m.push({ key: o.id + "b", ...o.b, icon: "map-pin", kind: "gate", title: o.to, click: () => openOrder(o.id) });
      }
      for (const r of R) if (r.lat != null && r.pos_at && Date.now() - new Date(r.pos_at) < 18e5) m.push({ key: "r" + r.id, lat: r.lat, lng: r.lng, vehicle: r.vehicle, kind: "van", title: r.name });
      map.marks(m);
      if (first) {
        first = false;
        m.length ? map.fit(m) : map.focus(GH, 13);
      }
    }
    const k = JSON.stringify([tab, tab === "live" && [L_ && { ...L_, now: 0 }, alarms().map((x) => x.key + x.t), feedN], O, pins, sub, shops, shopErr, R.map((r) => {
      var _a2, _b2;
      return [r.id, r.stars, r.state, r.ride, r.plate, r.online, r.busy, r.name, (_a2 = r.docs) == null ? void 0 : _a2.state, (_b2 = r.docs) == null ? void 0 : _b2.sent, r.twin];
    })]);
    if (k === sig) return;
    sig = k;
    const at = sh.panel.scrollTop;
    const old = (o) => live(o) && o.took && Date.now() - new Date(o.took) > 108e5;
    const row = (o) => el("button", { class: "item" + (o.dispute === "open" ? " hot" : ""), type: "button", onclick: () => openOrder(o.id) }, el("b", { class: "cut", style: "max-width:100%" }, (o.kind === "ride" ? "Ride: " : "") + o.from + " to " + o.to), el("span", { class: "eta" }, stateOf(o.state, o.kind) + (o.rider && live(o) ? ", " + o.rider : "")), el("span", { class: "hint num" }, money(+o.fee) + ", " + when(o.at)), o.dispute === "open" && el("span", { class: "late" }, "Problem reported"), old(o) && el("span", { class: "late" }, "Open since " + when(o.took) + ". The driver cannot accept anything until it ends."));
    const go = (t) => {
      if (tab === t) return;
      tab = t;
      sh.root.classList.toggle("report", t === "reports");
      if (t === "reports" && innerWidth < 860) sh.set(0.93);
      draw();
      sh.panel.scrollTop = 0;
      if (t === "vendors") loadShops();
      if (t === "live") P.now();
    }, al = alarms();
    const nav = el("nav", { class: "nav five", "aria-label": "Office" }, [["live", "Live", "activity", al.length], ["orders", "Trips", "route", bad.length], ["riders", "Riders", "user", pend.length], ["vendors", "Vendors", "store", 0], ["reports", "Reports", "chart-column", 0]].map(([k, t, i, n]) => el("button", { type: "button", "aria-current": tab === k ? "page" : null, onclick: () => go(k) }, ic(i), t, n > 0 && el("span", { class: "badge" }, String(n)))));
    const shopRow = (v) => el("div", { class: "item" }, el("div", { class: "row nowrap", style: "width:100%" }, el("button", { class: "spic shop", type: "button", "aria-label": "See the photo of " + v.name, onclick: () => shopBig(v) }, shopPic(v.photo, "", "shop")), el("div", { class: "grow" }, el("b", { class: "cut" }, v.name), el("span", { class: "hint cut" }, v.cat + ", " + v.place), el("span", { class: v.shown ? "hint" : "late" }, v.shown ? v.n === 1 ? "1 delivery" : v.n + " deliveries" : "Hidden from customers")), shopPic(v.logo, "Logo of " + v.name, "", sellIcon(v.cat))), el("div", { class: "row", style: "margin-top:8px" }, el("button", { type: "button", onclick: () => vendorForm(v) }, "Edit"), el("button", { type: "button", onclick: () => shopAct(v, v.shown ? "hide" : "show") }, v.shown ? "Hide" : "Show to customers"), el("a", { class: "btn", href: "tel:+" + v.phone }, ic("phone"), "Call"), el("button", { class: "quiet danger", type: "button", onclick: () => popup({ icon: "triangle-alert", kind: "warn", title: "Remove " + v.name + "?", text: "Customers can no longer choose it. Past deliveries stay on record.", actions: [{ label: "Remove", on: () => shopAct(v, "remove") }, { label: "Keep it", primary: true }] }) }, "Remove")));
    const act = (r, s) => rpc("dl_boss_rider", { who: r.id, state: s }, true).then(() => {
      var _a2;
      toast(s === "ok" ? ((_a2 = r.docs) == null ? void 0 : _a2.state) === "ok" ? r.name + " can deliver now" : r.name + " has to send photos first" : r.name + " is paused", { kind: "ok" });
      P.now();
    }).catch((e) => toast(e.message, { kind: "bad" }));
    const rideAct = (r, s) => rpc("dl_boss_ride", { who: r.id, state: s }, true).then(() => {
      toast(s === "ok" ? r.name + " can carry passengers now" : r.name + " cannot carry passengers", { kind: "ok" });
      P.now();
    }).catch((e) => toast(e.message, { kind: "bad" }));
    const ago = (t) => {
      const h = (Date.now() - new Date(t)) / 36e5;
      return h < 1 ? "less than an hour ago" : h < 48 ? Math.floor(h) + (h < 2 ? " hour ago" : " hours ago") : Math.floor(h / 24) + " days ago";
    };
    const docLine = (r) => {
      const o = r.docs;
      if (!o) return r.state === "off" ? null : el("p", { class: "hint" }, "No photos sent yet");
      const wait = o.state === "sent", slow = wait && Date.now() - new Date(o.sent) > 1728e5;
      return el("div", { class: "row", style: "margin-top:8px;width:100%" }, el("span", { style: "width:100%" }, o.colour + " " + o.make + ", ", el("b", { class: "plate" }, o.plate)), wait && el("span", { class: slow ? "late" : "hint", style: "width:100%" }, "Photos sent " + ago(o.sent) + (slow ? ". Over 48 hours." : "")), o.state === "fix" && el("span", { class: "hint", style: "width:100%" }, "You asked for a change: " + o.note), /* @__PURE__ */ new Date(o.licence_to + "T23:59") < Date.now() && el("span", { class: "late", style: "width:100%" }, "Licence expired. Pause this driver until they send a new one."), r.twin && el("span", { class: "late", style: "width:100%" }, r.twin + " uses the same number plate"), el("button", { class: wait ? "primary" : "quiet", type: "button", onclick: () => checkDriver(r) }, wait ? "Compare photos" : "See photos"));
    };
    const seen = (r) => popup({ icon: "shield-check", title: "Have you checked these?", text: "Look at the papers yourself. The photos alone are not enough for passengers.", body: el("ul", { style: "margin:0;padding-left:20px;display:grid;gap:6px" }, (r.vehicle === "car" ? ["Driver's licence for carrying passengers", "Registration, roadworthy and insurance", "Plate " + r.plate + " is on the car (" + (r.look || "no description") + ")"] : ["DVLA commercial rider's licence", "Motorbike registered for commercial use", "A second helmet for passengers", "Plate " + r.plate + " is on the motorbike (" + (r.look || "no description") + ")"]).map((t) => el("li", {}, t))), actions: [{ label: "Yes, approve passengers", primary: true, on: () => rideAct(r, "ok") }, { label: "Not yet", quiet: true }] });
    const people = (r) => r.state === "ok" && r.ride ? el("div", { class: "row", style: "margin-top:8px;width:100%" }, el("span", { style: "width:100%" }, r.ride === "pending" ? "Wants to carry passengers: " + (r.look ? r.look + ", " : "") + r.plate.replace(/-/g, "‑").replace(/ /g, " ") : r.ride === "ok" ? "Carries passengers: " + (r.look ? r.look + ", " : "") + r.plate.replace(/-/g, "‑").replace(/ /g, " ") : "Passengers paused"), r.ride !== "ok" && el("button", { class: r.ride === "pending" ? "primary" : "", type: "button", onclick: () => seen(r) }, r.ride === "pending" ? "Approve passengers" : "Allow passengers"), r.ride !== "off" && el("button", { class: "quiet danger", type: "button", onclick: () => rideAct(r, "off") }, r.ride === "pending" ? "Refuse" : "Stop passengers")) : null;
    const rider = (r) => el("div", { class: "item" }, el("div", { class: "row nowrap", style: "width:100%" }, el("div", { class: "face" }, vehicleIcon(r.vehicle || "bike")), el("div", { class: "grow" }, el("b", { class: "cut" }, r.name || "No name"), el("span", { class: "hint" }, r.state === "pending" ? "Wants to deliver by " + (r.vehicle === "car" ? "car" : "motorbike") : r.state === "off" ? "Paused" : r.online ? r.busy ? "On a trip" : (r.pos_at && mins(r.pos_at) >= 5 ? "Online in the background, last seen " + forMin(mins(r.pos_at)) + " ago" : "Online, free") : "Offline"), r.stars && el("span", { class: "hint", style: "display:block" }, starText(r.stars))), r.state !== "pending" && el("button", { class: "quiet", type: "button", onclick: () => driverRecord(r) }, "Record")), docLine(r), el("div", { class: "row", style: "margin-top:8px" }, r.state === "off" && el("button", { class: "primary", type: "button", onclick: () => act(r, "ok") }, "Allow again"), r.phone && el("a", { class: "btn", href: "tel:+" + r.phone }, ic("phone"), "Call"), r.state !== "off" && el("button", { class: "quiet danger", type: "button", onclick: () => r.state === "pending" ? act(r, "off") : popup({ icon: "triangle-alert", kind: "warn", title: "Pause " + r.name + "?", text: "They stop getting requests. Deliveries they already have continue.", actions: [{ label: "Pause rider", primary: true, on: () => act(r, "off") }, { label: "Keep", quiet: true }] }) }, r.state === "pending" ? "Refuse" : "Pause")), people(r));
    const none = (t) => el("p", { class: "hint" }, t);
    sh.panel.replaceChildren(el(
      "div",
      { class: "body stack", style: "align-content:start" },
      tab === "reports" && reportsBox(),
      tab === "live" && liveBox(al, row, O),
      ...["live", "reports"].includes(tab) ? [] : tab === "orders" ? [el("h1", {}, "Trips"), pend.length > 0 && el("div", { class: "stack" }, el("h2", {}, pend.length === 1 ? "Rider waiting for approval" : pend.length + " riders waiting for approval"), el("div", { class: "list" }, pend.map(rider))), L.length ? el("div", { class: "list" }, [...bad.filter((o) => !live(o)), ...L].map(row)) : bad.length ? el("div", { class: "list" }, bad.map(row)) : none("Nothing in progress. New requests appear here by themselves."), el("details", {}, el("summary", {}, "Finished, last 7 days"), el("div", { class: "list", style: "padding-top:8px" }, O.filter((o) => !live(o) && o.dispute !== "open").map(row)))].filter(Boolean) : tab === "vendors" ? [el("h1", {}, sub === "vendors" ? "Vendors" : "Places"), el("div", { class: "seg", role: "group", "aria-label": "Show" }, [["vendors", "Vendors"], ["places", "Places"]].map(([k, t]) => el("button", { type: "button", "aria-pressed": String(sub === k), onclick: () => {
        sub = k;
        draw();
        if (k === "places") loadPins();
      } }, t))), ...sub === "places" ? placesBox(none) : [el("button", { class: "primary big1", type: "button", onclick: () => vendorForm() }, ic("plus"), "Add vendor"), shopErr ? el("p", { class: "msg bad" }, shopErr) : !shops ? el("p", { class: "row hint" }, el("span", { class: "spin" }), "Loading…") : shops.length ? el("div", { class: "list" }, shops.map(shopRow)) : none("No vendors yet. Add food joints, clothes sellers and other shops, so customers can choose them as the pickup point.")]] : [el("h1", {}, "Riders"), R.length ? el("div", { class: "list" }, R.map(rider)) : none("No riders yet. Share this link with them: " + appUrl("rider/"))]
    ), nav);
    sh.panel.scrollTop = at;
  }
  /* what needs somebody now. Times are generous, so this list stays short enough to act on */
  const mins = (t) => Math.floor((Date.now() - new Date(t)) / 6e4), forMin = (m) => m < 60 ? m + " min" : Math.floor(m / 60) + " h " + m % 60 + " min";
  function alarms() {
    if (!L_) return [];
    const out = [];
    for (const s of L_.active) {
      const ride = s.kind === "ride", d = s.rider ? s.rider.split(" ")[0] : "Driver", add = (k, t, hard) => out.push({ key: s.id + k, t, s, hard });
      if (s.status === "searching") {
        if (mins(s.asked) >= (ride ? 3 : 5)) add("none", "No driver yet, waiting " + forMin(mins(s.asked)), mins(s.asked) >= 8);
        continue;
      }
      if (!s.pos_at || mins(s.pos_at) >= 4) add("sig", "No signal from " + d + (s.pos_at ? " for " + forMin(mins(s.pos_at)) : ""), s.picked);
      if (s.arrived) mins(s.arrived) >= 15 && add("end", d + " arrived " + forMin(mins(s.arrived)) + " ago and has not ended the trip");
      else if (s.picked) mins(s.picked) > Math.max(30, s.km * 5) && add("slow", "On the way for " + forMin(mins(s.picked)) + " on a " + (+s.km).toFixed(1) + " km trip", ride);
      else if (s.at_pickup) mins(s.at_pickup) >= 20 && add("wait", d + " has waited at the pickup for " + forMin(mins(s.at_pickup)));
      else if (mins(s.took) >= 30) add("late", d + " accepted " + forMin(mins(s.took)) + " ago and is not at the pickup yet");
    }
    for (const o of data.orders) if (o.dispute === "open") out.push({ key: o.id + "bad", t: "Problem reported", s: { id: o.id, kind: o.kind, from: o.from, to: o.to }, hard: true });
    for (const g of L_.low) out.push({ key: g.stop + g.by, low: g, t: g.stars + (g.stars === 1 ? " star for " : " stars for ") + g.who });
    return out.sort((a, b) => !!b.hard - !!a.hard);
  }
  async function loadLive() {
    L_ = await rpc("dl_boss_live", {}, true);
    const a = alarms(), fresh = known && a.filter((x) => !known.has(x.key));
    known = new Set(a.map((x) => x.key));
    if (fresh && fresh.length) {
      ping();
      const x = fresh[0];
      if (!/bad$/.test(x.key)) toast(x.t, { icon: x.low ? "star" : "triangle-alert", sub: x.low ? "" : x.s.from + " to " + x.s.to, ms: 8e3, act: { label: "See", on: () => x.low ? lowRating(x.low) : openOrder(x.s.id) } });
    }
  }
  const lowRating = (g) => {
    const m = el("div"), d = openDialog(g.stars + (g.stars === 1 ? " star for " : " stars for ") + g.who, el("div", { class: "db stack" }, starRow(g.stars), el("p", { class: "hint" }, "From the " + (g.by === "customer" ? "customer" : "driver") + ", " + when(g.at)), g.tags.length > 0 && el("p", {}, el("b", {}, g.tags.join(", "))), g.note && el("p", {}, "“" + g.note + "”"), el("button", { type: "button", onclick: () => openOrder(g.stop) }, "Open the trip record"), g.phone && el("a", { class: "btn", href: "tel:+" + g.phone }, ic("phone"), "Call " + g.who), m), el("div", { class: "foot" }, el("button", { class: "primary", type: "button", onclick: () => rpc("dl_boss_rating", { stop: g.stop, by_: g.by }, true).then(() => {
      d.close();
      P.now();
    }).catch((e) => m.replaceChildren(el("p", { class: "msg bad" }, e.message))) }, "I have dealt with this")));
  };
  const tile = (v, t, sub, cls) => el("div", { class: "tile " + (cls || "") }, el("b", { class: "num" }, v), el("span", {}, t), sub && el("small", {}, sub));
  const took = (s) => s == null ? "–" : s < 90 ? s + " sec" : Math.round(s / 60) + " min";
  function liveBox(al, row, O) {
    if (!L_) return el("p", { class: "row hint" }, el("span", { class: "spin" }), "Loading…");
    const R = data.riders.filter((r) => r.online), busy = R.filter((r) => r.busy).length, wait = L_.active.filter((s) => s.status === "searching").length, t = L_.today, y = L_.same_time, step = (s) => s.status === "searching" ? "Finding a driver, " + forMin(mins(s.asked)) : s.arrived ? "At the drop-off" : s.picked ? "On the way" + (s.eta ? ", about " + fmtT(Math.max(60, s.eta)) + " left" : "") : s.at_pickup ? "At the pickup, " + forMin(mins(s.at_pickup)) : "Going to the pickup";
    return el(
      "div",
      { class: "stack" },
      el("div", { class: "row nowrap" }, el("h1", { class: "grow" }, "Live"), el("span", { class: "livedot" }, el("i", {}), "Updates by itself")),
      el("div", { class: "tiles" }, tile(String(L_.active.length - wait), "on a trip"), tile(String(wait), "waiting for a driver", "", wait ? "hot" : ""), tile(String(R.length), "drivers online", R.length - busy + " free, " + busy + " busy")),
      el("h2", {}, "Needs attention"),
      al.length ? el("div", { class: "list" }, al.map((x) => el("button", { class: "item" + (x.hard ? " hot" : ""), type: "button", onclick: () => x.low ? lowRating(x.low) : openOrder(x.s.id) }, el("span", { class: "row nowrap", style: "width:100%" }, el("span", { class: "warn_" }, ic(x.low ? "star" : "triangle-alert")), el("b", { class: "grow" }, x.t)), el("span", { class: "hint cut", style: "max-width:100%" }, x.low ? x.low.tags.join(", ") || x.low.note || "No reason given" : (x.s.kind === "ride" ? "Ride: " : "Package: ") + x.s.from + " to " + x.s.to)))) : el("p", { class: "msg ok" }, "Nothing right now. New alerts appear here with a sound."),
      el("h2", {}, "In progress"),
      L_.active.length ? el("div", { class: "list" }, L_.active.map((s) => el("button", { class: "item", type: "button", onclick: () => openOrder(s.id) }, el("b", { class: "cut", style: "max-width:100%" }, (s.kind === "ride" ? "Ride: " : "Package: ") + s.from + " to " + s.to), el("span", { class: "eta" }, step(s)), el("span", { class: "hint num" }, [s.rider, money(+s.fee)].filter(Boolean).join(", "))))) : el("p", { class: "hint" }, "No trips at the moment."),
      el("h2", {}, "Today"),
      el("div", { class: "tiles" }, tile(money(+t.fees), "fares", "Yesterday by now: " + money(+y.fees), "two2"), tile(String(t.done), "finished", "Yesterday by now: " + y.done), tile(String(t.asked), "requests", "Yesterday by now: " + y.asked), tile(String(t.lost), "cancelled or failed"), tile(took(L_.accept), "until a driver accepts"), tile(String(L_.people), "new people", L_.customers + " customers in all")),
      el("h2", {}, "Latest activity"),
      L_.feed.length ? el("ul", { class: "feed" }, L_.feed.slice(0, feedN).map((f) => el("li", {}, el("time", { class: "num" }, clock(f.at)), el("button", { type: "button", onclick: () => openOrder(f.stop) }, el("span", {}, f.b), el("small", { class: "cut" }, [f.rider, "to " + f.to].filter(Boolean).join(", ")))))) : el("p", { class: "hint" }, "Nothing in the last 24 hours."),
      L_.feed.length > feedN && el("button", { class: "quiet", type: "button", onclick: () => {
        feedN = 25;
        draw();
      } }, "Show more")
    );
  }
  let repNode = null;
  function reportsBox() {
    if (repNode) {
      repNode.again();
      return repNode.box;
    }
    const diff = (a, b, good = 1) => {
      if (b == null || a == null || !+b) return null;
      const p = Math.round((a - b) / b * 100);
      return el("small", { class: p * good > 0 ? "up" : p ? "down" : "" }, p ? (p > 0 ? "▲ " : "▼ ") + Math.abs(p) + "%" : "Same");
    };
    const t2 = (v, t, d, sub) => {
      const n = tile(v, t, sub);
      d && n.append(d);
      return n;
    };
    const rank = (title, l, f) => l.length > 0 && el("div", {}, el("h3", { style: "margin-bottom:6px" }, title), el("table", { class: "tab_ num" }, l.map(f)));
    const show = (k, r, open, day) => {
      const t = r.tot, p = r.prev, H = Object.fromEntries(r.hours.map((x) => [+x.k, x.n])), best = Object.entries(H).sort((a, b) => b[1] - a[1])[0];
      return [
        el("p", { class: "hint" }, "Compared with " + (r.open ? "the same part of " : "") + "the " + k + " before."),
        el("div", { class: "row", style: "align-items:baseline" }, el("p", { class: "disp num big2" }, money(+t.fees)), el("span", { class: "tile bare" }, el("span", {}, "fares"), diff(+t.fees, +p.fees))),
        el("div", { class: "tiles" }, t2(String(t.done), "finished trips", diff(t.done, p.done)), t2(String(t.asked), "requests", diff(t.asked, p.asked)), t2(String(t.rides), "rides", diff(t.rides, p.rides)), t2(String(t.packs), "packages", diff(t.packs, p.packs)), t2(String(t.people), "new people", diff(t.people, p.people))),
        bars(k, r, open),
        el("h2", {}, "Service"),
        el("div", { class: "tiles" }, t2(t.asked ? Math.round(t.none / t.asked * 100) + "%" : "–", "found no driver", null, t.none + " of " + t.asked), t2(String(t.cancelled), "cancelled", diff(t.cancelled, p.cancelled, -1)), t2(String(t.failed), "failed", diff(t.failed, p.failed, -1)), t2(took(t.accept), "until a driver accepts"), t2(t.stars ? "★ " + (+t.stars).toFixed(1) : "–", "driver rating", null, t.rated + (t.rated === 1 ? " rating" : " ratings")), t2(best ? best[0] + ":00" : "–", "busiest hour", null, best ? best[1] + (best[1] === 1 ? " request" : " requests") : "")),
        t.done > 0 && el("p", {}, "Customers paid drivers " + money(+t.cash) + " in cash and " + money(+t.momo) + " by MoMo, over " + (+t.km).toFixed(1) + " km. Dropin takes no share of this yet."),
        r.drivers.length > 0 && el("div", {}, el("h3", { style: "margin-bottom:6px" }, "Drivers"), el("table", { class: "tab_ num" }, el("tr", {}, el("th", {}, "Name"), el("th", {}, "Trips"), el("th", {}, "Fares"), el("th", {}, "Stars")), r.drivers.map((d) => el("tr", {}, el("td", {}, el("button", { class: "link_", type: "button", onclick: () => driverRecord(d) }, d.name || "No name")), el("td", {}, String(d.n)), el("td", {}, money(+d.fees)), el("td", {}, d.stars ? (+d.stars.avg).toFixed(1) : "–"))))),
        rank("Vendors", r.vendors, (v) => el("tr", {}, el("td", {}, v.name), el("td", {}, v.n + (v.n === 1 ? " delivery" : " deliveries")))),
        rank("Why trips were cancelled or failed", r.reasons, (v) => el("tr", {}, el("td", {}, v.name), el("td", {}, String(v.n)))),
        t.asked > 0 && el("button", { type: "button", onclick: (e) => sheet(k, day, r, e.currentTarget) }, ic("download"), "Download for Excel")
      ];
    };
    const node = period((span, day) => rpc("dl_boss_report", { span, day }, true), show, "week");
    repNode = { again: node.again, box: el("div", { class: "stack" }, el("h1", {}, "Reports"), node) };
    return repNode.box;
  }
  async function sheet(k, day, r, b) {
    b.disabled = true;
    try {
      const l = await rpc("dl_boss_rows", { span: k, day }, true), q = (v) => {
        v = v == null ? "" : String(v);
        if (/^[=+\-@\t]/.test(v) && isNaN(+v)) v = "'" + v;
        return '"' + v.replace(/"/g, '""') + '"';
      }, csv = "\ufeff" + [["Requested", "Type", "Result", "From", "To", "Km", "Fare GHS", "Waiting GHS", "Driver received GHS", "Paid by", "Driver", "Vehicle", "Stars", "Reason"], ...l].map((x) => x.map(q).join(",")).join("\r\n"), name = "dropin-" + k + "-" + day + ".csv", f = new File([csv], name, { type: "text/csv" });
      if (matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] }).catch(() => {
      });
      else {
        const a = el("a", { href: URL.createObjectURL(f), download: name });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
      }
    } catch (e) {
      toast(e.message, { kind: "bad" });
    }
    b.disabled = false;
  }
  async function driverRecord(r) {
    const box = el("div", { class: "stack" }, el("p", { class: "row hint" }, el("span", { class: "spin" }), "Loading…"));
    openDialog(r.name || "Driver", el("div", { class: "db" }, box), "", "tall");
    try {
      const x = await rpc("dl_boss_driver", { who: r.id }, true), m = x.month;
      box.replaceChildren(...[x.stars ? el("div", { class: "split" }, el("div", {}, el("p", { class: "disp num big2" }, (+x.stars.avg).toFixed(1)), starRow(Math.round(x.stars.avg)), el("p", { class: "hint" }, x.stars.n + (x.stars.n === 1 ? " rating" : " ratings"))), el("div", { class: "grow" }, [5, 4, 3, 2, 1].map((n) => el("div", { class: "sp1 num", role: "img", "aria-label": (x.split[n] || 0) + " people gave " + n + " stars" }, String(n), el("i", {}, el("u", { style: "width:" + (x.split[n] || 0) / x.stars.n * 100 + "%" })), String(x.split[n] || 0))))) : el("p", { class: "hint" }, "No ratings yet."), el("h2", {}, "Last 30 days"), el("div", { class: "tiles" }, tile(String(m.n), "finished trips"), tile(money(+m.fees), "received", "", "two2"), tile((+m.km).toFixed(0) + " km", "with customers"), tile(String(x.gave_up), "gave up after accepting"), tile(String(m.failed), "stopped or not delivered")), x.list.length > 0 && el("h2", {}, "What customers said"), x.list.length > 0 && el("div", { class: "list" }, x.list.map((g) => el("button", { class: "item", type: "button", onclick: () => openOrder(g.stop) }, el("span", { class: "row", style: "width:100%" }, starRow(g.stars), el("span", { class: "hint" }, when(g.at))), g.tags.length > 0 && el("b", {}, g.tags.join(", ")), g.note && el("span", {}, "“" + g.note + "”"))))].filter(Boolean));
    } catch (e) {
      box.replaceChildren(el("p", { class: "msg bad" }, e.message));
    }
  }
  /* what a trip costs: a starting price, then a price per km, plus a little more away from the main road */
  async function priceForm() {
    await loadRules();
    if (!RULES.prices) return toast("The prices did not load. Check your internet.", { kind: "bad" });
    const P = JSON.parse(JSON.stringify(RULES.prices)), show = el("div", { class: "stack", style: "gap:6px" }), m = el("div", { "aria-live": "polite" });
    const num = (t, o, k, step) => el("label", {}, t, el("input", { type: "number", inputMode: "decimal", min: 0, step, value: o[k], oninput: (e) => {
      o[k] = e.target.value === "" ? null : +e.target.value;
      ex();
    } }));
    const fee = (kind, v, km, off) => feeFor(kind, v, km, [], P) + (off ? P["off" + off] : 0), ex = () => show.replaceChildren(el("h3", {}, "Examples"), el("table", { class: "rt num" }, el("tr", {}, ["", "Package", "Okada", "Car"].map((t) => el("th", {}, t))), ...[["1 km", 1, 0], ["2.5 km", 2.5, 0], ["2.5 km, off the road", 2.5, 1], ["4 km, far off", 4, 2], ["6.8 km, Junction to Sir Charles", 6.8, 0]].map(([t, k, o]) => el("tr", {}, el("td", {}, t), ...[["package", "bike"], ["ride", "bike"], ["ride", "car"]].map(([a, v]) => el("td", {}, money(fee(a, v, k, o))))))));
    const box = (t, k) => el("div", { class: "loc" }, el("b", {}, t), num("Starting price, GH₵", P[k], "base", 1), el("div", { class: "row fill" }, num("Covers the first, km", P[k], "incl", 0.5), num("Then each km, GH₵", P[k], "km", 0.5)));
    ex();
    const go = el("button", { class: "primary big1", type: "button", onclick: async () => {
      go.disabled = true;
      try {
        await rpc("dl_boss_prices", { d: P }, true);
        await loadRules();
        d.close();
        toast("New prices are live", { kind: "ok" });
      } catch (e) {
        m.replaceChildren(el("p", { class: "msg bad" }, e.message));
      }
      go.disabled = false;
    } }, "Save prices"), d = openDialog("Prices", el("div", { class: "db stack" }, show, box("Package by motorbike", "package"), box("Okada ride", "bike"), box("Car, ride or package", "car"), el("div", { class: "loc" }, el("b", {}, "Away from the main road in Winneba"), el("span", { class: "hint" }, "Added once to a trip. The main road is the Junction to Sir Charles through Windy Bay Avenue."), el("div", { class: "row fill" }, num("Over 400 m, GH₵", P, "off1", 1), num("Over 1.5 km, GH₵", P, "off2", 1))), m), el("div", { class: "foot" }, go), "tall");
  }
  /* places that are missing from the map. Once pinned, everybody finds them in the search */
  const KNOWN = { Winneba: ["Low Cost", "Yepemso", "Nkwantanan", "Kundum", "Abasraba", "Girls-Ase", "Gyatakrom", "Essuekyir", "Atakyedo", "Gyangyanadze"] };
  const HOSTELS = { Winneba: ["Ade-Nhyira", "Adinkra", "ADCC", "Albert", "Alpha B", "Anchilla", "Eyigyaa", "Hansville", "Her Excellency", "Horsburg", "Justel", "Maame Essaba", "Moni", "St Anthony", "St Theresa's"] };
  async function loadPins() {
    try {
      pins = await rpc("dl_places");
      store.set("pins", pins);
      setPins(pins);
      await placesReady();
    } catch (e) {
      pins = pins || [];
      toast(e.message, { kind: "bad" });
    }
    if (data) draw();
  }
  function placesBox(none) {
    if (!pins) return [el("p", { class: "row hint" }, el("span", { class: "spin" }), "Loading…")];
    const has = (n) => allPlaces().some((p) => p[3] && plain(p[0]).replace(/ /g, "") === plain(n).replace(/ /g, "")), miss = Object.entries(KNOWN).map(([t, l]) => [t, l.filter((n) => !has(n))]).filter((x) => x[1].length);
    const hosts = allPlaces().filter((p) => p[4] === "Hostel").map((p) => plain(p[0]).replace(/ /g, "")), noPin = Object.entries(HOSTELS).map(([t, l]) => [t, l.filter((n) => !hosts.some((h) => h.startsWith(plain(n).replace(/ /g, ""))))]).filter((x) => x[1].length);
    return [el("p", { class: "hint" }, "Add areas, junctions, hostels and landmarks that people search for. They show in the search at once."), el("button", { class: "primary big1", type: "button", onclick: () => placeForm() }, ic("plus"), "Add place"), ...miss.map(([t, l]) => el("div", { class: "stack", style: "gap:10px" }, el("h3", {}, "Areas of " + t + " without a pin"), el("div", { class: "chipsrow" }, l.map((n) => el("button", { type: "button", onclick: () => placeForm({ name: n, kind: "Area" }) }, ic("map-pin"), n))))), ...noPin.map(([t, l]) => el("div", { class: "stack", style: "gap:10px" }, el("h3", {}, "Hostels in " + t + " without a pin"), el("div", { class: "chipsrow" }, l.map((n) => el("button", { type: "button", onclick: () => placeForm({ name: n + " Hostel", kind: "Hostel" }) }, ic("map-pin"), n))))), pins.length ? el("div", { class: "list" }, pins.map((p) => el("div", { class: "item" }, el("b", {}, p.name), el("span", { class: "hint" }, [p.kind, (areaOf(p) || {}).name, p.alt && "also: " + p.alt].filter(Boolean).join(", ")), el("div", { class: "row", style: "margin-top:8px" }, el("button", { type: "button", onclick: () => placeForm(p) }, "Edit"), el("button", { class: "quiet danger", type: "button", onclick: () => popup({ icon: "triangle-alert", kind: "warn", title: "Remove " + p.name + "?", text: "People no longer find it in the search.", actions: [{ label: "Remove", on: () => rpc("dl_boss_place", { act: "remove", d: { id: p.id } }, true).then(loadPins).catch((e) => toast(e.message, { kind: "bad" })) }, { label: "Keep it", primary: true }] }) }, "Remove"))))) : none("No places added yet.")];
  }
  function placeForm(p = {}) {
    const F = { id: p.id || null, name: p.name || "", alt: p.alt || "", kind: p.kind || "Area", lat: p.lat == null ? null : p.lat, lng: p.lng == null ? null : p.lng }, name = el("input", { value: F.name, maxLength: 60, autocomplete: "off", placeholder: "Low Cost", oninput: () => F.name = name.value }), alt = el("input", { value: F.alt, maxLength: 120, autocomplete: "off", placeholder: "Lowcost, Estates", oninput: () => F.alt = alt.value }), kinds = el("div", { class: "chipsrow", role: "group", "aria-label": "Kind of place" }), spot = el("div"), m = el("div", { "aria-live": "polite" });
    const dk = () => kinds.replaceChildren(...["Area", "Junction", "Hostel", "School", "Church", "Market", "Station", "Landmark"].map((k) => el("button", { type: "button", "aria-pressed": String(F.kind === k), onclick: () => {
      F.kind = k;
      dk();
    } }, k))), ds = () => spot.replaceChildren(el("div", { class: "doc" + (F.lat != null ? " has" : "") }, el("div", { class: "dpic" }, ic("map-pin")), el("div", { class: "grow" }, el("b", {}, "Where it is"), el("span", { class: "hint" }, F.lat != null ? "Pin set at " + F.lat.toFixed(5) + ", " + F.lng.toFixed(5) : "For an area, use the middle or the main junction."), el("div", { class: "row" }, el("button", { type: "button", onclick: async () => {
      const q = await pickPlace("place", F.lat != null ? { lat: F.lat, lng: F.lng } : null);
      if (!q) return;
      F.lat = q.lat;
      F.lng = q.lng;
      m.replaceChildren();
      ds();
    } }, ic("map"), F.lat != null ? "Move the pin" : "Set the pin")))));
    dk();
    ds();
    const go = el("button", { class: "primary big1", type: "button", onclick: async () => {
      if (F.name.trim().length < 2) return m.replaceChildren(el("p", { class: "msg" }, "Write the name."));
      if (F.lat == null) return m.replaceChildren(el("p", { class: "msg" }, "Set the pin first."));
      go.disabled = true;
      try {
        await rpc("dl_boss_place", { act: "save", d: F }, true);
        d.close();
        toast(F.name.trim() + " is in the search now", { kind: "ok" });
        loadPins();
      } catch (e) {
        m.replaceChildren(el("p", { class: "msg bad" }, e.message));
      }
      go.disabled = false;
    } }, "Save place");
    const d = openDialog(F.id ? "Edit " + F.name : "Add place", el("div", { class: "db stack" }, el("label", {}, "Name", name), kinds, spot, el("label", {}, "Other names or spellings (optional)", alt, el("span", { class: "hint" }, "So people find it however they write it.")), m), el("div", { class: "foot" }, go), "tall");
  }
  async function loadShops() {
    try {
      shops = await rpc("dl_boss_vendors", {}, true);
      shopErr = "";
    } catch (e) {
      shopErr = e.message;
    }
    if (data) draw();
  }
  const dropPic = async (p) => p && fetch(docUrl("vendors/" + p), { method: "DELETE", headers: await docHead() }).catch(() => {
  });
  const shopAct = (v, act) => rpc("dl_boss_vendor", { act, d: { id: v.id } }, true).then(() => {
    toast(v.name + (act === "hide" ? " is hidden from customers" : act === "show" ? " is shown to customers" : " is removed"), { kind: "ok" });
    loadShops();
  }).catch((e) => toast(e.message, { kind: "bad" }));
  function vendorForm(v) {
    const F = v ? { ...v, phone: local0(v.phone) } : Object.assign({ name: "", cat: "", phone: "", place: "", hint: "", lat: null, lng: null, logo: "", photo: "" }, store.get("vendor.draft", {})), keep = () => {
      msg.replaceChildren();
      if (!v) store.set("vendor.draft", F);
    };
    const msg = el("div", { "aria-live": "polite" });
    let typed = !!F.cat && !SELLS.some((x) => x[0] === F.cat), saving = false;
    const fine = (n) => n.classList.remove("miss"), bind = (k, p) => {
      const i = el("input", { ...p, value: F[k], oninput: () => {
        F[k] = i.value;
        keep();
        fine(i);
      } });
      return i;
    };
    const name = bind("name", { maxLength: 60, autocomplete: "off", placeholder: "Ama's Kitchen" }), phone = bind("phone", { type: "tel", autocomplete: "off" }), place = bind("place", { maxLength: 80, autocomplete: "off", placeholder: "Winneba Junction" }), hint = bind("hint", { maxLength: 200, autocomplete: "off", placeholder: "Blue container beside the filling station" }), other = bind("cat", { maxLength: 30, autocomplete: "off", placeholder: "Shoes, flowers, car parts" }), cats = el("div", { class: "chipsrow", role: "group", "aria-label": "What they sell" }), otherBox = el("label", {}, "What do they sell?", other), spot = el("div"), logo = el("div"), photo = el("div");
    const drawCats = () => {
      fine(cats);
      otherBox.hidden = !typed;
      cats.replaceChildren(...[...SELLS, ["Other", "store"]].map(([c, i]) => el("button", { type: "button", "aria-pressed": String(c === "Other" ? typed : !typed && F.cat === c), onclick: () => {
        if (c === "Other") {
          if (!typed) F.cat = other.value = "";
          typed = true;
        } else {
          typed = false;
          F.cat = c;
        }
        keep();
        drawCats();
        if (typed) other.focus();
      } }, ic(i), c)));
    };
    const drawSpot = () => {
      const has = F.lat != null;
      spot.replaceChildren(el("div", { class: "doc" + (has ? " has" : "") }, el("div", { class: "dpic" }, ic("map-pin")), el("div", { class: "grow" }, el("b", {}, "Exact place"), el("span", { class: "hint" }, has ? "Pin set at " + F.lat.toFixed(5) + ", " + F.lng.toFixed(5) : "Put the pin on the shop's door. It is most exact when you stand at the shop."), el("div", { class: "row" }, el("button", { type: "button", onclick: async () => {
        const p = await pickPlace("shop", has ? { lat: F.lat, lng: F.lng } : null);
        if (!p) return;
        F.lat = p.lat;
        F.lng = p.lng;
        if (!F.place.trim() && !/^Pin in /.test(p.place)) {
          F.place = place.value = p.place.slice(0, 80);
          fine(place);
        }
        keep();
        drawSpot();
      } }, ic("map"), has ? "Move the pin" : "Set the place"), has && el("a", { class: "btn quiet", target: "_blank", rel: "noopener", href: "https://www.google.com/maps/search/?api=1&query=" + F.lat + "," + F.lng }, "Check on Google Maps")))));
    };
    const send = async (k, src) => {
      const p = k + "-" + crypto.randomUUID() + ".jpg";
      let r;
      try {
        r = await fetch(docUrl("vendors/" + p), { method: "POST", headers: { ...await docHead(), "Content-Type": "image/jpeg", "cache-control": "max-age=31536000" }, body: await (await fetch(src)).blob() });
      } catch (e) {
        throw new Error("No internet. The picture was not sent. Try again.");
      }
      if (!r.ok) throw new Error("The picture could not be saved. Try again.");
      const was = F[k];
      F[k] = p;
      keep();
      if (was && !(v && v[k] === was)) dropPic(was);
      (k === "logo" ? drawLogo : drawPhoto)();
    };
    const take = async (k, cam) => {
      const f = await takeFile(cam);
      if (!f) return;
      const box = k === "logo" ? logo : photo;
      try {
        const c = await myPic.open(f, 1200);
        if (k === "logo") return myPic.crop(c, { ok: "Use this logo", square: true, use: (s) => send("logo", s) });
        box.append(el("p", { class: "row hint" }, el("span", { class: "spin" }), "Sending the photo…"));
        await send("photo", c.toDataURL("image/jpeg", 0.8));
      } catch (e) {
        (k === "logo" ? drawLogo : drawPhoto)();
        toast(/internet|saved/.test(e.message) ? e.message : "That picture could not be read. Choose another one.", { kind: "bad", icon: "camera" });
      }
    };
    const tile = (box, k, t, tip, btns) => box.replaceChildren(el("div", { class: "doc" + (F[k] ? " has" : "") }, el("div", { class: "dpic" }, F[k] ? shopPic(F[k], t, "fill") : ic(k === "logo" ? "store" : "camera")), el("div", { class: "grow" }, el("b", {}, t), el("span", { class: "hint" }, F[k] ? "Added" : tip), el("div", { class: "row" }, btns))));
    const drawLogo = () => tile(logo, "logo", "Logo", "From the gallery, or a clear photo of their sign.", [el("button", { type: "button", onclick: () => take("logo", "") }, F.logo ? "Change logo" : "Add logo")]);
    const drawPhoto = () => tile(photo, "photo", "Photo of the shop", "From the front, so the rider can recognise it.", [el("button", { type: "button", onclick: () => take("photo", "environment") }, ic("camera"), "Take photo"), el("button", { class: "quiet", type: "button", onclick: () => take("photo", "") }, "Choose a photo")]);
    drawCats();
    drawSpot();
    drawLogo();
    drawPhoto();
    const check = () => {
      const L = [[F.name.trim().length < 2, "the shop name", name], [F.cat.trim().length < 2, "what they sell", typed ? other : cats], [phoneIntl(F.phone).length < 11, "the phone number", phone], [F.lat == null, "the exact place", spot.firstChild], [F.place.trim().length < 2, "the area or landmark", place], [!F.photo, "a photo of the shop", photo.firstChild], [!F.logo, "the logo", logo.firstChild]].filter((x) => x[0]);
      L.forEach((x) => x[2].classList.add("miss"));
      if (L.length) {
        msg.replaceChildren(el("p", { class: "msg" }, "Still missing: " + L.map((x) => x[1]).join(", ") + "."));
        L[0][2].scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
        return;
      }
      msg.replaceChildren();
      const x = { ...F, name: F.name.trim(), cat: F.cat.trim(), place: F.place.trim(), hint: F.hint.trim(), phone: phoneIntl(F.phone) }, m = el("div", { "aria-live": "polite" }), no = el("button", { type: "button", onclick: () => p.close() }, "Go back"), yes = el("button", { class: "primary", type: "button", onclick: async () => {
        if (saving) return;
        saving = yes.disabled = no.disabled = true;
        try {
          await rpc("dl_boss_vendor", { act: "save", d: { id: v ? v.id : null, name: x.name, cat: x.cat, phone: x.phone, place: x.place, hint: x.hint, lat: x.lat, lng: x.lng, logo: x.logo, photo: x.photo } }, true);
          if (v) for (const k of ["logo", "photo"]) if (v[k] !== x[k]) dropPic(v[k]);
          if (!v) store.set("vendor.draft", {});
          p.close();
          d.close();
          toast(v ? x.name + " is saved" : "Customers can now choose " + x.name, { kind: "ok" });
          loadShops();
        } catch (e) {
          m.replaceChildren(el("p", { class: "msg bad" }, e.message));
        }
        saving = yes.disabled = no.disabled = false;
      } }, v ? "Save changes" : "Confirm vendor");
      const p = openDialog("Is this correct?", el("div", { class: "db stack" }, el("p", { class: "hint" }, "This is what customers and riders see."), shopPic(x.photo, "Photo of the shop", "wide"), shopHead(x), x.hint && el("p", {}, x.hint), el("p", {}, "Phone: " + local0(x.phone)), el("a", { class: "btn", target: "_blank", rel: "noopener", href: "https://www.google.com/maps/search/?api=1&query=" + x.lat + "," + x.lng }, ic("map-pin"), "Check the pin on Google Maps"), m), el("div", { class: "foot row fill" }, no, yes), "tall");
    };
    const d = openDialog(v ? "Edit " + v.name : "Add vendor", el("div", { class: "db stack" }, el("label", {}, "Shop name", name), el("h3", {}, "What do they sell?"), cats, otherBox, el("label", {}, "Shop phone", phone, el("span", { class: "hint" }, "Customers and riders see this number. Ask the shop first.")), el("h3", {}, "Where is it?"), spot, el("label", {}, "Area or landmark", place, el("span", { class: "hint" }, "Shown under the shop name.")), el("label", {}, "How does the rider find it? (optional)", hint), el("h3", {}, "Pictures"), photo, logo, msg), el("div", { class: "foot" }, el("button", { class: "primary big1", type: "button", onclick: check }, "Check and confirm")), "tall");
  }
  function checkDriver(r) {
    const o = r.docs, bike = o.vehicle === "bike", ans = {}, again = o.state !== "sent";
    const Q = [["face", "Is this one real person with a clear face?", "Your face photo is not clear. Take a new one in good light, without a hat or sunglasses."], ["licence", "Is this a real licence with the same face and name?", "Your licence photo is not clear, or the name and face are not the same as yours."], ["date", "Does it expire on " + new Date(o.licence_to).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) + "?", "The expiry date on the licence is not the date you typed."], ["plate", "Does the plate read exactly this?", "The number plate in the photo is not " + o.plate + ", or it cannot be read."], ["colour", "Is the " + (bike ? "motorbike" : "car") + " " + o.colour.toLowerCase() + "?", "The colour in the photo is not " + o.colour.toLowerCase() + "."], ["make", "Is it a " + o.make + (bike ? " motorbike" : "") + "?", "The vehicle in the photo is not a " + o.make + "."]];
    const foot = el("div", { class: "foot" }), m = el("div", { "aria-live": "polite" }), send = async (ok2, note) => {
      try {
        let badge = null;
        if (ok2) {
          const im = new Image();
          im.src = await docGet(o.face);
          await im.decode();
          const k = 300 / Math.max(im.naturalWidth, im.naturalHeight), c = el("canvas", { width: im.naturalWidth * k | 0, height: im.naturalHeight * k | 0 });
          c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
          badge = c.toDataURL("image/jpeg", 0.78);
        }
        await rpc("dl_boss_docs", { who: r.id, ok: ok2, seen: o.sent, note: note || null, badge }, true);
        d.close();
        toast(ok2 ? r.state === "pending" ? r.name + " is approved and can deliver now" : "Photos of " + r.name + " are checked" : "Sent to " + r.name, { kind: "ok" });
        P.now();
        return true;
      } catch (e) {
        m.replaceChildren(el("p", { class: "msg bad" }, e.message));
        m.scrollIntoView({ block: "end" });
        fd();
      }
    };
    const askFix = () => {
      const f = el("textarea", { rows: 4, maxLength: 400, value: Q.filter((q2) => ans[q2[0]] === false).map((q2) => q2[2]).join(" ") }), e_ = el("div"), y = openDialog("What should " + r.name.split(" ")[0] + " change?", el("div", { class: "db stack" }, el("label", {}, "Message to the driver", f), el("p", { class: "hint" }, "They see this when they open Dropin, change it and send it again."), e_), el("div", { class: "foot" }, el("button", { class: "primary", type: "button", onclick: async () => {
        if (!f.value.trim()) return e_.replaceChildren(el("p", { class: "msg" }, "Write what has to change."));
        if (await send(false, f.value)) y.close();
        else y.close();
      } }, "Send to driver")));
    };
    const fd = () => {
      const n = Q.filter((q2) => ans[q2[0]] !== void 0).length, bad = Q.some((q2) => ans[q2[0]] === false);
      foot.replaceChildren(...again ? [el("button", { type: "button", onclick: askFix }, "Ask for new photos")] : bad ? [el("button", { class: "primary big1", type: "button", onclick: askFix }, "Ask for a change")] : [el("button", { class: "primary big1", type: "button", disabled: n < Q.length, onclick: (e) => {
        e.currentTarget.disabled = true;
        send(true);
      } }, n < Q.length ? "Answer all " + Q.length + " to approve (" + n + " done)" : r.state === "pending" ? "Approve driver" : "Everything matches")]);
    };
    fd();
    const q = (k) => {
      const x = Q.find((z) => z[0] === k), s = el("div", { class: "seg yn", role: "group", "aria-label": x[1] }), p = () => s.replaceChildren(...[[true, "Yes", "check"], [false, "No", "x"]].map(([v, t, i]) => el("button", { type: "button", "aria-pressed": String(ans[k] === v), class: v ? "" : "no", onclick: () => {
        ans[k] = v;
        p();
        fd();
      } }, ic(i), t)));
      p();
      return again ? null : el("div", { class: "cq" }, el("p", {}, x[1]), s);
    };
    const pic = (p, t) => el("button", { class: "dbig", type: "button", "aria-label": "Open: " + t, onclick: () => openDialog(t, el("div", { class: "db" }, docImg(p, t, "full")), "", "tall") }, docImg(p, t));
    const d = openDialog(again ? r.name : "Compare: " + r.name, el("div", { class: "db stack" }, r.twin && el("p", { class: "msg bad" }, r.twin + " already uses this number plate. Call both before you approve."), el("p", { class: "hint" }, "Sent " + dayTime(o.sent) + ". Tap a photo to make it bigger."), el("section", { class: "cmp" }, pic(o.face, "Face of " + r.name), el("div", { class: "stack" }, el("h3", {}, r.name), el("a", { class: "btn quiet", href: "tel:+" + r.phone }, ic("phone"), local0(r.phone)))), q("face"), el("section", { class: "stack" }, pic(o.licence, "Driver's licence"), el("p", { class: "hint" }, "Name typed: " + r.name + ". Ask DVLA if you doubt the licence.")), q("licence"), q("date"), el("section", { class: "stack" }, pic(o.plate_pic, "Number plate"), el("p", { class: "plate lg" }, o.plate)), q("plate"), el("section", { class: "stack" }, pic(o.car, "Vehicle"), el("p", { style: "font-size:18px" }, el("b", {}, o.colour + " " + o.make), bike ? ", motorbike" : ", car")), q("colour"), q("make"), m), foot, "talk");
  }
  const copy = async (t, b) => {
    try {
      await navigator.clipboard.writeText(t);
      const o = b.textContent;
      b.textContent = "Copied";
      setTimeout(() => b.textContent = o, 1500);
    } catch (e) {
      openDialog("Copy this", el("div", { class: "db" }, el("textarea", { value: t, readOnly: true, rows: 10 })));
    }
  };
  const payText = (s) => [["pickup", s.from_name || "Sender", atPick(s)], ["door", s.name || "Recipient", toPay(s)]].filter((a) => a[2] > 0).map(([e, n, a]) => {
    const p = paidOf(s, e);
    return n + (p ? " paid " + money(+p.amt) + " " + byHow(p.how) + " at " + clock(p.at) : " pays " + money(a) + " " + byHow(howOf(s, e)) + ", not confirmed yet");
  }).join(". ");
  function record(x) {
    const s = x.stop;
    return [(s.kind === "ride" ? "Ride" : "Delivery") + " record, " + when(s.created_at), "Status: " + stateOf(x.state, s.kind) + (s.reason ? " (" + s.reason + ")" : ""), "Sender: " + s.from_name + " +" + s.from_phone, "Pickup: " + s.from_place + " (" + s.from_lat + ", " + s.from_lng + ")", "Recipient: " + s.name + " +" + s.phone, ...(s.via || []).map((v) => "Stop: " + v.place + " (" + v.lat + ", " + v.lng + ")" + (v.skip ? ", skipped" : v.at ? ", " + clock(v.at) + (v.out ? " to " + clock(v.out) : "") : "")), "Drop-off: " + s.place + " (" + s.lat + ", " + s.lng + ")" + (s.moved_m ? ", moved " + s.moved_m + " m by the rider" : ""), "Rider: " + (x.run ? x.run.name + " +" + x.run.phone : "none"), "Package: " + s.item + ", item price " + money(+s.cash) + ", fee " + money(+s.fee) + " for " + (+s.km).toFixed(1) + " km, paid by the " + s.pay_by, "Payment: " + payText(s), ...x.photos.map((p) => PHOTO[p.k] + " photo at " + clock(p.at) + ", " + p.far + " m from the pin [" + p.la.toFixed(5) + ", " + p.lo.toFixed(5) + "]: " + photoUrl(p.id)), s.status === "done" ? s.code_ok ? "The code was correct" : "No correct code was given" : "", "", ...x.msgs.map((m) => new Date(m.at).toLocaleString("en-GB") + "  " + WHO[m.w] + ": " + m.b + (m.la != null ? " [" + m.la.toFixed(5) + ", " + m.lo.toFixed(5) + "]" : ""))].join("\n");
  }
  function openOrder(id) {
    const head = el("div", { class: "stack" }), chat = chatView({ me: "office", send: async (t2) => {
      await rpc("dl_office_act", { stop: id, act: "say", d: { body: t2 } }, true);
      await fill();
      d.querySelector(".db").scrollTop = 1e6;
    } });
    let k = "", t = null, shut = false;
    const d = openDialog("Trip record", el("div", { class: "db" }, head, el("h2", {}, "Messages and updates"), chat.node), "", "talk record");
    d.addEventListener("close", () => {
      shut = true;
      clearTimeout(t);
      if (map) map.line(null, []);
    });
    async function fill() {
      var _a2;
      clearTimeout(t);
      try {
        const x = await rpc("dl_boss_order", { stop: id }, true);
        if (shut || !x) return;
        const s = x.stop;
        chat.set(x.msgs);
        if (map && x.track.length > 1) map.line(x.track.map((p) => ({ lat: p[0], lng: p[1] })), []);
        const n = JSON.stringify([x.state, s.dispute, x.photos.length, s.paid, s.pay_how]);
        if (n !== k) {
          k = n;
          const closed = ["done", "failed", "cancelled"].includes(s.status);
          head.replaceChildren(...[
            el("div", { class: "row nowrap" }, el("b", { class: "grow" }, stateOf(x.state, s.kind) + (s.reason ? ": " + s.reason : "")), el("button", { type: "button", onclick: (e) => copy(record(x), e.target) }, "Copy record")),
            s.dispute === "open" && el("div", { class: "stack", style: "gap:10px" }, el("p", { class: "msg bad" }, el("b", {}, "Problem reported"), el("br"), (((_a2 = x.msgs.filter((m) => /reported a problem/.test(m.b)).pop()) == null ? void 0 : _a2.b) || "").replace(/^.*?problem: /, "")), el("button", { class: "primary big1", type: "button", onclick: () => {
              const f = el("textarea", { placeholder: "Example: Rider returned the package" }), m = el("div"), y = openDialog("Mark as solved", el("div", { class: "db stack" }, el("label", {}, "What did you decide?", f), el("p", { class: "hint" }, "Everyone on this trip will see it. It cannot be changed later."), m), el("div", { class: "foot" }, el("button", { class: "primary", type: "button", onclick: async () => {
                if (!f.value.trim()) return m.replaceChildren(el("p", { class: "msg" }, "Write what you decided."));
                try {
                  await rpc("dl_office_act", { stop: id, act: "settle", d: { body: f.value } }, true);
                  y.close();
                  fill();
                  P.now();
                } catch (e) {
                  m.replaceChildren(el("p", { class: "msg bad" }, e.message));
                }
              } }, "Mark as solved")));
            } }, "Mark as solved")),
            s.dispute === "settled" && el("p", { class: "msg ok" }, "Problem solved"),
            el("div", { class: "route" }, el("p", {}, el("i", { class: "dot a" }), el("span", {}, s.from_place, el("small", {}, s.from_name), el("a", { href: "tel:+" + s.from_phone }, s.kind === "ride" ? "Call passenger" : "Call sender"))), ...(s.via || []).map((v) => el("p", {}, el("i", { class: "dot v" }), el("span", {}, v.place + (v.skip ? " (skipped)" : "")))), el("p", {}, el("i", { class: "dot b" }), el("span", {}, s.place, s.kind !== "ride" && el("small", {}, s.name), s.kind !== "ride" && el("a", { href: "tel:+" + s.phone }, "Call recipient")))),
            el("p", { class: "hint" }, [s.item, money(+s.fee) + " for " + (+s.km).toFixed(1) + " km", +s.wait_fee > 0 && "waiting " + money(+s.wait_fee) + (s.kind === "ride" ? " included" : s.vendor ? " added, paid at the door" : " added, paid by the sender"), s.end_ask === "ended" && "ended early", +s.cash > 0 && "item " + money(+s.cash), x.run && "rider " + x.run.name].filter(Boolean).join(", ")),
            el("p", { class: "hint" }, payText(s)),
            x.photos.length > 0 && el("div", { class: "shots" }, x.photos.map((p) => shot(p, s.name))),
            x.photos.some((p) => p.far > 150) && el("p", { class: "msg" }, "A photo was taken more than 150 m from the pin. Open it to check."),
            !closed && el("button", { class: "quiet danger", type: "button", style: "justify-self:start", onclick: () => {
              const f = el("input", { maxLength: 60, placeholder: "The driver did not end it" }), m = el("div"), y = openDialog("Close this " + (s.kind === "ride" ? "ride" : "delivery") + "?", el("div", { class: "db stack" }, el("p", {}, s.picked_at ? s.kind === "ride" ? "The trip has started. Call the driver or passenger first." : "The rider has the package. Call them first." : "Everyone on it will see your reason."), el("label", {}, "Reason", f), m), el("div", { class: "foot" }, el("button", { type: "button", onclick: () => y.close() }, "Keep it open"), el("button", { class: "primary", type: "button", onclick: async () => {
                if (!f.value.trim()) return m.replaceChildren(el("p", { class: "msg" }, "Write a reason."));
                try {
                  await rpc("dl_office_act", { stop: id, act: "cancel", d: { body: f.value.trim() } }, true);
                  y.close();
                  fill();
                  P.now();
                } catch (e) {
                  m.replaceChildren(el("p", { class: "msg bad" }, e.message));
                }
              } }, "Close it")));
            } }, "Close this " + (s.kind === "ride" ? "ride" : "delivery"))
          ].filter(Boolean));
        }
      } catch (e) {
        if (!k) head.replaceChildren(el("p", { class: "msg bad" }, e.message));
      }
      if (!shut) t = setTimeout(fill, 6e3);
    }
    fill();
  }
  function news() {
    var _a2, _b2;
    for (const o of data.orders) {
      const w = was[o.id];
      if (was.on) {
        if (!w) toast("New request: " + o.from + " to " + o.to, { icon: "package" });
        if (o.dispute === "open" && (!w || w.d !== "open")) popup({ icon: "triangle-alert", kind: "bad", buzz: 1, title: "Problem reported", text: o.from + " to " + o.to, actions: [{ label: "Open the record", primary: true, on: () => openOrder(o.id) }, { label: "Later", quiet: true }] });
      }
      was[o.id] = { d: o.dispute };
    }
    for (const r of data.riders) {
      if (was.on && was[r.id] && was[r.id] !== "pending" && r.ride === "pending") {
        ping();
        toast(r.name + " wants to carry passengers", { icon: "user" });
      }
      if (was.on && !was[r.id] && r.state === "pending") {
        ping();
        toast(r.name + " wants to be a rider", { icon: "user", act: { label: "See", on: () => {
          tab = "riders";
          draw();
        } } });
      }
      if (was.on && was[r.id] && ((_a2 = r.docs) == null ? void 0 : _a2.state) === "sent" && was["d" + r.id] && was["d" + r.id] !== r.docs.sent) {
        ping();
        toast(r.name + " sent new photos", { icon: "camera", act: { label: "See", on: () => {
          tab = "riders";
          draw();
        } } });
      }
      was["d" + r.id] = ((_b2 = r.docs) == null ? void 0 : _b2.sent) || "none";
      was[r.id] = r.ride || 1;
    }
    was.on = 1;
  }
  let P;
  P = poll(async () => {
    if (P && !sh.root.isConnected) return P.end();
    try {
      data = await rpc("dl_boss_load", {}, true);
      if (tab === "live" || !L_ || Date.now() - new Date(L_.now) > 25e3) await loadLive().catch((e) => {
        if (!L_) throw e;
      });
      news();
      draw();
    } catch (e) {
      if (!data) sh.panel.replaceChildren(el("div", { class: "body" }, el("p", { class: "msg bad" }, e.message)));
    }
  }, 6e3);
  map = await makeMap(sh.host, { center: GH });
  map.pad = sh.pad;
  map.areas();
  if (data) draw();
}
begin(office);
