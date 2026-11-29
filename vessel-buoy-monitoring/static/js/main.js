import {
  vesselLayer,
  cableLayer,
  buoyLayer,
  coverageLayer,
  toggleLayer,
} from "./map.js";

import { loadCables } from "./cables.js";
import { loadBuoys } from "./buoys.js";
import { loadCoverage } from "./coverage.js";
import { connectAIS } from "./websocket.js";

// Load static datasets
async function initializeMap() {
  try {
    await Promise.all([loadCables(), loadBuoys(), loadCoverage()]);

    console.log("Map datasets loaded");
  } catch (error) {
    console.error("Map initialization error:", error);
  }
}

// Map layer controls
document.getElementById("showCables").addEventListener("change", (event) => {
  toggleLayer(cableLayer, event.target.checked);
});

document.getElementById("showBuoys").addEventListener("change", (event) => {
  toggleLayer(buoyLayer, event.target.checked);
});

document.getElementById("showCoverage").addEventListener("change", (event) => {
  toggleLayer(coverageLayer, event.target.checked);
});

document.getElementById("showVessels").addEventListener("change", (event) => {
  toggleLayer(vesselLayer, event.target.checked);
});

// Initialize
initializeMap();
connectAIS();
