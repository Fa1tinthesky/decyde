import { vesselLayer } from "./map.js";
import { beginObjectSelection, isCurrentSelection } from "./objectDetails.js";

// --------------------------------------------------
// DATA
// --------------------------------------------------

const vessels = new Map();
const markers = new Map();
const pendingVessels = new Map();

let coveragePolygons = [];

const vesselRenderer = L.canvas({ padding: 0.5 });

const RENDER_INTERVAL = 500;

// --------------------------------------------------
// HTML ESCAPING
// --------------------------------------------------

function escapeHTML(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[char],
  );
}

// --------------------------------------------------
// COVERAGE GEOJSON
// --------------------------------------------------

function getPolygonBounds(rings) {
  const outerRing = rings?.[0];

  if (!outerRing?.length) return null;

  const lons = outerRing.map((point) => point[0]);
  const lats = outerRing.map((point) => point[1]);

  return {
    minLon: Math.min(...lons),
    maxLon: Math.max(...lons),
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
  };
}

function addCoverageGeometry(geometry) {
  if (!geometry) return;

  if (geometry.type === "Polygon") {
    const bounds = getPolygonBounds(geometry.coordinates);

    if (bounds) {
      coveragePolygons.push({
        rings: geometry.coordinates,
        bounds,
      });
    }
  }

  if (geometry.type === "MultiPolygon") {
    for (const polygon of geometry.coordinates) {
      const bounds = getPolygonBounds(polygon);

      if (bounds) {
        coveragePolygons.push({
          rings: polygon,
          bounds,
        });
      }
    }
  }
}

function loadCoverageGeometries(data) {
  coveragePolygons = [];

  if (data.type === "FeatureCollection") {
    for (const feature of data.features || []) {
      addCoverageGeometry(feature.geometry);
    }
  } else if (data.type === "Feature") {
    addCoverageGeometry(data.geometry);
  } else {
    addCoverageGeometry(data);
  }

  console.log(`[Coverage] Loaded ${coveragePolygons.length} polygon(s)`);

  for (const vessel of vessels.values()) {
    pendingVessels.set(vessel.mmsi, vessel);
  }

  flushVesselUpdates();
}

async function fetchCoverageGeometries() {
  try {
    const response = await fetch("/api/coverage");

    if (!response.ok) {
      throw new Error("Could not load coverage data");
    }

    const data = await response.json();

    loadCoverageGeometries(data);
  } catch (error) {
    console.error("[Coverage] Detection loading error:", error);
  }
}

// --------------------------------------------------
// POINT-IN-POLYGON
// --------------------------------------------------

function pointOnSegment(lon, lat, a, b) {
  const cross = (lat - a[1]) * (b[0] - a[0]) - (lon - a[0]) * (b[1] - a[1]);

  if (Math.abs(cross) > 1e-10) return false;

  const dot = (lon - a[0]) * (b[0] - a[0]) + (lat - a[1]) * (b[1] - a[1]);

  if (dot < 0) return false;

  const lengthSquared = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;

  return dot <= lengthSquared;
}

function isPointInsideRing(lon, lat, ring) {
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];

    if (pointOnSegment(lon, lat, a, b)) {
      return true;
    }

    const intersects =
      a[1] > lat !== b[1] > lat &&
      lon < ((b[0] - a[0]) * (lat - a[1])) / (b[1] - a[1]) + a[0];

    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

function isInsidePolygon(lon, lat, rings) {
  if (!rings?.length) return false;

  if (!isPointInsideRing(lon, lat, rings[0])) {
    return false;
  }

  for (let i = 1; i < rings.length; i++) {
    if (isPointInsideRing(lon, lat, rings[i])) {
      return false;
    }
  }

  return true;
}

function isVesselInsideCoverage(vessel) {
  const { lat, lon } = vessel;

  for (const polygon of coveragePolygons) {
    const bounds = polygon.bounds;

    if (
      lon < bounds.minLon ||
      lon > bounds.maxLon ||
      lat < bounds.minLat ||
      lat > bounds.maxLat
    ) {
      continue;
    }

    if (isInsidePolygon(lon, lat, polygon.rings)) {
      return true;
    }
  }

  return false;
}

// --------------------------------------------------
// VESSEL AGE
// --------------------------------------------------

function getAgeState(lastUpdate) {
  const age = Date.now() - lastUpdate;

  if (age > 30 * 60 * 1000) return "old";
  if (age > 5 * 60 * 1000) return "stale";

  return "normal";
}

// --------------------------------------------------
// VESSEL STATISTICS
// --------------------------------------------------

function updateVesselStatistics() {
  let updated = 0;
  let stale = 0;
  let notUpdated = 0;
  let insideCoverage = 0;

  for (const vessel of vessels.values()) {
    const state = getAgeState(vessel.lastUpdate);

    if (state === "normal") {
      updated++;
    } else if (state === "stale") {
      stale++;
    } else {
      notUpdated++;
    }

    if (isVesselInsideCoverage(vessel)) {
      insideCoverage++;
    }
  }

  const elements = {
    vesselUpdatedCount: updated,
    vesselStaleCount: stale,
    vesselNonUpdatedCount: notUpdated,
    vesselCoverageCount: insideCoverage,
    vesselTotalCount: vessels.size,
    vesselCount: vessels.size,
  };

  for (const [id, value] of Object.entries(elements)) {
    const element = document.getElementById(id);

    if (element) {
      element.textContent = value;
    }
  }
}

// --------------------------------------------------
// VESSEL STYLE
// --------------------------------------------------

function getVesselStyle(state, insideCoverage) {
  const styles = {
    normal: {
      radius: 7,
      color: insideCoverage ? "#7e22ce" : "#2563eb",
      fillColor: insideCoverage ? "#a855f7" : "#3b82f6",
      fillOpacity: 0.9,
      weight: 1,
    },

    stale: {
      radius: 7,
      color: "#d97706",
      fillColor: "#f59e0b",
      fillOpacity: 0.9,
      weight: 1,
    },

    old: {
      radius: 7,
      color: "#6b7280",
      fillColor: "#9ca3af",
      fillOpacity: 0.8,
      weight: 1,
    },
  };

  return styles[state];
}

// --------------------------------------------------
// VESSEL POPUP
// --------------------------------------------------

function vesselPopup(vessel) {
  const insideCoverage = isVesselInsideCoverage(vessel);

  return `
    <b>MMSI:</b> ${escapeHTML(vessel.mmsi)}<br>
    <b>Speed:</b> ${escapeHTML(vessel.sog ?? "Unknown")} knots<br>
    <b>Course:</b> ${escapeHTML(vessel.cog ?? "Unknown")}°<br>
    <b>Heading:</b> ${escapeHTML(vessel.heading ?? "Unknown")}°<br>
    <b>Navigation status:</b> ${escapeHTML(vessel.nav_status ?? "Unknown")}<br>
    <b>Coverage:</b> ${insideCoverage ? "Inside coverage" : "Outside coverage"}
  `;
}

// --------------------------------------------------
// CREATE CLICKABLE MARKER
// --------------------------------------------------

function createVesselMarker(vessel) {
  const ageState = getAgeState(vessel.lastUpdate);
  const insideCoverage = isVesselInsideCoverage(vessel);

  const marker = L.circleMarker([vessel.lat, vessel.lon], {
    ...getVesselStyle(ageState, insideCoverage),
    renderer: vesselRenderer,

    interactive: true,
    bubblingMouseEvents: true,
    stroke: true,
    fill: true,
  });

  marker._ageState = ageState;
  marker._insideCoverage = insideCoverage;

  marker.bindPopup(() => {
    const latest = vessels.get(vessel.mmsi);
    return latest ? vesselPopup(latest) : "";
  });

  marker.on("click", (event) => {
    L.DomEvent.stopPropagation(event);
    loadVesselDetails(vessel.mmsi);
  });

  marker.addTo(vesselLayer);

  markers.set(vessel.mmsi, marker);

  return marker;
}

// --------------------------------------------------
// PROCESS ONE VESSEL
// --------------------------------------------------

function renderVessel(vessel) {
  const marker = markers.get(vessel.mmsi);

  const ageState = getAgeState(vessel.lastUpdate);
  const insideCoverage = isVesselInsideCoverage(vessel);

  if (!marker) {
    createVesselMarker(vessel);
    return;
  }

  const current = marker.getLatLng();

  if (current.lat !== vessel.lat || current.lng !== vessel.lon) {
    marker.setLatLng([vessel.lat, vessel.lon]);
  }

  if (
    marker._ageState !== ageState ||
    marker._insideCoverage !== insideCoverage
  ) {
    marker.setStyle(getVesselStyle(ageState, insideCoverage));

    marker._ageState = ageState;
    marker._insideCoverage = insideCoverage;
  }
}

// --------------------------------------------------
// RECEIVE AIS UPDATE
// --------------------------------------------------

export function updateVessel(data) {
  const mmsi = data.mmsi;

  const lat = Number(data.lat);
  const lon = Number(data.lon);

  if (
    mmsi === undefined ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return;
  }

  const vessel = {
    ...data,
    mmsi: String(mmsi),
    lat,
    lon,
    lastUpdate: Date.now(),
  };

  vessels.set(vessel.mmsi, vessel);
  pendingVessels.set(vessel.mmsi, vessel);
}

// --------------------------------------------------
// BATCH RENDERING
// --------------------------------------------------

function flushVesselUpdates() {
  if (pendingVessels.size === 0) return;

  for (const vessel of pendingVessels.values()) {
    renderVessel(vessel);
  }

  pendingVessels.clear();

  const eventElement = document.getElementById("lastEvent");

  if (eventElement) {
    eventElement.textContent = new Date().toLocaleTimeString();
  }

  updateVesselStatistics();
}

setInterval(flushVesselUpdates, RENDER_INTERVAL);

// --------------------------------------------------
// REFRESH STALE VESSEL APPEARANCE AND STATISTICS
// --------------------------------------------------

setInterval(() => {
  for (const [mmsi, marker] of markers) {
    const vessel = vessels.get(mmsi);

    if (!vessel) continue;

    const ageState = getAgeState(vessel.lastUpdate);
    const insideCoverage = isVesselInsideCoverage(vessel);

    if (
      marker._ageState !== ageState ||
      marker._insideCoverage !== insideCoverage
    ) {
      marker.setStyle(getVesselStyle(ageState, insideCoverage));

      marker._ageState = ageState;
      marker._insideCoverage = insideCoverage;
    }
  }

  updateVesselStatistics();
}, 30000);

// --------------------------------------------------
// VESSEL DETAILS
// --------------------------------------------------

async function loadVesselDetails(mmsi) {
  const container = document.getElementById("objectDetails");

  if (!container) return;

  const selectionId = beginObjectSelection();

  container.innerHTML = "<p>Loading vessel information...</p>";

  try {
    const response = await fetch(`/api/vessel/${encodeURIComponent(mmsi)}`);

    if (!response.ok) {
      throw new Error("Vessel information unavailable");
    }

    const vessel = await response.json();

    if (!isCurrentSelection(selectionId)) return;

    const currentVessel = vessels.get(String(mmsi));

    const insideCoverage = currentVessel
      ? isVesselInsideCoverage(currentVessel)
      : false;

    container.innerHTML = `
      <h4>${escapeHTML(vessel.name || "Unknown vessel")}</h4>

      <p><b>MMSI:</b> ${escapeHTML(vessel.mmsi ?? mmsi)}</p>
      <p><b>Speed:</b> ${escapeHTML(vessel.sog ?? "Unknown")} knots</p>
      <p><b>Course:</b> ${escapeHTML(vessel.cog ?? "Unknown")}°</p>
      <p><b>Heading:</b> ${escapeHTML(vessel.heading ?? "Unknown")}°</p>
      <p><b>Navigation status:</b> ${escapeHTML(vessel.nav_status ?? "Unknown")}</p>
      <p><b>Latitude:</b> ${escapeHTML(vessel.lat ?? "Unknown")}</p>
      <p><b>Longitude:</b> ${escapeHTML(vessel.lon ?? "Unknown")}</p>
      <p><b>Coverage:</b> ${insideCoverage ? "Inside coverage" : "Outside coverage"}</p>
    `;
  } catch (error) {
    if (!isCurrentSelection(selectionId)) return;

    container.textContent = error.message;
  }
}

// --------------------------------------------------
// CLEAR VESSELS
// --------------------------------------------------

export function clearVessels() {
  vessels.clear();
  markers.clear();
  pendingVessels.clear();

  vesselLayer.clearLayers();

  updateVesselStatistics();
}

// --------------------------------------------------
// INITIALIZATION
// --------------------------------------------------

updateVesselStatistics();
fetchCoverageGeometries();
