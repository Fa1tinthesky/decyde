import { cableLayer } from "./map.js";

const CABLE_COLORS = {
  power: "#ef4444", // Red
  telecom: "#8b5cf6", // Purple
  default: "#64748b", // Grey
};

export async function loadCables() {
  try {
    const response = await fetch("/api/cables");

    if (!response.ok) {
      throw new Error("Could not load cables");
    }

    const data = await response.json();

    cableLayer.clearLayers();

    L.geoJSON(data, {
      style: function (feature) {
        const properties = feature.properties || {};

        const type = String(
          properties.type || properties.cable_type || properties.category || "",
        ).toLowerCase();

        let color = CABLE_COLORS.default;

        if (type.includes("power")) {
          color = CABLE_COLORS.power;
        } else if (type.includes("telecom")) {
          color = CABLE_COLORS.telecom;
        }

        return {
          color,
          weight: 3,
          opacity: 0.9,
        };
      },

      onEachFeature: function (feature, layer) {
        const properties = feature.properties || {};

        const name = properties.name || properties.id || "Unknown cable";

        layer.bindPopup(`<b>${escapeHTML(name)}</b>`);
      },
    }).addTo(cableLayer);
  } catch (error) {
    console.error("Cable loading error:", error);
  }
}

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
