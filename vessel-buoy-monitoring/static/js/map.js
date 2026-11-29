export const map = L.map("map").setView([56, 19], 5);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
  maxZoom: 18,
}).addTo(map);

export const vesselLayer = L.layerGroup().addTo(map);

export const cableLayer = L.layerGroup().addTo(map);

export const buoyLayer = L.layerGroup().addTo(map);

export const coverageLayer = L.layerGroup().addTo(map);

export function toggleLayer(layer, visible) {
  if (visible) {
    map.addLayer(layer);
  } else {
    map.removeLayer(layer);
  }
}
