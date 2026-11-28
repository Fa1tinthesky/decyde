// Incident replay: map, rail, timeline and keyboard wiring. Logic lives in replay-core.js (RC).
(function () {
  const S = window.SCN, $ = (id) => document.getElementById(id);
  const ll = (p) => [p[0], p[1]];

  const map = L.map('map', { zoomControl: false, zoomSnap: 0.25, attributionControl: true, keyboard: false });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 16,
    attribution: 'Basemap © Esri · cables: TeleGeography · pipelines: EMODnet · track reconstructed from public reports',
  }).addTo(map);

  const UI = {
    map,
    layers: {
      base: L.layerGroup().addTo(map), buoys: L.layerGroup().addTo(map), bg: L.layerGroup().addTo(map),
      overlay: L.layerGroup().addTo(map), track: L.layerGroup().addTo(map), ship: L.layerGroup().addTo(map),
    },
  };
  window.UI = UI;

  function renderStatic() {
    const g = (f) => (f.t === 'LineString' ? [f.g] : f.g).map((line) => line.map((p) => [p[1], p[0]]));
    D.pip.forEach((f) => L.polyline(g(f), { color: '#f59e0b', weight: 3, opacity: 0.45, interactive: false }).addTo(UI.layers.base));
    D.cab.forEach((f) => L.polyline(g(f), { color: '#38bdf8', weight: 3, opacity: 0.55, interactive: false }).addTo(UI.layers.base));
    UI.cable = {
      bcs: L.polyline(S.cables.bcs.map(ll), { color: '#38bdf8', weight: 5, opacity: 1, interactive: false }).addTo(UI.layers.base),
      clion: L.polyline(S.cables.clion.map(ll), { color: '#38bdf8', weight: 5, opacity: 1, interactive: false }).addTo(UI.layers.base),
    };
    UI.cableLabel = {
      bcs: L.marker(lblAt(S.cables.bcs, 0.25), { icon: label('BCS East-West Interlink', '', '', [-8, 30]), interactive: false }).addTo(UI.layers.base),
      clion: L.marker([57.1, 19.95], { icon: label('C-Lion1', 'Helsinki–Rostock', '', [-10, 8]), interactive: false }).addTo(UI.layers.base),
    };
    UI.buoy = {};
    S.buoys.forEach((b) => {
      UI.buoy[b.id] = L.circleMarker([b.lat, b.lon], { radius: 4.5, color: '#0b1220', weight: 1.5, fillColor: '#a78bfa', fillOpacity: 1, interactive: false }).addTo(UI.layers.buoys);
    });
  }

  function lblAt(line, f) { return line[Math.min(line.length - 1, Math.round((line.length - 1) * f))]; }

  function label(title, sub, cls, anchor) {
    return L.divIcon({ className: `mlbl ${cls || ''}`, html: `${title}${sub ? `<small>${sub}</small>` : ''}`, iconSize: null, iconAnchor: anchor || [-14, 10] });
  }

  renderStatic();
  const cam = S.scenes.s1.camera;
  map.setView(cam.center, cam.zoom, { animate: false });

  window.REPLAY = { UI, label };
})();
