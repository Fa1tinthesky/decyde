import { coverageLayer } from "./map.js";

export async function loadCoverage() {
  try {
    const response = await fetch("/api/coverage");

    if (!response.ok) {
      throw new Error("Could not load coverage");
    }

    const data = await response.json();

    coverageLayer.clearLayers();

    L.geoJSON(data, {
      style: {
        color: "#7b61ff",
        fillColor: "#7b61ff",
        fillOpacity: 0.15,
        weight: 2,
      },
    }).addTo(coverageLayer);
  } catch (error) {
    console.error("Coverage loading error:", error);
  }
}
