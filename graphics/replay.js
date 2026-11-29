// Incident replay: map, rail, timeline and keyboard wiring. Pure logic lives in replay-core.js (RC).
(function () {
  const S = window.SCN, $ = (id) => document.getElementById(id);
  const P = (t) => (typeof t === 'number' ? t : Date.parse(t));
  const C = { cab: '#38bdf8', gas: '#f59e0b', flag: '#ef4444', kin: '#a78bfa', inc: '#facc15', grey: '#6b7280', bg: '#0e0e10', l: ['#34d399', '#facc15', '#fb923c', '#ef4444'] };
  const km = (a, b) => L.latLng(a).distanceTo(L.latLng(b)) / 1000;

  // ---------- map + static layers ----------
  const map = L.map('map', { zoomControl: false, zoomSnap: 0.25, keyboard: false, attributionControl: true });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 16,
    attribution: 'Basemap © Esri · cables: TeleGeography · pipelines: EMODnet · track reconstructed from public reports',
  }).addTo(map);
  const layer = () => L.layerGroup().addTo(map);
  const base = layer(), buoyLayer = layer(), bgLayer = layer(), overlay = layer(), trackLayer = layer(), shipLayer = layer();

  const lines = (f) => (f.t === 'LineString' ? [f.g] : f.g).map((line) => line.map((p) => [p[1], p[0]]));
  D.pip.forEach((f) => L.polyline(lines(f), { color: C.gas, weight: 2, opacity: 0.3, interactive: false }).addTo(base)); // context, kept quiet
  D.cab.forEach((f) => L.polyline(lines(f), { color: C.cab, weight: 2, opacity: 0.3, interactive: false }).addTo(base));
  L.polyline(S.cables.bcs, { color: C.cab, weight: 5, interactive: false }).addTo(base);
  L.polyline(S.cables.clion, { color: C.cab, weight: 5, interactive: false }).addTo(base);

  function label(title, sub, cls, anchor) {
    return L.divIcon({ className: `mlbl ${cls || ''}`, html: `${title}${sub ? `<small>${sub}</small>` : ''}`, iconSize: null, iconAnchor: anchor || [-14, 10] });
  }
  const pin = (at, icon, layerTo) => L.marker(at, { icon, interactive: false, keyboard: false }).addTo(layerTo || overlay);
  const bcsName = pin(S.cables.bcs[Math.round((S.cables.bcs.length - 1) * 0.25)], label('BCS East-West Interlink', 'Lithuania–Gotland', '', [-10, 34]), base);
  const clionLbl = S.cables.clion.reduce((m, p) => (Math.abs(p[1] - 15.3) < Math.abs(m[1] - 15.3) ? p : m));
  const clionName = pin(clionLbl, label('C-Lion1', 'Helsinki–Rostock', '', [-6, 50]), base);

  const buoyMk = {};
  S.buoys.forEach((b) => {
    buoyMk[b.id] = L.circleMarker([b.lat, b.lon], { radius: 4.5, color: C.bg, weight: 1.5, fillColor: C.kin, fillOpacity: 1, interactive: false }).addTo(buoyLayer);
  });
  const clusterOf = Object.fromEntries(S.clusters.map((c) => [c.id, c]));
  const resetBuoys = () => Object.values(buoyMk).forEach((m) => m.setStyle({ fillColor: C.kin }));

  // ---------- ship markers ----------
  function shipIcon(cls, name, sub) {
    return L.divIcon({
      className: `shipicon ${cls}`, iconSize: [26, 26], iconAnchor: [13, 13],
      html: `<span class="ring"></span><svg class="hull" viewBox="-13 -13 26 26"><path d="M0-11 7 9 0 4-7 9Z"/></svg><div class="mlbl shipl">${name}<small>${sub || ''}</small></div>`,
    });
  }
  function setShip(mk, at, opts) {
    mk.setLatLng(at);
    const el = mk.getElement();
    if (!el) return;
    if (opts.heading != null) el.querySelector('.hull').style.transform = `rotate(${opts.heading}deg)`;
    if (opts.cls != null) el.className = el.className.replace(/\b(dark|lv\d)\b/g, '').trim() + ' ' + opts.cls;
    if (opts.sub != null) el.querySelector('small').textContent = opts.sub;
    if (opts.name != null) el.querySelector('.shipl').firstChild.textContent = opts.name;
  }
  const heading = (a, b) => (Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;

  // ---------- push (Task 6) ----------
  const pusher = window.createPusher ? createPusher({ fetchImpl: window.fetch.bind(window), cfg: window.ATT }) : null;
  const PHONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 18.5h3"/></svg>';
  function chip(result, e) {
    const el = $('pushchip');
    if (result === 'sent') { el.className = 'sent'; el.innerHTML = `${PHONE}Phones notified · ${e.t.slice(11, 16)} UTC alert`; }
    else if (result === 'offline') { el.className = 'offline'; el.innerHTML = `${PHONE}Push offline · replay continues`; }
  }

  // ---------- state ----------
  const state = { key: null, sc: null, run: 0, elapsed: 0, playing: false, t: 0, fired: new Set(), shown: -1, sel: null, outcome: false };
  let ship = null, cg = null, trackLines = [], bgMk = [], tick = 0;

  function clearOverlays() {
    [overlay, trackLayer, shipLayer, bgLayer].forEach((l) => l.clearLayers());
    resetBuoys();
    [bcsName, clionName].forEach((l) => { if (!base.hasLayer(l)) base.addLayer(l); });
    ship = cg = null; trackLines = []; bgMk = [];
    state.fired = new Set(); state.sats = []; state.jam = false; state.revealed = false; state.frozenAt = null;
    $('outcome').className = ''; state.outcome = false;
  }

  function loadScene(key) {
    const sc = S.scenes[key];
    if (!sc) return;
    if (window.LIVE) LIVE.stop();
    const run = state.run + 1;
    if (pusher) pusher.clear().then((r) => { if (r === 'offline' && run === state.run) chip('offline'); }); // never awaited: the replay must not stall on the network
    state.key = key; state.sc = sc; state.run += 1; state.elapsed = 0; state.shown = -1; state.sel = null;
    clearOverlays();
    $('pushchip').className = '';
    document.querySelectorAll('#scenes button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.scene === key)));
    $('label').textContent = sc.label;
    $('label').classList.toggle('sim', sc.label.includes('SIMULATED'));
    map.setView(sc.camera.center, sc.camera.zoom - ($('map').clientWidth < 1100 ? 0.5 : 0), { animate: false }); // small projectors see the same story
    buildSceneActors(sc);
    buildTicks(sc);
    renderFeed(true);
    pause(); // scenes wait for Space / Play, so the presenter sets the pace
  }

  function buildSceneActors(sc) {
    const k = sc.key;
    buildSats(sc);
    if (k === 's1' || k === 's2') {
      ship = L.marker([S.track[0].lat, S.track[0].lon], { icon: shipIcon('', 'Yi Peng 3', 'AIS on'), interactive: false, keyboard: false }).addTo(shipLayer);
    }
    const others = k === 'j' ? S.bg.concat(sc.ships) : S.bg;
    bgMk = others.map((b) => ({ b, m: L.circleMarker([b.pts[0].lat, b.pts[0].lon], { radius: 5, color: C.bg, weight: 1, fillColor: C.grey, fillOpacity: 0.95, interactive: false }).addTo(bgLayer) }));
  }

  // ---------- timeline ----------
  function buildTicks(sc) {
    const box = $('ticks'); box.innerHTML = ''; box.classList.remove('bought');
    let lastLabel = -1e4;
    const widthPx = box.clientWidth || 600;
    const shortTitle = (e) => (e.kind === 'cut' ? `${e.ref === 'bcs' ? 'BCS' : 'C-Lion1'} cut` : e.kind === 'ghost' ? 'Real C-Lion1 cut' : RC.LEVELS[e.level]);
    sc.events.forEach((e, i) => {
      if (!['cut', 'ghost', 'alert', 'pass'].includes(e.kind)) return;
      const x = (RC.elapsedFor(sc, P(e.t)) / sc.durationS) * 100;
      const tk = document.createElement('i');
      tk.className = `tk ${e.kind}`; tk.style.left = `${x}%`; box.appendChild(tk);
      if (e.kind === 'alert') tk.style.background = C.l[e.level];
      if ((e.kind === 'cut' || e.kind === 'ghost') && ((x - lastLabel) / 100) * widthPx > 110) { // only the cuts carry words
        const tl = document.createElement('span');
        tl.className = 'tl'; tl.style.left = `${x}%`; tl.textContent = shortTitle(e);
        box.appendChild(tl); lastLabel = x;
      }
    });
    const firstAlert = sc.events.find((e) => e.kind === 'alert'), ghost = sc.events.find((e) => e.kind === 'ghost');
    if (firstAlert && ghost) {
      const x1 = (RC.elapsedFor(sc, P(firstAlert.t)) / sc.durationS) * 100, x2 = (RC.elapsedFor(sc, P(ghost.t)) / sc.durationS) * 100;
      const mins = Math.round((P(ghost.t) - P(firstAlert.t)) / 60e3);
      const span = document.createElement('div');
      span.className = 'span'; span.style.left = `${x1}%`; span.style.width = `${x2 - x1}%`;
      span.innerHTML = `<b>${Math.floor(mins / 60)} h ${mins % 60} min of warning</b>`;
      box.appendChild(span);
    }
  }

  // ---------- feed + evidence ----------
  function renderFeed(force) {
    const sc = state.sc, list = sc ? RC.eventsUntil(sc.events, state.t) : [];
    if (!force && list.length === state.shown) return;
    state.shown = list.length;
    const feed = $('feed');
    $('feedCount').textContent = sc ? `${list.length} of ${sc.events.length}` : '';
    if (!list.length) { feed.innerHTML = '<li class="empty">Watching. No events yet.</li>'; renderEvidence(null); return; }
    const day0 = sc.start.slice(0, 10);
    feed.innerHTML = '';
    list.map((e, i) => [e, i]).reverse().forEach(([e, i], row) => {
      const li = document.createElement('li');
      li.dataset.k = e.kind; li.dataset.i = i; li.tabIndex = 0;
      let title = e.title, badge = '';
      if (e.kind === 'alert') { const parts = e.title.split(' · '); badge = `<span class="lv lv${e.level}">${parts[0]}</span>`; title = parts.slice(1).join(' · '); title = title[0].toUpperCase() + title.slice(1); }
      const plus = e.t.slice(0, 10) !== day0 ? '<sup>+1</sup>' : '';
      li.innerHTML = `<time>${e.t.slice(11, 16)}${plus}</time><div class="t">${badge}${title}</div>${row === 0 ? `<div class="d">${e.detail}</div>` : ''}`;
      if (i === state.sel) li.classList.add('sel');
      feed.appendChild(li);
    });
    const alerts = list.map((e, i) => [e, i]).filter(([e]) => e.evidence);
    const pickI = state.sel != null && state.sel < list.length ? state.sel : alerts.length ? alerts[alerts.length - 1][1] : null;
    renderEvidence(pickI == null ? null : list[pickI]);
  }

  const CHECK = '<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const DASH = '<svg class="ck no" viewBox="0 0 24 24" fill="none" stroke="#b4c3d9" stroke-width="3" stroke-linecap="round"><path d="M6 12h12"/></svg>';
  function renderEvidence(e) {
    const dl = $('evList');
    if (!e || !e.evidence) { dl.innerHTML = '<dd class="none">No alert yet. Evidence appears with the first alert.</dd>'; $('evFor').textContent = ''; return; }
    const rows = [['AIS', e.evidence.ais], ['Buoys', e.evidence.buoys], ['Position', e.evidence.position], ['Galileo', e.evidence.galileo]];
    dl.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v === '—' ? 'Not yet' : v}</dd>${v === '—' ? DASH : CHECK}`).join('');
    $('evFor').textContent = `${RC.LEVELS[e.level]} · ${e.t.slice(11, 16)} UTC`;
  }

  $('feed').addEventListener('click', (ev) => {
    const li = ev.target.closest('li[data-k="alert"]');
    if (!li) return;
    state.sel = Number(li.dataset.i);
    renderFeed(true);
  });

  // ---------- per-frame render (pure function of t) ----------
  function onTick(t) {
    state.t = t;
    const sc = state.sc;
    $('clock').textContent = RC.formatClock(t);
    const pct = (RC.elapsedFor(sc, t) / sc.durationS) * 100;
    $('fill').style.width = `${pct}%`; $('playhead').style.left = `${pct}%`;

    // events first, so state flags (frozen, revealed, jam) apply to this frame
    sc.events.forEach((e, i) => { if (P(e.t) <= t && !state.fired.has(i)) { state.fired.add(i); onEvent(e, i); } });

    const lvl = RC.levelAt(sc.events, t);
    $('status').dataset.l = lvl; $('lvl').textContent = RC.LEVELS[lvl];
    $('fill').style.background = lvl ? C.l[lvl] : C.cab;
    const e0 = RC.elapsedFor(sc, t), minPerS = (RC.simTimeAt(sc, e0 + 0.25) - RC.simTimeAt(sc, Math.max(0, e0 - 0.25))) / 60e3 / 0.5;
    if (minPerS > 0) $('speed').textContent = `1 s = ${minPerS >= 90 ? `${(minPerS / 60).toFixed(1)} h` : `${Math.round(minPerS)} min`}`;

    if (ship) renderYiPeng(t, lvl);
    renderOthers(t);
    if (sc.key === 'd') renderDark(t, lvl);
    if (cg) renderCoastGuard(t);
    renderSats(t);
    renderFeed(false);
    if (t >= P(sc.end) && !state.outcome) showOutcome();
  }

  function renderYiPeng(t, lvl) {
    const tShip = state.frozenAt != null ? Math.min(t, state.frozenAt) : t;
    const p = RC.positionAt(S.track, tShip), q = RC.positionAt(S.track, tShip + 600000);
    setShip(ship, [p.lat, p.lon], {
      heading: heading(p, q), cls: `${p.ais ? '' : 'dark'} lv${state.key === 's2' ? lvl : 0}`,
      sub: state.frozenAt != null && t >= state.frozenAt ? 'Stopped · coast guard alongside' : p.ais ? `AIS on · ${p.sog} kn` : 'AIS off',
    });
    // track: solid while AIS on, dashed while off
    const segs = [];
    S.track.forEach((s) => {
      if (P(s.t) > tShip || P(s.t) < P(state.sc.start) - 6 * 3600e3) return;
      if (!segs.length || segs[segs.length - 1].ais !== s.ais) {
        const prev = segs.length ? segs[segs.length - 1].pts.slice(-1) : [];
        segs.push({ ais: s.ais, pts: prev.slice() });
      }
      segs[segs.length - 1].pts.push([s.lat, s.lon]);
    });
    if (segs.length) segs[segs.length - 1].pts.push([p.lat, p.lon]);
    while (trackLines.length < segs.length) trackLines.push(L.polyline([], { color: C.inc, weight: 3, interactive: false }).addTo(trackLayer));
    trackLines.forEach((pl, i) => {
      const s = segs[i];
      pl.setLatLngs(s ? s.pts : []);
      if (s) pl.setStyle({ dashArray: s.ais ? null : '2 9', opacity: s.ais ? 0.9 : 1, lineCap: 'round' });
    });
  }

  function renderOthers(t) {
    tick += 1;
    const jam = state.jam ? state.sc.jam : null;
    bgMk.forEach(({ b, m }, i) => {
      const p = RC.positionAt(b.pts, t);
      if (jam && km(jam.center, [p.lat, p.lon]) < jam.radiusKm) m.setLatLng(RC.jitter(p.lat, p.lon, tick * 31 + i, 6)).setStyle({ fillColor: '#94a3b8' });
      else m.setLatLng([p.lat, p.lon]).setStyle({ fillColor: C.grey });
    });
  }

  function renderDark(t, lvl) {
    if (!state.revealed) return;
    const dt = state.sc.darkTrack, p = RC.positionAt(dt, t), q = RC.positionAt(dt, t + 600000);
    const pts = dt.filter((s) => P(s.t) <= t && P(s.t) >= P(state.revealed)).map((s) => [s.lat, s.lon]).concat([[p.lat, p.lon]]);
    state.darkLine.setLatLngs(pts);
    setShip(state.darkShip, [p.lat, p.lon], { heading: heading(p, q), cls: `dark lv${lvl}` });
  }

  // Visby harbour, down Gotland's west coast, round Hoburgen, then open sea to the ship
  const CG_ROUTE = [[57.64, 18.27], [57.58, 18.06], [57.2, 17.93], [56.86, 18.03], [56.72, 18.5]];
  function renderCoastGuard(t) {
    const a = P(cg.from), b = P(cg.to), f = Math.max(0, Math.min(1, (t - a) / (b - a)));
    const dest = RC.positionAt(S.track, b);
    const route = CG_ROUTE.concat([[dest.lat - 0.03, dest.lon + 0.06]]); // ends alongside, not on top
    const p = RC.alongPath(route, f), q = RC.alongPath(route, Math.min(1, f + 0.02));
    cg.m.setLatLng(p);
    const svg = cg.m.getElement() && cg.m.getElement().querySelector('svg');
    if (svg && f < 1) svg.style.transform = `rotate(${heading({ lat: p[0], lon: p[1] }, { lat: q[0], lon: q[1] })}deg)`;
  }

  // Kinéis pass: the satellite crosses the reporting cluster on a near-polar ground track.
  // Shown 3 replay-seconds either side of the pass, so a pause freezes it mid-report.
  const SAT_HALF_S = 3;
  const SAT_SVG = '<svg viewBox="0 0 44 44"><g fill="#16161a" stroke="#c4b5fd" stroke-width="2.6" stroke-linejoin="round"><rect x="17" y="17" width="10" height="10" rx="1.5" transform="rotate(45 22 22)"/><path d="M14 14 6 6m0 0-4 4 8 8 4-4M30 30l8 8m0 0 4-4-8-8-4 4" fill="none"/></g></svg>';
  function buildSats(sc) {
    state.sats = sc.events.filter((e) => e.kind === 'pass' && clusterOf[e.ref]).map((e) => {
      const c = clusterOf[e.ref], mid = [c.lat, c.lon];
      // ground track in screen space (needs the scene camera set): passes ~230 px east of the buoys, entering top, leaving bottom,
      // so the uplink reads as a clear slant at any zoom or screen size
      const cp = map.latLngToContainerPoint(mid), h = map.getSize().y, m = cp.add([Math.min(230, map.getSize().x * 0.15), 0]); // keeps the label on-map on small projectors
      const track = [L.point(m.x + 0.3 * (m.y + 60), -60), m, L.point(m.x - 0.3 * (h + 60 - m.y), h + 60)].map((q) => {
        const ll = map.containerPointToLatLng(q);
        return [ll.lat, ll.lng];
      });
      return {
        c, at: RC.elapsedFor(sc, P(e.t)), track,
        line: L.polyline([track[0], track[2]], { color: C.kin, weight: 2, opacity: 0.55, dashArray: '2 10', interactive: false }),
        up: L.polyline([mid, mid], { color: C.kin, weight: 3, dashArray: '7 6', interactive: false }),
        m: L.marker(mid, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'saticon', iconSize: [40, 40], iconAnchor: [20, 20], html: `${SAT_SVG}<div class="mlbl vio shipl">Kinéis satellite<small></small></div>` }) }),
      };
    });
  }
  function renderSats(t) {
    const el = RC.elapsedFor(state.sc, t);
    state.sats.forEach((s) => {
      const f = (el - s.at) / SAT_HALF_S, on = Math.abs(f) <= 1;
      [s.line, s.up, s.m].forEach((l) => { if (on !== overlay.hasLayer(l)) on ? overlay.addLayer(l) : overlay.removeLayer(l); });
      if (!on) return;
      const p = RC.alongPath(s.track, (f + 1) / 2), linked = Math.abs(f) < 0.5;
      s.m.setLatLng(p);
      s.up.setLatLngs(linked ? [[s.c.lat, s.c.lon], p] : []);
      const sub = s.m.getElement() && s.m.getElement().querySelector('small');
      if (sub) sub.textContent = linked ? `report from buoys ${s.c.id}` : f < 0 ? 'pass incoming' : 'report relayed';
    });
  }

  // ---------- event visuals ----------
  function ring(at, color, dashed, size) {
    return L.marker(at, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ringicon', iconSize: [size || 44, size || 44], html: `<span class="${dashed ? 'dashed' : 'pulse'}" style="color:${color}"></span>` }) }).addTo(overlay);
  }

  function cutSegment(line, p, kmHalf) {
    const k = Math.cos((p[0] * Math.PI) / 180);
    let best = null;
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i], line[i + 1]];
      const ax = (a[1] - p[1]) * k, ay = a[0] - p[0], dx = (b[1] - a[1]) * k, dy = b[0] - a[0];
      const L2 = dx * dx + dy * dy || 1e-12, f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2));
      const d = Math.hypot(ax + f * dx, ay + f * dy);
      if (!best || d < best.d) best = { d, ux: dx / Math.sqrt(L2), uy: dy / Math.sqrt(L2) };
    }
    const deg = kmHalf / 111.2;
    return [[p[0] - best.uy * deg, p[1] - (best.ux * deg) / k], [p[0] + best.uy * deg, p[1] + (best.ux * deg) / k]];
  }

  function onEvent(e, i) {
    const sc = state.sc, live = !state.silent;
    switch (e.kind) {
      case 'cut': {
        const cut = S.cuts[e.ref];
        L.polyline(cutSegment(S.cables[e.ref], [cut.lat, cut.lon], 10), { color: C.flag, weight: 8, interactive: false }).addTo(overlay);
        ring([cut.lat, cut.lon], C.flag, false, 54);
        base.removeLayer(e.ref === 'bcs' ? bcsName : clionName); // the cut label names the cable now
        pin([cut.lat, cut.lon], label(`${e.ref === 'bcs' ? 'BCS' : 'C-Lion1'} cut`, `${e.t.slice(11, 16)} UTC · ${Number(e.t.slice(8, 10))} Nov`, 'red', e.ref === 'bcs' ? [150, 46] : [170, 46]));
        break;
      }
      case 'ghost': {
        L.circleMarker(e.at, { radius: 22, color: C.flag, weight: 3, dashArray: '6 6', fill: false, interactive: false }).addTo(overlay);
        pin(e.at, label('Without Cable Watch:', 'C-Lion1 cut here', 'red', [-30, 40]));
        $('ticks').classList.add('bought');
        base.removeLayer(clionName);
        break;
      }
      case 'alert':
        if (live && pusher && e.push) { const run = state.run; pusher.push(e, `${sc.key}:${run}:${i}`).then((r) => { if (run === state.run) chip(r, e); }); }
        if (sc.key === 'j' && e.level === 3 && state.jammer) setShip(state.jammer, sc.jam.center, { name: 'Jammer located', sub: '±3 km', cls: 'dark lv3' });
        if (sc.key === 's' && e.level === 3) L.polyline([sc.spoofAis, sc.kintrust.center], { color: C.flag, weight: 3, dashArray: '2 8', interactive: false }).addTo(overlay);
        break;
      case 'pass':
        break; // the satellite is drawn by renderSats from scene time
      case 'intercept':
        state.frozenAt = P(e.t);
        if (cg) cg.m.getElement()?.querySelector('.shipl')?.remove();
        break;
      case 'jam': {
        state.jam = true;
        L.circle(sc.jam.center, { radius: sc.jam.radiusKm * 1000, color: C.flag, weight: 2, fillColor: C.flag, fillOpacity: 0.14, interactive: false }).addTo(overlay);
        S.buoys.forEach((b) => { if (km(sc.jam.center, [b.lat, b.lon]) < sc.jam.radiusKm) buoyMk[b.id].setStyle({ fillColor: C.grey }); });
        pin([sc.jam.center[0] + (sc.jam.radiusKm + 2) / 111.2, sc.jam.center[1]], label('Jamming · GNSS + 400 MHz', 'buoys inside: no heartbeat', 'red', [60, 10]));
        state.jammer = L.marker(sc.jam.center, { icon: shipIcon('dark lbl-left', 'Unknown vessel', 'AIS off'), interactive: false }).addTo(shipLayer);
        break;
      }
      case 'relay': {
        const outZone = S.buoys.filter((b) => km(sc.jam.center, [b.lat, b.lon]) >= sc.jam.radiusKm);
        const o = outZone.reduce((m, x) => (km(sc.jam.center, [x.lat, x.lon]) < km(sc.jam.center, [m.lat, m.lon]) ? x : m));
        L.polyline([sc.jam.center, [o.lat, o.lon]], { color: C.kin, weight: 4, dashArray: '8 7', interactive: false }).addTo(overlay);
        L.circleMarker([o.lat, o.lon], { radius: 11, color: C.kin, weight: 3, fill: false, interactive: false }).addTo(overlay);
        pin([o.lat, o.lon], label('LoRa 868 MHz relay', 'reaches a buoy outside the zone', 'vio', [-18, -24]));
        break;
      }
      case 'dark':
        break; // the ship turns hollow from the track's ais flag; the event is the feed line
      case 'spoof':
        L.marker(e.at, { icon: shipIcon('ghost', 'AIS claims here', 'at anchor · Klaipėda'), interactive: false }).addTo(shipLayer);
        break;
      case 'info':
        if (e.ref && clusterOf[e.ref]) ring([clusterOf[e.ref].lat, clusterOf[e.ref].lon], C.kin, false, 48);
        if (sc.key === 'd' && !state.revealed && e.ref) {
          state.revealed = e.t;
          state.darkLine = L.polyline([], { color: C.inc, weight: 3, dashArray: '2 9', lineCap: 'round', interactive: false }).addTo(trackLayer);
          state.darkShip = L.marker(e.at, { icon: shipIcon('dark', 'Unknown vessel', 'heard, not on AIS'), interactive: false }).addTo(shipLayer);
        }
        if (sc.key === 's' && sc.kintrust && km(e.at || [0, 0], sc.kintrust.center) < 0.1) {
          L.circle(sc.kintrust.center, { radius: sc.kintrust.radiusKm * 1000, color: C.kin, weight: 3, fillColor: C.kin, fillOpacity: 0.12, interactive: false }).addTo(overlay);
          pin(sc.kintrust.center, label("Kin'Trust63 fix · real position", 'AIS signal source ±5 km', 'vio', [60, -50]));
          L.marker(sc.kintrust.center, { icon: shipIcon('dark lv3', '', ''), interactive: false }).addTo(shipLayer);
        }
        if (e.ref === 'clion' && sc.key === 's2') pin([S.cuts.clion.lat, S.cuts.clion.lon], label('C-Lion1 intact', '', 'grn', [-30, -26]));
        break;
    }
    if (sc.key === 's2' && e.kind === 'alert' && e.level === 3 && !cg) {
      const icon = L.divIcon({ className: 'cgicon', iconSize: [26, 26], iconAnchor: [13, 13], html: '<svg viewBox="-13 -13 26 26"><path d="M0-11 7 9 0 4-7 9Z"/></svg><div class="mlbl grn shipl">Coast guard</div>' });
      cg = { from: e.t, to: sc.events.find((x) => x.kind === 'intercept').t, m: L.marker(CG_ROUTE[0], { icon, interactive: false }).addTo(shipLayer) };
    }
  }

  function showOutcome() {
    state.outcome = true;
    const sc = state.sc, box = $('outcome');
    let h, p, cls;
    if (sc.key === 's1') { h = '2 cables cut · 18 h · no alert'; p = 'The anchor dragged ~190 km across BCS and C-Lion1. Nobody was warned.'; cls = 'bad'; }
    else if (sc.key === 's2') { h = 'C-Lion1 saved'; p = 'First alert 19 h 20 min before the second cut.'; cls = 'good'; }
    else { const a = sc.events.filter((e) => e.kind === 'alert').pop(); h = a.title; p = a.detail; cls = 'alert'; }
    box.querySelector('h2').textContent = h; box.querySelector('p').textContent = p;
    box.className = `on ${cls}`;
  }

  // ---------- playback ----------
  const PLAY = '<svg viewBox="0 0 24 24" fill="#e6edf7"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
  const PAUSE = '<svg viewBox="0 0 24 24" fill="#e6edf7"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>';
  let last = null;
  function frame(now) {
    requestAnimationFrame(frame); // scheduled first: one bad frame must not end the replay
    if (state.playing && state.sc) {
      const dt = last == null ? 0 : Math.min(0.25, (now - last) / 1000); // a hidden tab must not jump to the end
      state.elapsed = Math.min(state.sc.durationS, state.elapsed + dt);
      onTick(RC.simTimeAt(state.sc, state.elapsed));
      if (state.elapsed >= state.sc.durationS) pause();
    }
    last = now;
  }
  function play() { if (!state.sc) return; if (state.elapsed >= state.sc.durationS) loadScene(state.key); state.playing = true; $('play').innerHTML = PAUSE; }
  function pause() { state.playing = false; $('play').innerHTML = PLAY; }

  function seek(tMs) {
    const sc = state.sc;
    if (!sc) return;
    const target = Math.max(P(sc.start), Math.min(P(sc.end), tMs));
    if (target < state.t) {
      // replaying from earlier is a new run: fresh push keys, and the device is reset first,
      // because Verhaert's rule only notifies when alert_level changes
      state.run += 1;
      if (pusher) pusher.clear();
      clearOverlays(); buildSceneActors(sc); $('pushchip').className = '';
      state.silent = true;
      try { onTick(target); } finally { state.silent = false; }
    } else onTick(target);
    state.elapsed = RC.elapsedFor(sc, target);
    renderFeed(true);
  }

  // ---------- input ----------
  document.querySelectorAll('#scenes button[data-scene]').forEach((b) => b.addEventListener('click', () => { loadScene(b.dataset.scene); b.blur(); }));
  $('play').addEventListener('click', () => (state.playing ? pause() : play()));
  $('track').addEventListener('click', (ev) => {
    if (!state.sc) return;
    const r = $('track').getBoundingClientRect(), f = (ev.clientX - r.left) / r.width;
    seek(RC.simTimeAt(state.sc, f * state.sc.durationS));
  });
  const KEYS = { 1: 's1', 2: 's2', j: 'j', d: 'd', s: 's' };
  document.addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat) return;
    const k = ev.key.toLowerCase();
    if (KEYS[k]) { loadScene(KEYS[k]); return; }
    if (k === 'l' && window.LIVE) { LIVE.start(); return; }
    if (!state.sc) return;
    if (k === ' ') { ev.preventDefault(); state.playing ? pause() : play(); }
    else if (k === 'arrowright') { const n = RC.nextEventT(state.sc.events, state.t); if (n != null) seek(n); }
    else if (k === 'arrowleft') { const p = RC.prevEventT(state.sc.events, state.t - 1); seek(p != null ? p : P(state.sc.start)); }
    else if (k === 'r') loadScene(state.key);
  });

  // ---------- boot ----------
  map.setView(S.scenes.s1.camera.center, S.scenes.s1.camera.zoom, { animate: false });
  $('play').innerHTML = PLAY;
  $('clock').textContent = RC.formatClock(P(S.scenes.s1.start));
  renderEvidence(null);
  requestAnimationFrame(frame);
  // #scene=s2&at=20 opens a scene paused at that many seconds in (rehearsal bookmarks, captures)
  const h = new URLSearchParams(location.hash.slice(1));
  if (S.scenes[h.get('scene')]) {
    loadScene(h.get('scene'));
    if (h.has('at')) { pause(); state.silent = true; try { seek(RC.simTimeAt(state.sc, Number(h.get('at')) || 0)); } finally { state.silent = false; } }
  }
  window.REPLAY = { loadScene, play, pause, seek, state, map, clearOverlays, layers: { buoys: buoyLayer, base, names: [bcsName, clionName] } }; // live.js and console/capture hooks
})();
