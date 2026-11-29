// Live tab: real AIS ships (Open Waters, through the FastAPI backend) over the modelled buoy network.
// Shares the replay's map and cards; replay.js calls LIVE.stop() whenever a scene loads.
(function () {
  const R = window.REPLAY, map = R.map, $ = (id) => document.getElementById(id);
  const C = { kin: '#a78bfa', cab: '#38bdf8', bg: '#0e0e10', watch: '#facc15', ship: ['#6b7280', '#cbd5e1', '#facc15'] };
  const POLL_MS = 3000, DETECT_M = 1500;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); // ship names come from AIS: untrusted

  // Two canvas panes: thousands of markers draw as pixels, not DOM nodes, and buoys stay under ships.
  ['liveJam', 'liveBuoys', 'liveShips'].forEach((p, i) => { map.createPane(p).style.zIndex = 385 + i * 5; });
  const jamCanvas = L.canvas({ pane: 'liveJam', padding: 0.3 }), buoyCanvas = L.canvas({ pane: 'liveBuoys', padding: 0.3 }), shipCanvas = L.canvas({ pane: 'liveShips', padding: 0.3 });
  const root = L.layerGroup(), jamLayer = L.layerGroup().addTo(root), buoyLayer = L.layerGroup().addTo(root), shipLayer = L.layerGroup().addTo(root), selLayer = L.layerGroup().addTo(root);
  const SOURCES = 'GNSS interference: gpsjam.org (aircraft, previous day) · Galileo: galmon.eu';
  const CHECK = '<svg class="ck" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const shipPool = [];
  let active = false, timer = null, buoyData = null, jamLoaded = false, flags = [], legendHTML = null;

  // A buoy covers DETECT_M; at Baltic-wide zoom that is under a pixel, so keep a visible minimum.
  function buoyRadiusPx() {
    const mPerPx = (40075016.686 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / 2 ** (map.getZoom() + 8);
    return Math.max(1.6, DETECT_M / mPerPx);
  }
  function sizeBuoys() {
    const r = buoyRadiusPx();
    buoyLayer.eachLayer((m) => m.setRadius(r));
  }

  async function loadBuoys() {
    if (buoyData) return;
    buoyData = await (await fetch('data/buoys.json')).json();
    const r = buoyRadiusPx();
    buoyData.b.forEach(([lat, lon]) => L.circleMarker([lat, lon], { renderer: buoyCanvas, radius: r, stroke: false, fillColor: C.kin, fillOpacity: 0.45, interactive: false }).addTo(buoyLayer));
  }

  // Yesterday's GNSS interference (gpsjam scale): red above 10 % of aircraft affected, amber 2-10 %.
  async function loadJamming() {
    if (jamLoaded) return;
    const d = await (await fetch('/api/jamming')).json();
    if (!d.cells.length) return; // not fetched yet (offline at startup): the next Live start retries
    jamLoaded = true;
    d.cells.forEach((c) => L.polygon(c.poly, { renderer: jamCanvas, stroke: false, fillColor: c.level === 2 ? '#ef4444' : '#fb923c', fillOpacity: c.level === 2 ? 0.26 : 0.12, interactive: false }).addTo(jamLayer));
  }

  function drawShips(ships) {
    ships.sort((a, b) => a[2] - b[2]); // flagged last, so they draw on top
    ships.forEach(([lat, lon, s], i) => {
      let m = shipPool[i];
      if (!m) { m = L.circleMarker([lat, lon], { renderer: shipCanvas, interactive: false }); shipPool.push(m); }
      m.setLatLng([lat, lon]).setStyle(s === 2 ? { radius: 6, stroke: true, color: C.bg, weight: 1.5, fillColor: C.watch, fillOpacity: 1 }
        : { radius: s ? 3 : 2.2, stroke: false, fillColor: C.ship[s], fillOpacity: s ? 0.95 : 0.7 });
      if (!shipLayer.hasLayer(m)) shipLayer.addLayer(m);
    });
    for (let i = ships.length; i < shipPool.length; i++) shipLayer.removeLayer(shipPool[i]);
  }

  const DOT = '<span class="livedot"></span>';
  function renderRail(d) {
    $('clock').textContent = RC.formatClock(Date.parse(d.time));
    flags = d.flags;
    $('status').dataset.l = flags.length ? 1 : 0;
    $('lvl').textContent = flags.length ? 'WATCH' : 'CLEAR';
    const chip = $('pushchip'), up = d.feed.status === 'connected';
    chip.className = up ? 'live' : 'offline';
    chip.innerHTML = up ? `${DOT}Live AIS · ${d.time.slice(11, 19)} UTC` : `${DOT}AIS feed ${esc(d.feed.status)}`;

    $('feedCount').textContent = `${flags.length} flagged`;
    $('feed').innerHTML = flags.length
      ? flags.map((f, i) => `<li data-k="live" data-i="${i}" tabindex="0"><time>${f.time}</time><div class="t"><span class="lv lv1">WATCH</span>${esc(f.name)}</div>${i === 0 ? `<div class="d">${esc(f.reason)} · ${f.distM} m from a buoy on ${esc(f.cable === 'Unnamed cable' ? 'a monitored cable' : f.cable)}</div>` : ''}</li>`).join('')
      : `<li class="empty">${up ? 'No slow cargo ships or tankers inside buoy coverage right now.' : 'Waiting for the AIS feed.'}</li>`;

    const s = d.stats, n = (x) => x.toLocaleString('en-US');
    $('evFor').textContent = 'live network';
    const g = d.galileo, j = d.jam;
    $('evList').innerHTML = [
      ['Ships', `${n(s.fresh)} on AIS · ${n(s.inCoverage)} in range`, ''],
      ['Buoys', `${n(s.buoys)} modelled · 1.5 km`, ''],
      ['Jamming', j ? `${n(j.buoys)} buoys in jammed zones` : 'Map not loaded', ''],
      ['Galileo', g ? `${g.healthy} healthy · ${g.osnma} signing OSNMA` : 'Status unavailable', g && g.osnma ? CHECK : ''],
    ].map(([k, v, icon]) => `<dt>${k}</dt><dd>${v}</dd>${icon || '<span></span>'}`).join('');
  }

  function renderOffline() {
    $('pushchip').className = 'offline';
    $('pushchip').innerHTML = `${DOT}Live data offline`;
    $('feedCount').textContent = '';
    $('feed').innerHTML = '<li class="empty">The Live tab needs the backend. Start it with uvicorn (see README), then press L again.</li>';
  }

  async function poll() {
    try {
      const res = await fetch('/api/live', { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      const d = await res.json();
      if (!active) return; // the presenter switched to a scene while the request was in flight
      drawShips(d.ships);
      renderRail(d);
    } catch (e) {
      if (active) renderOffline();
    }
  }

  function select(i) {
    const f = flags[i];
    if (!f) return;
    selLayer.clearLayers();
    L.marker([f.lat, f.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ringicon', iconSize: [44, 44], html: `<span class="pulse" style="color:${C.watch}"></span>` }) }).addTo(selLayer);
    L.marker([f.lat, f.lon], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'mlbl', iconSize: null, iconAnchor: [-16, 10], html: `${esc(f.name)}<small>${esc(f.reason)} · ${esc(f.status)}</small>` }) }).addTo(selLayer);
    map.flyTo([f.lat, f.lon], Math.max(map.getZoom(), 10), { duration: 1.2 });
  }

  function start() {
    if (active) return;
    active = true;
    R.pause(); R.clearOverlays();
    R.state.sc = null; R.state.key = 'live'; // scene keys (space, arrows, R) are inert while live
    map.removeLayer(R.layers.buoys); // the scenario's 30 buoys give way to the modelled network
    R.layers.names.forEach((l) => R.layers.base.removeLayer(l)); // scene labels; clearOverlays puts them back
    document.querySelectorAll('#scenes button').forEach((b) => b.setAttribute('aria-pressed', String(b.id === 'liveBtn')));
    $('label').textContent = 'LIVE AIS · BUOY NETWORK MODELLED'; $('label').classList.add('sim');
    const legend = $('shipsLegend'); legendHTML = legend.innerHTML; legend.innerHTML = '<i class="dot" style="background:#cbd5e1"></i>Ships (live AIS)<i class="sw" style="background:#ef4444;opacity:.7;margin-left:17px"></i>GNSS jamming';
    $('ticks').innerHTML = ''; $('ticks').classList.remove('bought');
    $('fill').style.width = '100%'; $('fill').style.background = C.cab; $('playhead').style.left = '100%';
    $('speed').textContent = 'Live';
    $('feed').innerHTML = '<li class="empty">Connecting to the live feed…</li>'; $('feedCount').textContent = '';
    map.fitBounds([[53.8, 10.5], [61.8, 29.8]], { animate: false }); // the Baltic proper, where the cables are
    root.addTo(map);
    map.attributionControl.addAttribution(SOURCES);
    loadBuoys().catch(() => {}); // the ships still work without the buoy layer
    loadJamming().catch(() => {});
    poll();
    timer = setInterval(poll, POLL_MS);
  }

  function stop() {
    if (!active) return;
    active = false;
    clearInterval(timer);
    map.removeLayer(root); selLayer.clearLayers();
    map.attributionControl.removeAttribution(SOURCES);
    map.addLayer(R.layers.buoys);
    $('shipsLegend').innerHTML = legendHTML;
    $('pushchip').className = '';
  }

  map.on('zoomend', () => { if (active) sizeBuoys(); });
  $('liveBtn').addEventListener('click', (ev) => { start(); ev.currentTarget.blur(); });
  $('feed').addEventListener('click', (ev) => { const li = ev.target.closest('li[data-k="live"]'); if (li) select(Number(li.dataset.i)); });

  window.LIVE = { start, stop, get active() { return active; } };
  if (location.hash === '#live') start();
})();
