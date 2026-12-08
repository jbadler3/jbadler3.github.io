/* Final prototype (iteration 2): Prototype C floor-aware routing as the base,
   plus product search from A (no reservations or pickup codes) and a simplified tracker from B.
   Location is simulated: "Next step" / "I'm here" moves the user along the route. */
(function () {
  const M = window.MALL, { esc, fmtMin, money, UNIT_M } = window.Mall;
  const P = window.Proto;
  const J = o => esc(JSON.stringify(o));
  const WALK_M_PER_MIN = 72;

  /* ---------- data (final-only additions; shared mall-data.js is untouched) ---------- */
  const ITEMS = Object.assign({}, M.items, {
    shoes: { name: "Running shoes", keywords: ["running shoes", "running shoe", "shoes", "sneakers", "trainers"],
             stock: [{ store: "stride", price: 89.99, qty: 5 }, { store: "sole", price: 95.0, qty: 0 }, { store: "hartwell", price: 79.99, qty: 2 }, { store: "sunny", price: 99.0, qty: 3 }] }
  });
  const PREFS = {
    floors: { label: "Fewer floor changes", short: "Fewer floors", sub: "Groups stops by floor" },
    walk: { label: "Less walking", short: "Less walking", sub: "Shortest distance on foot" },
    elevator: { label: "Elevators only", short: "Elevators only", sub: "Step-free, for strollers and wheelchairs" }
  };
  const PREF_KEYS = ["floors", "walk", "elevator"];

  /* ---------- routing (preference-aware copy of core.js routing) ---------- */
  const loc = id => typeof id === "object" ? id : id === "entrance" ? M.entrance : M.stores.find(s => s.id === id);
  const conns = pref => pref === "elevator" ? M.connectors.filter(c => c.type === "elevator") : M.connectors;
  function leg(a, b, pref) {
    if (a.floor === b.floor) { const m = Math.abs(a.x - b.x) * UNIT_M; return { meters: m, minutes: m / WALK_M_PER_MIN, change: 0, connector: null }; }
    const fl = Math.abs(a.floor - b.floor); let best = null;
    conns(pref).forEach(c => {
      const m = (Math.abs(a.x - c.x) + Math.abs(c.x - b.x)) * UNIT_M, ride = c.type === "escalator" ? 0.75 * fl : 1.0 + 0.25 * fl, min = m / WALK_M_PER_MIN + ride;
      const key = pref === "walk" ? m * 1e3 + min : min;
      if (!best || key < best.key) best = { key, meters: m, minutes: min, change: 1, connector: c, dir: b.floor > a.floor ? "up" : "down", from: a.floor, to: b.floor };
    });
    return best;
  }
  function stats(ids, start, pref) {
    let prev = loc(start); const legs = []; let meters = 0, minutes = 0, changes = 0; const via = [];
    ids.forEach(id => { const L = leg(prev, loc(id), pref); legs.push(L); meters += L.meters; minutes += L.minutes; changes += L.change; if (L.connector && via.indexOf(L.connector.name) < 0) via.push(L.connector.name); prev = loc(id); });
    return { legs, meters, minutes, changes, via };
  }
  function perms(a) { if (a.length <= 1) return [a.slice()]; const out = []; a.forEach((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).forEach(p => out.push([x].concat(p)))); return out; }
  function bestOrder(ids, start, pref) {
    if (ids.length <= 1) return ids.slice();
    const key = r => pref === "walk" ? r.meters * 1e3 + r.minutes : r.changes * 1e6 + r.minutes;
    let best = null, bk = Infinity;
    (ids.length <= 7 ? perms(ids) : [ids.slice()]).forEach(p => { const k = key(stats(p, start, pref)); if (k < bk - 1e-9) { bk = k; best = p; } });
    return best;
  }

  /* ---------- plain-language steps ---------- */
  const heading = (x1, x2) => x2 >= x1 ? "right" : "left";
  function sideWord(store, head) { if (store.side === "mid") return "straight ahead"; return (store.side === "top") === (head === "right") ? "on your left" : "on your right"; }
  function passing(floor, x1, x2, ex) {
    const lo = Math.min(x1, x2) + 4, hi = Math.max(x1, x2) - 4, mid = (x1 + x2) / 2;
    return M.stores.filter(s => s.floor === floor && s.x > lo && s.x < hi && s.cat !== "Restrooms" && ex.indexOf(s.id) < 0).sort((p, q) => Math.abs(p.x - mid) - Math.abs(q.x - mid))[0];
  }
  const nearest = (floor, x, ex) => M.stores.filter(s => s.floor === floor && ex.indexOf(s.id) < 0 && s.cat !== "Restrooms").sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x))[0];
  const meters = (x0, x1) => Math.round(Math.abs(x1 - x0) * UNIT_M / 5) * 5;
  function buildSteps(a, b, pref) {
    const steps = [], ex = [b.id || "", a.id || ""];
    const walkTo = (floor, x0, x1, toStore, conn) => {
      const m = meters(x0, x1), h = heading(x0, x1), p = passing(floor, x0, x1, ex);
      if (toStore) {
        if (m < 5) return { kind: "walk", floor, x0, x1, target: { t: "store", id: b.id }, title: b.name + " is right here", detail: "It is " + sideWord(b, h) + ".", landmark: null };
        return { kind: "walk", floor, x0, x1, target: { t: "store", id: b.id }, title: "Walk " + m + " m to " + b.short, detail: "Head " + h + " along the main hallway" + (p ? ", past " + p.name : "") + ". " + b.name + " will be " + sideWord(b, h) + ".", landmark: p ? p.short : null };
      }
      const near = nearest(floor, conn.x, ex);
      return { kind: "walk", floor, x0, x1, target: { t: "conn", id: conn.id }, title: "Walk " + m + " m to the " + conn.name, detail: "Head " + h + " along the main hallway" + (p ? ", past " + p.name : "") + ". The " + conn.name + " is next to " + near.name + ".", landmark: near.short };
    };
    if (a.floor === b.floor) steps.push(walkTo(a.floor, a.x, b.x, true));
    else {
      const L = leg(a, b, pref), c = L.connector, near = nearest(a.floor, c.x, ex), arrive = nearest(b.floor, c.x, [b.id]);
      if (meters(a.x, c.x) >= 5) steps.push(walkTo(a.floor, a.x, c.x, false, c));
      const multi = Math.abs(b.floor - a.floor) > 1;
      steps.push({ kind: "ride", floor: a.floor, toFloor: b.floor, x0: c.x, x1: c.x, dir: L.dir, target: { t: "conn", id: c.id },
        title: "Take the " + c.name + " " + L.dir + " to Floor " + b.floor,
        detail: "It is next to " + near.name + "." + (multi ? (c.type === "escalator" ? " Stay on for " + Math.abs(b.floor - a.floor) + " floors." : " Press " + b.floor + ".") : "") + " When you step off, you will see " + arrive.name + ".",
        landmark: near.short, arriveLandmark: arrive.short });
      steps.push(walkTo(b.floor, c.x, b.x, true));
    }
    return steps;
  }

  /* ---------- search ---------- */
  function searchItems(q) {
    q = (q || "").toLowerCase().trim(); if (q.length < 2) return [];
    return Object.keys(ITEMS).filter(k => { const it = ITEMS[k]; return it.name.toLowerCase().indexOf(q) >= 0 || it.keywords.some(w => w === q || q.indexOf(w) >= 0 || (q.length >= 3 && w.indexOf(q) >= 0)); });
  }
  function searchPlaces(q) {
    q = (q || "").toLowerCase().trim(); if (q.length < 2) return [];
    return M.stores.filter(s => { const n = s.name.toLowerCase(), c = s.cat.toLowerCase(); return n.indexOf(q) >= 0 || c.indexOf(q) >= 0 || q.indexOf(c) >= 0 || (q.indexOf("food") >= 0 && /food court/i.test(s.name)); });
  }
  const stockOf = (k, st) => ITEMS[k].stock.find(x => x.store === st);
  const stockBadge = q => q === 0 ? '<span class="badge oos">Out of stock</span>' : q <= 2 ? '<span class="badge low">Low stock · ' + q + " left</span>" : '<span class="badge ok">In stock</span>';

  /* ---------- trip helpers ---------- */
  const up = s => s.stops.filter(x => x.status === "up");
  const stop = (s, id) => s.stops.find(x => x.id === id);
  const inTrip = (s, id) => (stop(s, id) || {}).status || null;
  function order(s, pref) {
    pref = pref || s.pref;
    const u = up(s), ids = u.map(x => x.id);
    let head = u.filter(x => x.pin).map(x => x.id);
    if (!head.length && s.phase === "nav" && s.leg && s.leg.pref === pref && ids.indexOf(s.leg.target) >= 0) head = [s.leg.target];
    const rest = ids.filter(id => head.indexOf(id) < 0);
    return head.concat(bestOrder(rest, head.length ? head[head.length - 1] : s.here, pref));
  }
  function syncLeg(s) {
    if (s.phase !== "nav") return;
    const nx = order(s)[0];
    if (!nx) { s.leg = null; return; }
    if (!s.leg || s.leg.target !== nx || s.leg.pref !== s.pref) s.leg = { target: nx, pref: s.pref, steps: buildSteps(s.here, loc(nx), s.pref), i: 0 };
  }
  const hereObj = id => { const l = loc(id); return { id: l.id, floor: l.floor, x: l.x, name: l.name, side: l.side }; };
  const counts = s => ({ n: s.stops.length, done: s.stops.filter(x => x.status === "done").length, skipped: s.stops.filter(x => x.status === "skipped").length, left: up(s).length });
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const changeWord = n => n === 0 ? "No floor changes" : plural(n, "floor change");

  /* undo = restore a snapshot of the trip */
  const KEYS = ["stops", "here", "leg", "phase", "pref"];
  const snap = s => JSON.stringify(KEYS.reduce((o, k) => (o[k] = s[k], o), {}));
  function withUndo(s, msg, mutate, after) {
    const before = snap(s);
    mutate();
    syncLeg(s);
    after ? after() : P.rerender();
    P.toast(msg, "Undo", () => { Object.assign(s, JSON.parse(before)); after ? after(true) : P.rerender(); P.toast("Undone."); });
  }

  /* ---------- small UI pieces ---------- */
  const floorPill = (f, extra) => '<div class="floorpill"><span class="lvl">Floor ' + f + "</span>" + (extra ? '<span class="fx">' + extra + "</span>" : "") + "</div>";
  function dots(s) {
    const ord = order(s), cur = s.phase === "nav" && s.leg ? s.leg.target : null;
    const seq = s.stops.filter(x => x.status === "done").concat(ord.map(id => stop(s, id))).concat(s.stops.filter(x => x.status === "skipped"));
    return '<span class="dots">' + seq.map(x => '<i class="' + (x.status === "done" ? "d" : x.status === "skipped" ? "k" : x.id === cur ? "c" : "") + '"></i>').join("") + "</span>";
  }
  function pstrip(s) { // compact progress indicator (from Prototype B)
    const c = counts(s), o = order(s), nx = s.leg ? loc(s.leg.target) : o.length ? loc(o[0]) : null;
    return '<button class="pstrip" data-go="trip" data-label="Progress strip: open trip">' + dots(s) +
      '<span class="grow"><b>' + c.done + " of " + c.n + " done</b>" + (c.skipped ? " · " + c.skipped + " skipped" : "") + '<br><span class="small">' + (nx ? "Next: " + esc(nx.short) + " · " + plural(c.left, "stop") + " left" : "No stops left") + '</span></span><span class="chev">›</span></button>';
  }
  function routeLine(ord, st, start) {
    let prev = loc(start), h = '<ol class="rline"><li class="start"><span class="pt"></span><span>' + esc(prev.name || "Your location") + ' <span class="fl">F' + prev.floor + "</span></span></li>";
    ord.forEach((id, i) => {
      const L = st.legs[i], b = loc(id);
      if (L.connector) h += '<li class="chg"><span class="pt">' + (L.dir === "up" ? "▲" : "▼") + "</span><span>" + esc(L.connector.name) + " " + L.dir + " to Floor " + L.to + "</span></li>";
      h += '<li><span class="pt n">' + (i + 1) + "</span><span><b>" + esc(b.name) + '</b> <span class="fl">F' + b.floor + "</span></span></li>";
      prev = b;
    });
    return h + "</ol>";
  }
  const statTiles = st => '<div class="tiles"><div class="tile"><b>' + fmtMin(st.minutes) + '</b><span>walking time</span></div><div class="tile"><b>' + st.changes + "</b><span>floor change" + (st.changes === 1 ? "" : "s") + '</span></div><div class="tile"><b>' + Math.round(st.meters) + ' m</b><span>distance</span></div></div>';

  /* ---------- floor map: current location + next target highlighted ---------- */
  const SX = x => 20 + x * 3, CY = 124, KY = 105;
  const doorY = s => s.side === "top" ? 88 : s.side === "bottom" ? 142 : CY;
  function wrap(t) { const w = t.split(" "); if (t.length <= 9 || w.length === 1) return [t]; const h = Math.ceil(w.length / 2); return [w.slice(0, h).join(" "), w.slice(h).join(" ")]; }
  function floorMap(floor, o) {
    o = o || {};
    const trip = o.trip || [], tgt = o.target || {}, pref = o.pref;
    let s = '<svg viewBox="0 0 340 228" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,Arial" role="img" aria-label="Map of Floor ' + floor + '">';
    s += '<rect width="340" height="228" fill="#fff"/><rect x="8" y="95" width="324" height="40" rx="6" fill="#eef1f5" stroke="#c7cdd6"/>';
    s += '<text x="12" y="14" font-size="11" font-weight="800" fill="#1f1f1f">FLOOR ' + floor + '</text><text x="328" y="14" font-size="9" fill="#888" text-anchor="end">west ← main hallway → east</text>';
    M.stores.filter(st => st.floor === floor).forEach(st => {
      const isT = tgt.t === "store" && tgt.id === st.id, onTrip = trip.indexOf(st.id) >= 0, x = SX(st.x) - 24, y = st.side === "top" ? 22 : 142;
      const fill = isT ? "#2563eb" : onTrip ? "#dbe7fd" : "#fafafa", stroke = isT || onTrip ? "#2563eb" : "#b5b5b5", tc = isT ? "#fff" : onTrip ? "#1e4fc2" : "#555";
      s += '<rect x="' + x + '" y="' + y + '" width="48" height="66" rx="5" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + (isT ? 2.5 : onTrip ? 1.8 : 1) + '"/>';
      const ln = wrap(st.short); ln.forEach((t, i) => { s += '<text x="' + SX(st.x) + '" y="' + (y + 32 + i * 11 - (ln.length - 1) * 5) + '" font-size="8" font-weight="' + (isT ? 700 : 500) + '" text-anchor="middle" fill="' + tc + '">' + esc(t) + "</text>"; });
    });
    M.connectors.forEach(c => {
      const isT = tgt.t === "conn" && tgt.id === c.id, dim = pref === "elevator" && c.type !== "elevator";
      s += '<rect x="' + (SX(c.x) - 10) + '" y="' + (KY - 9) + '" width="20" height="18" rx="4" fill="' + (isT ? "#2563eb" : "#fff") + '" stroke="' + (isT ? "#2563eb" : "#555") + '" stroke-dasharray="' + (c.type === "elevator" || isT ? "0" : "3 2") + '" opacity="' + (dim ? 0.35 : 1) + '"/>';
      s += '<text x="' + SX(c.x) + '" y="' + (KY + 3) + '" font-size="8" text-anchor="middle" font-weight="800" fill="' + (isT ? "#fff" : "#333") + '" opacity="' + (dim ? 0.35 : 1) + '">' + (c.type === "elevator" ? "ELEV" : c.id === "escA" ? "ESC A" : "ESC B").replace("ESC ", "E") + "</text>";
    });
    if (floor === 1) s += '<path d="M8 113 L20 124 L8 135" fill="none" stroke="#333" stroke-width="2"/><text x="10" y="152" font-size="8" fill="#333">Entrance</text>';
    if (o.path) {
      const [x0, x1, ty] = o.path, pts = [[SX(x0), CY], [SX(x1), CY]];
      if (ty != null) pts.push([SX(x1), ty]);
      s += '<polyline points="' + pts.map(p => p.join(",")).join(" ") + '" fill="none" stroke="#2563eb" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 7"/>';
    }
    if (tgt.t) {
      const tx = tgt.t === "store" ? SX(loc(tgt.id).x) : SX(M.connectors.find(c => c.id === tgt.id).x), ty = tgt.t === "store" ? doorY(loc(tgt.id)) : KY;
      s += '<circle class="pulse" cx="' + tx + '" cy="' + ty + '" r="11" fill="none" stroke="#2563eb" stroke-width="2.5"/>';
    }
    if (o.you != null) {
      const yx = SX(o.you);
      s += '<circle cx="' + yx + '" cy="' + CY + '" r="9" fill="#2563eb" opacity=".18"/><circle cx="' + yx + '" cy="' + CY + '" r="5.5" fill="#2563eb" stroke="#fff" stroke-width="2.5"/>';
      s += '<text x="' + yx + '" y="' + (CY - 11) + '" font-size="8" font-weight="800" text-anchor="middle" fill="#1f1f1f">YOU</text>';
    }
    return '<div class="map">' + s + "</svg></div>";
  }

  /* ---------- screens ---------- */
  const helpBtn = '<button class="btn sm ghost" data-go="help" data-label="Help (header)" aria-label="Help">?</button>';
  function searchBox(q, ph) {
    return '<div class="search"><input id="q" type="search" value="' + esc(q || "") + '" placeholder="' + (ph || "Search a product or store") + '" data-enter="search" data-label="Search box" autocomplete="off" aria-label="Search"><button class="btn primary" data-action="search" data-label="Search button">Search</button></div>';
  }
  const CHIPS = [["phone charger", "Phone charger"], ["running shoes", "Running shoes"], ["sunscreen", "Sunscreen"], ["restrooms", "Restrooms"], ["food", "Food court"]];
  const chips = () => '<div class="chips">' + CHIPS.map(c => '<button class="chip" data-action="chip" data-arg="' + c[0] + '" data-label="Suggestion: ' + c[1] + '">' + c[1] + "</button>").join("") + "</div>";

  const screens = {
    home(s, p) {
      const nav = s.phase === "nav", c = counts(s), here = s.here;
      let trip = "";
      if (nav) trip = '<h2>Trip in progress</h2>' + pstrip(s) + '<button class="btn block" data-action="resume" data-label="Back to directions (home)">Back to directions</button>';
      else if (s.stops.length) trip = "<h2>Your trip</h2>" + '<button class="card li tripcard" data-go="route" data-label="Your trip card"><div class="grow"><div class="t">' + plural(c.n, "stop") + " planned</div><div class=\"s\">" + esc(s.stops.map(x => loc(x.id).short).join(", ")) + '</div></div><span class="chev">›</span></button>';
      return {
        title: nav ? "Add a stop" : "Riverside Commons", right: nav ? "" : helpBtn,
        body: '<div class="here"><span class="youdot"></span><span>You are at <b>' + esc(here.name || "your location") + "</b></span>" + '<span class="badge fill">Floor ' + here.floor + "</span></div>" +
          '<p class="big">' + (nav ? "What else do you need?" : "What are you looking for?") + "</p>" +
          searchBox(s.q) + chips() +
          '<button class="btn ghost block" data-go="browse" data-label="Browse all stores">Browse all stores by floor</button>' + trip,
        foot: !nav && s.stops.length ? "<button class=\"btn primary\" data-go=\"route\" data-label=\"View route\">View route (" + plural(c.n, "stop") + ")</button>" : ""
      };
    },
    results(s, p) {
      const items = searchItems(p.q), places = searchPlaces(p.q), from = s.here;
      let body = searchBox(p.q);
      if (!items.length && !places.length) body += '<div class="empty">Nothing found for \u201c' + esc(p.q) + '\u201d.</div><p class="muted">Try one of these:</p>' + chips();
      items.forEach(k => {
        const it = ITEMS[k], inStock = it.stock.filter(x => x.qty > 0).length;
        const rows = it.stock.slice().sort((a, b) => (a.qty === 0) - (b.qty === 0) || stats([a.store], from, s.pref).minutes - stats([b.store], from, s.pref).minutes).map(x => {
          const st = loc(x.store), L = stats([x.store], from, s.pref);
          return '<button class="li' + (x.qty === 0 ? " off" : "") + '" data-go="store" data-p="' + J({ id: x.store, item: k }) + '" data-label="Result' + (x.qty === 0 ? " (out of stock)" : "") + ": " + esc(st.name) + '"><div class="grow"><div class="t">' + esc(st.name) + '</div><div class="s">Floor ' + st.floor + " · " + fmtMin(L.minutes) + " · " + money(x.price) + "</div></div>" + stockBadge(x.qty) + '<span class="chev">›</span></button>';
        }).join("");
        body += "<h2>" + esc(it.name) + '</h2><p class="muted">' + inStock + " of " + it.stock.length + " stores have it. In-stock stores first, nearest first.</p><div class=\"list\">" + rows + "</div>";
      });
      if (places.length) body += "<h2>Places</h2><div class=\"list\">" + places.map(st => '<button class="li" data-go="store" data-p="' + J({ id: st.id }) + '" data-label="Place: ' + esc(st.name) + '"><div class="grow"><div class="t">' + esc(st.name) + '</div><div class="s">' + esc(st.cat) + " · Floor " + st.floor + " · " + fmtMin(stats([st.id], from, s.pref).minutes) + '</div></div><span class="chev">›</span></button>').join("") + "</div>";
      return { title: "Results", body };
    },
    browse(s) {
      return {
        title: "All stores",
        body: '<p class="muted">Grouped by floor. Tap a store to go there or add it to your trip.</p>' + M.floors.map(f => '<div class="group"><div class="gh">Floor ' + f + "</div>" +
          M.stores.filter(st => st.floor === f).map(st => { const t = inTrip(s, st.id); return '<button class="li" data-go="store" data-p="' + J({ id: st.id }) + '" data-label="Store: ' + esc(st.name) + '"><div class="grow"><div class="t">' + esc(st.name) + '</div><div class="s">' + esc(st.cat) + "</div></div>" + (t === "up" ? '<span class="badge accent">In trip</span>' : t === "done" ? '<span class="badge gray">Visited</span>' : "") + '<span class="chev">›</span></button>'; }).join("") + "</div>").join("")
      };
    },
    store(s, p) {
      const st = loc(p.id), L = stats([p.id], s.here, s.pref), nav = s.phase === "nav", t = inTrip(s, p.id);
      let itemBlock = "", alt = null, oos = false;
      if (p.item) {
        const it = ITEMS[p.item], x = stockOf(p.item, p.id); oos = x.qty === 0;
        if (oos) alt = it.stock.filter(y => y.qty > 0).sort((a, b) => stats([a.store], s.here, s.pref).minutes - stats([b.store], s.here, s.pref).minutes)[0];
        itemBlock = '<div class="card"><div class="kv"><span>' + esc(it.name) + "</span>" + stockBadge(x.qty) + '</div><div class="kv"><span>Price</span><b>' + money(x.price) + "</b></div></div>" +
          (oos ? '<div class="warn" role="alert"><b>Out of stock here.</b> ' + esc(st.name) + " has no " + esc(it.name.toLowerCase()) + " right now." + (alt ? " <b>" + esc(loc(alt.store).name) + "</b> has it in stock (Floor " + loc(alt.store).floor + ", " + fmtMin(stats([alt.store], s.here, s.pref).minutes) + ")." : "") +
            (alt ? '<button class="btn primary block" data-go="store" data-p="' + J({ id: alt.store, item: p.item }) + '" data-label="Show in-stock store instead">Show ' + esc(loc(alt.store).short) + " instead</button>" : "") + "</div>" : "");
      }
      const add = t === "up" ? '<button class="btn ghost" disabled>✓ In your trip</button>' : '<button class="btn ' + (oos ? "ghost" : "") + '" data-action="add" data-arg="' + p.id + "|" + (p.item || "") + '" data-label="Add to trip: ' + esc(st.name) + '">' + (t === "skipped" ? "Restore to trip" : "+ Add to trip") + "</button>";
      const go = '<button class="btn ' + (oos ? "ghost" : "primary") + '" data-action="gonow" data-arg="' + p.id + "|" + (p.item || "") + '" data-label="' + (nav ? "Go here next: " : "Go now: ") + esc(st.name) + '">' + (oos ? "Go anyway" : nav ? "Go here next" : "Go now") + "</button>";
      return {
        title: st.short,
        body: '<p class="big">' + esc(st.name) + '</p><p class="muted">' + esc(st.cat) + "</p>" +
          '<div class="tiles"><div class="tile"><b>Floor ' + st.floor + '</b><span>' + (st.floor === s.here.floor ? "your floor" : "you are on Floor " + s.here.floor) + '</span></div><div class="tile"><b>' + fmtMin(L.minutes) + "</b><span>" + (L.changes ? "via " + esc(L.via[0]) : "same floor") + "</span></div></div>" +
          itemBlock + floorMap(st.floor, { target: { t: "store", id: p.id }, pref: s.pref, you: s.here.floor === st.floor ? s.here.x : null }),
        foot: add + go
      };
    },
    route(s) {
      const ord = order(s), st = stats(ord, s.here, s.pref), oos = s.stops.filter(x => x.status === "up" && x.item && stockOf(x.item, x.id).qty === 0);
      if (!ord.length) return { title: "Your route", body: '<div class="empty">No stops yet.</div><button class="btn primary block" data-action="home">Search for a product or store</button>' };
      return {
        title: ord.length === 1 ? "Route to " + loc(ord[0]).short : "Your route",
        body: "<h2>Route preference</h2>" + '<div class="seg pref" role="radiogroup">' + PREF_KEYS.map(k => '<button class="' + (s.pref === k ? "on" : "") + '" role="radio" aria-checked="' + (s.pref === k) + '" data-action="pref" data-arg="' + k + '" data-label="Preference: ' + PREFS[k].label + '">' + PREFS[k].short + "</button>").join("") + "</div>" +
          '<p class="muted center">' + esc(PREFS[s.pref].sub) + "</p>" +
          '<div class="rcard"><div class="row"><span class="badge fill">Recommended</span><span class="grow"></span><span class="small">' + esc(st.via.length ? "via " + st.via.join(", ") : "no floor change") + "</span></div>" + statTiles(st) + routeLine(ord, st, s.here) + "</div>" +
          (oos.length ? '<div class="warn">' + oos.map(x => "<b>" + esc(loc(x.id).name) + "</b> is out of " + esc(ITEMS[x.item].name.toLowerCase()) + ".").join(" ") + " You may want to remove it.</div>" : "") +
          '<button class="btn ghost block" data-go="compare" data-label="Compare routes">Compare routes</button>' +
          "<h2>Stops (" + ord.length + ")</h2>" + '<div class="list">' + ord.map((id, i) => '<div class="li"><div class="num accent">' + (i + 1) + '</div><div class="grow"><div class="t">' + esc(loc(id).name) + '</div><div class="s">Floor ' + loc(id).floor + (stop(s, id).item ? " · " + esc(ITEMS[stop(s, id).item].name) : "") + '</div></div><button class="btn sm ghost" data-action="remove" data-arg="' + id + '" data-label="Remove stop: ' + esc(loc(id).name) + '">Remove</button></div>').join("") + "</div>" +
          '<button class="btn ghost block" data-action="home" data-label="Add another stop">+ Add another stop</button>',
        foot: '<button class="btn primary" data-action="start" data-label="Start navigation">Start navigation</button>'
      };
    },
    compare(s) {
      const opts = PREF_KEYS.map(k => { const o = order(s, k); return { k, o, st: stats(o, s.here, k) }; });
      const sig = x => x.o.join() + "|" + x.st.via.join();
      return {
        title: "Compare routes",
        body: '<p class="muted">Same stops, three ways to get there. Pick the one that suits you.</p>' + opts.map(x => {
          const same = opts.find(y => y !== x && sig(y) === sig(x) && PREF_KEYS.indexOf(y.k) < PREF_KEYS.indexOf(x.k));
          return '<div class="rcard ' + (x.k === s.pref ? "sel" : "") + '"><div class="row"><b class="grow">' + PREFS[x.k].label + "</b>" + (x.k === s.pref ? '<span class="badge fill">Current</span>' : "") + '</div><div class="small muted">' + esc(PREFS[x.k].sub) + "</div>" + statTiles(x.st) +
            '<div class="small">' + (x.st.via.length ? "Uses " + esc(x.st.via.join(", ")) : "No floor change") + " · Order: " + x.o.map(id => esc(loc(id).short)).join(" → ") + "</div>" +
            (same ? '<div class="small muted">Same route as ' + PREFS[same.k].label.toLowerCase() + ".</div>" : "") +
            (x.k === s.pref ? "" : '<button class="btn block" data-action="usepref" data-arg="' + x.k + '" data-label="Use route: ' + PREFS[x.k].label + '">Use this route</button>') + "</div>";
        }).join("")
      };
    },
    nav(s) {
      syncLeg(s);
      if (!s.leg) return screens.done(s);
      const L = s.leg, stp = L.steps[L.i], last = L.i === L.steps.length - 1, tgt = loc(L.target), nxt = L.steps[L.i + 1];
      const ride = stp.kind === "ride";
      const card = '<div class="next ' + (ride ? "ride" : "") + '"><div class="nk">Step ' + (L.i + 1) + " of " + L.steps.length + " to " + esc(tgt.short) + "</div>" +
        (ride ? '<div class="fchange"><span class="badge">Floor ' + stp.floor + '</span><span class="arrow">' + (stp.dir === "up" ? "▲" : "▼") + '</span><span class="badge fill">Floor ' + stp.toFloor + "</span></div>" : "") +
        '<div class="nt">' + esc(stp.title) + '</div><div class="nd">' + esc(stp.detail) + "</div>" +
        (stp.landmark ? '<div class="lm">Look for: <b>' + esc(stp.landmark) + "</b>" + (stp.arriveLandmark ? " · On Floor " + stp.toFloor + ": <b>" + esc(stp.arriveLandmark) + "</b>" : "") + "</div>" : "") + "</div>";
      const trip = order(s);
      return {
        title: "To " + tgt.short, noBack: true,
        right: '<button class="btn sm ghost" data-go="trip" data-label="Trip (header)">Trip</button>',
        body: pstrip(s) + floorPill(stp.floor, ride ? "change to Floor " + stp.toFloor : (stp.floor === tgt.floor ? "same floor as " + esc(tgt.short) : "")) + card +
          floorMap(stp.floor, { you: stp.x0, target: { t: stp.target.t, id: stp.target.id }, path: [stp.x0, stp.x1, stp.target.t === "store" ? doorY(tgt) : null], trip, pref: s.pref }) +
          (nxt ? '<p class="small muted">Then: ' + esc(nxt.title) + "</p>" : "") +
          '<div class="qa"><button class="btn sm ghost" data-action="addstop" data-label="Add stop (nav)">+ Add stop</button><button class="btn sm ghost" data-action="skip" data-arg="' + L.target + '" data-label="Skip this stop: ' + esc(tgt.name) + '">Skip this stop</button><button class="btn sm ghost" data-go="route-nav" data-label="Route options (nav)">Route options</button></div>',
        foot: last ? '<button class="btn primary" data-action="arrive" data-label="I\'m here">I\'m at ' + esc(tgt.short) + " ✓</button>"
          : '<button class="btn primary" data-action="next" data-label="Next step">' + (ride ? "I'm on Floor " + stp.toFloor + " ›" : "Next step ›") + "</button>"
      };
    },
    "route-nav"(s) {
      const ord = order(s), st = stats(ord, s.here, s.pref);
      return {
        title: "Route options",
        body: "<h2>Route preference</h2>" + '<div class="seg pref" role="radiogroup">' + PREF_KEYS.map(k => '<button class="' + (s.pref === k ? "on" : "") + '" role="radio" aria-checked="' + (s.pref === k) + '" data-action="pref" data-arg="' + k + '" data-label="Preference: ' + PREFS[k].label + '">' + PREFS[k].short + "</button>").join("") + "</div>" +
          '<p class="muted center">' + esc(PREFS[s.pref].sub) + '</p><div class="rcard"><div class="row"><span class="badge fill">From here</span></div>' + statTiles(st) + routeLine(ord, st, s.here) + "</div>" +
          '<button class="btn ghost block" data-go="compare" data-label="Compare routes">Compare routes</button>',
        foot: '<button class="btn primary" data-action="resume" data-label="Back to directions">Back to directions</button>'
      };
    },
    arrived(s, p) {
      const st = loc(p.id), c = counts(s), x = stop(s, p.id), nx = order(s)[0];
      return {
        title: "Arrived", noBack: true,
        body: '<div class="hero"><div class="icon">✓</div><p class="big">You are at ' + esc(st.name) + '</p><p class="muted">Floor ' + st.floor + " · stop marked done</p></div>" + pstrip(s) +
          (x && x.item ? '<div class="card"><div class="kv"><span>Pick up</span><b>' + esc(ITEMS[x.item].name) + "</b></div><div class=\"kv\"><span>Stock</span>" + stockBadge(stockOf(x.item, p.id).qty) + "</div></div>" : "") +
          (nx ? '<div class="card accent"><div class="muted">Up next</div><p class="big" style="font-size:19px">' + esc(loc(nx).name) + '</p><div class="small">Floor ' + loc(nx).floor + " · " + fmtMin(stats([nx], s.here, s.pref).minutes) + "</div></div>" : "") +
          '<button class="link" data-action="undoarrive" data-arg="' + p.id + '" data-label="Not done yet (undo arrival)">Not done here yet? Undo</button>',
        foot: nx ? '<button class="btn ghost" data-action="addstop" data-label="Add stop (arrived)">+ Add stop</button><button class="btn primary" data-action="resume" data-label="Go to next stop">Next: ' + esc(loc(nx).short) + " ›</button>"
          : '<button class="btn primary" data-action="finish" data-label="Finish trip">Finish trip</button>'
      };
    },
    trip(s) {
      const ord = order(s), c = counts(s), pct = c.n ? Math.round(c.done / c.n * 100) : 0, cur = s.leg ? s.leg.target : null;
      const done = s.stops.filter(x => x.status === "done"), sk = s.stops.filter(x => x.status === "skipped");
      const row = (id, i) => '<div class="li"><div class="num ' + (id === cur ? "accent" : "") + '">' + (i + 1) + '</div><div class="grow"><div class="t">' + esc(loc(id).name) + '</div><div class="s">Floor ' + loc(id).floor + (id === cur ? " · heading here now" : "") + "</div></div>" +
        '<button class="btn sm ghost" data-action="markdone" data-arg="' + id + '" data-label="Mark done: ' + esc(loc(id).name) + '">Done</button><button class="btn sm ghost" data-action="skip" data-arg="' + id + '" data-label="Skip: ' + esc(loc(id).name) + '">Skip</button></div>';
      return {
        title: "Your trip",
        body: '<div class="row"><b class="grow">' + c.done + " of " + c.n + " done" + (c.skipped ? " · " + c.skipped + " skipped" : "") + '</b><span class="small">' + plural(c.left, "stop") + " left · about " + (c.left ? fmtMin(stats(ord, s.here, s.pref).minutes) : "0 min") + "</span></div>" +
          '<div class="progress" style="margin:6px 0 4px"><div style="width:' + pct + '%"></div></div>' +
          "<h2>Up next</h2>" + (ord.length ? '<div class="list">' + ord.map(row).join("") + "</div>" : '<div class="empty">No stops left.</div>') +
          '<button class="btn ghost block" data-action="addstop" data-label="Add stop (trip)">+ Add a stop</button>' +
          (sk.length ? '<h2>Skipped (' + sk.length + ')</h2><div class="list">' + sk.map(x => '<div class="li off"><div class="grow"><div class="t">' + esc(loc(x.id).name) + '</div><div class="s">Floor ' + loc(x.id).floor + ' · skipped</div></div><button class="btn sm" data-action="restore" data-arg="' + x.id + '" data-label="Restore: ' + esc(loc(x.id).name) + '">Restore</button></div>').join("") + "</div>" : "") +
          (done.length ? "<h2>Done (" + done.length + ')</h2><div class="list">' + done.map(x => '<div class="li"><span class="check on">✓</span><div class="grow"><div class="t">' + esc(loc(x.id).name) + '</div></div><button class="btn sm ghost" data-action="undone" data-arg="' + x.id + '" data-label="Not done: ' + esc(loc(x.id).name) + '">Not done</button></div>').join("") + "</div>" : ""),
        foot: ord.length ? '<button class="btn primary" data-action="resume" data-label="Back to directions">Back to directions</button>' : '<button class="btn primary" data-action="finish" data-label="Finish trip">Finish trip</button>'
      };
    },
    done(s) {
      const done = s.stops.filter(x => x.status === "done"), sk = s.stops.filter(x => x.status === "skipped");
      const st = stats(done.map(x => x.id), "entrance", s.pref);
      return {
        title: "Trip complete", noBack: true,
        body: '<div class="hero"><div class="icon">✓</div><p class="big">' + (done.length ? "You visited " + plural(done.length, "stop") : "Trip ended") + '</p><p class="muted">' + changeWord(st.changes) + " · about " + fmtMin(st.minutes) + " walking</p><p class=\"small center\">Route: " + PREFS[s.pref].label + "</p></div>" +
          (done.length ? '<div class="list">' + done.map(x => '<div class="li"><span class="check on">✓</span><div class="grow"><div class="t">' + esc(loc(x.id).name) + '</div><div class="s">Floor ' + loc(x.id).floor + "</div></div></div>").join("") + "</div>" : "") +
          (sk.length ? "<h2>Skipped (" + sk.length + ')</h2><div class="list">' + sk.map(x => '<div class="li off"><div class="grow"><div class="t">' + esc(loc(x.id).name) + '</div></div><button class="btn sm" data-action="restore" data-arg="' + x.id + '" data-label="Restore: ' + esc(loc(x.id).name) + '">Restore and go</button></div>').join("") + "</div>" : ""),
        foot: '<button class="btn primary" data-action="newtrip" data-label="Start a new trip">Start a new trip</button>'
      };
    },
    help() {
      return {
        title: "How it works",
        body: '<ol class="steps"><li><b>Search</b> for a product or a store. We show which stores have the product in stock.</li><li><b>Go now</b> to one place, or <b>Add to trip</b> to build a multi-stop trip.</li><li>We recommend <b>one route</b>. Change the preference (fewer floor changes, less walking, elevators only) or tap <b>Compare routes</b>.</li><li>Follow <b>one step at a time</b>. Tap <b>Next step</b> as you walk. (This prototype simulates your location.)</li><li><b>Add</b>, <b>skip</b>, or <b>restore</b> stops at any time. Every change can be undone.</li></ol>' +
          '<p class="muted">Riverside Commons is a fictional mall: 3 floors, 17 places, 2 escalators, 1 elevator.</p>',
        foot: '<button class="btn primary" data-action="pop" data-label="Got it (close help)">Got it</button>'
      };
    }
  };

  /* ---------- actions ---------- */
  function split(v) { const a = String(v).split("|"); return { id: a[0], item: a[1] || null }; }
  function addStop(s, id, item, pin) {
    const ex = stop(s, id);
    if (pin) s.stops.forEach(x => x.pin = false);
    if (ex) { ex.status = "up"; if (item) ex.item = item; if (pin) ex.pin = true; }
    else s.stops.push({ id, status: "up", item: item || null, pin: !!pin });
  }
  function toNav(s) { syncLeg(s); if (s.leg) P.root("nav"); else P.root("done"); }
  const actions = {
    search(s) { const q = (document.getElementById("q").value || "").trim(); if (!q) return; s.q = q; P.go("results", { q }); },
    chip(s, v) { s.q = v; P.go("results", { q: v }); },
    home(s) { P.go("home"); },
    resume(s) { toNav(s); },
    addstop(s) { P.go("home"); },
    add(s, v) {
      const { id, item } = split(v), name = loc(id).short, nav = s.phase === "nav";
      withUndo(s, "Added " + name + " to your trip", () => addStop(s, id, item, false), undone => {
        if (nav) { if (!undone) P.root("nav"); else P.root("nav"); } else P.rerender();
      });
    },
    gonow(s, v) {
      const { id, item } = split(v), name = loc(id).short;
      if (s.phase === "nav") { withUndo(s, "Going to " + name + " next", () => addStop(s, id, item, true), () => P.root("nav")); return; }
      addStop(s, id, item, true);
      P.go("route");
    },
    remove(s, v) { const name = loc(v).short; withUndo(s, "Removed " + name, () => { s.stops = s.stops.filter(x => x.id !== v); }); },
    pref(s, v) { if (s.pref === v) return; const before = s.pref; s.pref = v; syncLeg(s); P.rerender(); P.toast(PREFS[v].label + ": " + fmtMin(stats(order(s), s.here, v).minutes) + ", " + changeWord(stats(order(s), s.here, v).changes).toLowerCase() + ".", "Undo", () => { s.pref = before; syncLeg(s); P.rerender(); }); },
    usepref(s, v) { s.pref = v; syncLeg(s); actions.pop(); P.toast("Using " + PREFS[v].label.toLowerCase() + " route."); },
    pop() { if (P.stack.length) { P.cur = P.stack.pop(); P.render(); } },
    start(s) {
      s.phase = "nav"; s.leg = null; toNav(s);
    },
    next(s) {
      const L = s.leg, stp = L.steps[L.i];
      s.here = { id: null, floor: stp.toFloor || stp.floor, x: stp.x1, name: stp.kind === "ride" ? "the " + M.connectors.find(c => c.id === stp.target.id).name + ", Floor " + stp.toFloor : "the main hallway" };
      L.i++; P.rerender();
    },
    arrive(s) {
      const id = s.leg.target, before = snap(s);
      const x = stop(s, id); x.status = "done"; x.pin = false; x.doneAt = Date.now();
      s.stops = s.stops.filter(y => y !== x); const lastDone = s.stops.map(y => y.status).lastIndexOf("done"); s.stops.splice(lastDone + 1, 0, x);
      s.here = hereObj(id); s.leg = null; s.lastArrival = before;
      P.root("arrived", { id });
    },
    undoarrive(s) { if (s.lastArrival) { Object.assign(s, JSON.parse(s.lastArrival)); s.lastArrival = null; P.root("nav"); P.toast("Undone. Back to directions."); } },
    markdone(s, v) {
      const name = loc(v).short;
      withUndo(s, name + " marked done", () => { const x = stop(s, v); x.status = "done"; x.pin = false; s.stops = s.stops.filter(y => y !== x); const ld = s.stops.map(y => y.status).lastIndexOf("done"); s.stops.splice(ld + 1, 0, x); });
    },
    undone(s, v) { const name = loc(v).short; withUndo(s, name + " moved back to Up next", () => { stop(s, v).status = "up"; }); },
    skip(s, v) {
      const name = loc(v).short, onNav = P.cur.id === "nav";
      withUndo(s, "Skipped " + name + ". It is in Skipped on your trip.", () => { const x = stop(s, v); x.status = "skipped"; x.pin = false; },
        () => { if (!up(s).length && s.phase === "nav") P.root("done"); else if (onNav) P.root("nav"); else P.rerender(); });
    },
    restore(s, v) {
      const name = loc(v).short, fromDone = P.cur.id === "done";
      withUndo(s, "Restored " + name + " to your trip", () => { stop(s, v).status = "up"; if (s.phase === "done") s.phase = "nav"; },
        undone => { if (fromDone && !undone) toNav(s); else if (fromDone && undone) P.root("done"); else P.rerender(); });
    },
    finish(s) { s.phase = "done"; s.leg = null; P.root("done"); },
    newtrip() { P.restart(); }
  };

  /* ---------- facilitator tasks for the final evaluation (Appendix G script) ---------- */
  const fresh = () => ({ stops: [], pref: "floors", phase: "plan", here: hereObj("entrance"), leg: null, q: "" });
  /* The three stops used by tasks 2 to 5 of the final evaluation (Section 12.2 and Appendix G). */
  const T_STOPS = ["care", "bean", "thread"];
  const catOf = id => (loc(id) || {}).cat;
  const isCoffee = id => /coffee/i.test((loc(id) || {}).name || "");
  const hasTripStops = s => { const ids = s.stops.map(x => x.id); return ids.some(id => catOf(id) === "Pharmacy") && ids.some(isCoffee) && ids.some(id => catOf(id) === "Clothing"); };
  const tripUp = s => hasTripStops({ stops: s.stops.filter(x => x.status === "up") });
  const chargerOK = id => { const x = stockOf("charger", id); return !!x && x.qty > 0; };
  const coffeeStop = s => s.stops.find(x => isCoffee(x.id));
  const setTrip = s => { s.stops = T_STOPS.map(id => ({ id, status: "up", item: null, pin: false })); s.pref = "floors"; };
  const presets = {
    skiptrip(s) {
      s.stops = [{ id: "bean", status: "up", item: null, pin: false }, { id: "books", status: "up", item: null, pin: false }, { id: "sunny", status: "up", item: null, pin: false }];
      s.phase = "nav"; toNav(s);
    },
    planned(s) { setTrip(s); P.go("route"); },          // task 3: trip planned, on the route screen
    plannedStart(s) { setTrip(s); P.go("route"); },     // task 4: same, participant starts the trip
    navTrip(s) { setTrip(s); s.phase = "nav"; toNav(s); } // task 5: trip in progress
  };

  /* answer keys for the verbal tasks, computed from the mall data */
  function key3() {
    const from = M.entrance, o = k => { const ord = bestOrder(T_STOPS, from, k); return { ord, st: stats(ord, from, k) }; };
    const all = PREF_KEYS.map(k => Object.assign({ k }, o(k))), w = all.find(x => x.k === "walk");
    return "Answer key: Less walking, " + Math.round(w.st.meters) + " m, " + changeWord(w.st.changes).toLowerCase() + " (" + all.map(x => PREFS[x.k].short + " " + Math.round(x.st.meters) + " m / " + x.st.changes).join(", ") + ").";
  }
  function key4() {
    const ord = bestOrder(T_STOPS, M.entrance, "floors"), st = stats(ord, M.entrance, "floors"), L = st.legs.find(x => x.connector);
    return "Answer key (Fewer floor changes): " + (L ? L.connector.name + " " + L.dir + " to Floor " + L.to + ", after " + loc(ord[st.legs.indexOf(L) - 1] || "entrance").name : "no floor change") + ". Order: " + ord.map(id => loc(id).short).join(" \u2192 ") + ".";
  }
  const S = () => P.state, cur = () => (P.cur || {}).id;
  const tasks = [
    { id: "T1", label: "Find a store that has a phone charger in stock and start directions to it.",
      hint: "Starts on Home. Auto-detected when navigation starts to Volt Electronics, Tech Hub, or Hartwell (CarePlus is out of stock). Then ask: \u201cHow easy was this, from 1 to 7?\u201d",
      watch(a, m) { const s = S(), c = P.cur || {}; if (c.id === "results" && /charg|usb|phone/i.test((c.params || {}).q || "")) m("charger results shown"); if (c.id === "store" && c.params && c.params.item === "charger" && !chargerOK(c.params.id)) m("viewed out-of-stock store"); if (s.phase === "plan" && s.stops.some(x => x.status === "up" && chargerOK(x.id)) && cur() === "route") m("route to charger store shown"); },
      check() { const s = S(); return s.phase === "nav" && s.leg && chargerOK(s.leg.target) ? "Directions started to " + loc(s.leg.target).name : ""; } },
    { id: "T2", label: "Go back to the home screen. Plan a trip to a pharmacy, a coffee shop, and a clothing store using the route with the fewest floor changes.",
      hint: "Starts on Home (fresh). Auto-detected when the trip has a pharmacy, a coffee shop, and a clothing store, Fewer floor changes is selected, and the route (or directions) is showing. Fewer floor changes is the default, so note whether they checked it.",
      watch(a, m) { const s = S(); if (cur() === "compare") m("compare opened"); if (s.pref !== "floors") m("preference changed to " + PREFS[s.pref].short); },
      check() { const s = S(); return tripUp(s) && s.pref === "floors" && (cur() === "route" || s.phase === "nav") ? "Trip planned: " + s.stops.filter(x => x.status === "up").map(x => loc(x.id).short).join(", ") + " with Fewer floor changes" : ""; } },
    { id: "T3", label: "Compare the route options and tell me which one walks less and how many floor changes it has.",
      preset: "planned", keepIf: s => s.phase === "plan" && tripUp(s),
      hint: () => "Continues from task 2, or sets up the 3-stop trip on the route screen. Verbal answer: mark the outcome yourself. " + key3(),
      watch(a, m) { if (cur() === "compare") m("compare opened"); } },
    { id: "T4", label: "Start the trip and tell me which escalator or elevator you would take to reach the next floor.",
      preset: "plannedStart", keepIf: s => tripUp(s) && !s.stops.some(x => x.status !== "up"),
      hint: () => "Continues from task 3, or sets up the 3-stop trip on the route screen. Verbal answer: mark the outcome yourself. " + key4(),
      watch(a, m) { const s = S(); if (s.phase === "nav") m("trip started"); if (cur() === "route-nav") m("route options opened"); if (s.leg && s.leg.steps[s.leg.i] && s.leg.steps[s.leg.i].kind === "ride") m("floor change step shown"); } },
    { id: "T5", label: "Skip the coffee shop, then add it back and finish the trip.",
      preset: "navTrip", keepIf: s => s.phase === "nav" && tripUp(s) && !s.stops.some(x => x.status === "done"),
      hint: "Continues from task 4, or starts the 3-stop trip in navigation. Auto-detected when Bean & Leaf was skipped, then restored, and the Trip complete screen shows it done.",
      watch(a, m) { const c = coffeeStop(S()); if (!c) return; if (c.status === "skipped") m("coffee skipped"); if (Fac.hasMilestone("coffee skipped") && c.status !== "skipped") m("coffee restored"); },
      check() { const s = S(), c = coffeeStop(s); return Fac.hasMilestone("coffee restored") && c && c.status === "done" && cur() === "done" ? "Coffee skipped, restored, and trip finished (" + s.stops.filter(x => x.status === "done").length + " stops done)" : ""; } },
    { id: "F0", label: "Free exploration (think aloud)" }
  ];
  Fac.init({ proto: "F", name: "Final prototype: Mall Navigation", tasks, autoAdvance: true,
    ratings: [{ k: "seq_ease", label: "How easy was this, from 1 to 7? (1 = very difficult, 7 = very easy)" }],
    finalQuestions: [{ k: "easiest", q: "1. What was easiest?" }, { k: "confusing", q: "2. What was confusing?" }, { k: "would_use", q: "3. Would you use this at a mall, and why?" }],
    onTaskStart: (t, reset, force) => {
      if (!force && t && t.keepIf && P.state && t.keepIf(P.state)) return; // continue from the previous task
      P.restart(); if (t && t.preset) P.applyPreset(t.preset);
    } });
  P.init({ tag: "Final prototype", home: "home", initState: fresh, screens, actions, presets });
  window.FinalProto = { ITEMS, order, stats, buildSteps, syncLeg };
})();
