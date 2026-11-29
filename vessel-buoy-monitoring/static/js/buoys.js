import { buoyLayer } from "./map.js";
import { beginObjectSelection } from "./objectDetails.js";

// --------------------------------------------------
// BUOY STATUS
// --------------------------------------------------

function getBuoyStatus(properties) {
  const status = String(properties.status || "")
    .toLowerCase()
    .trim();

  const operational = properties.is_operational ?? properties.operational;

  // Non-operational takes priority.
  if (
    operational === false ||
    String(operational).toLowerCase() === "false" ||
    ["offline", "non-operational", "inactive"].includes(status)
  ) {
    return "non-operational";
  }

  // Sensor or equipment malfunction.
  if (
    properties.error ||
    properties.problem ||
    status === "error" ||
    status === "problem" ||
    properties.sensor_status === "failed"
  ) {
    return "problem";
  }

  return "operational";
}

// --------------------------------------------------
// COLORS AND LABELS
// --------------------------------------------------

function getBuoyColor(status) {
  const colors = {
    operational: "#22c55e",
    problem: "#ef4444",
    "non-operational": "#171717",
  };

  return colors[status] || "#22c55e";
}

function getBuoyStatusLabel(status) {
  const labels = {
    operational: "Operational",
    problem: "Equipment malfunction",
    "non-operational": "Non-operational",
  };

  return labels[status] || "Unknown";
}

// --------------------------------------------------
// BUOY STATISTICS
// --------------------------------------------------

function updateBuoyStatistics(data) {
  let operational = 0;
  let error = 0;
  let offline = 0;

  for (const feature of data.features || []) {
    const status = getBuoyStatus(feature.properties || {});

    if (status === "operational") {
      operational++;
    } else if (status === "problem") {
      error++;
    } else {
      offline++;
    }
  }

  const elements = {
    buoyOperationalCount: operational,
    buoyErrorCount: error,
    buoyOfflineCount: offline,
    buoyTotalCount: operational + error + offline,
  };

  for (const [id, value] of Object.entries(elements)) {
    const element = document.getElementById(id);

    if (element) {
      element.textContent = value;
    }
  }
}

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
// BUOY POPUP
// --------------------------------------------------

function buoyPopup(properties, status) {
  const name = properties.name || properties.id || "Unknown buoy";

  const error = properties.error || properties.problem;

  return `
    <b>${escapeHTML(name)}</b><br>
    <b>Status:</b> ${escapeHTML(getBuoyStatusLabel(status))}
    ${error ? `<br><b>Error:</b> ${escapeHTML(error)}` : ""}
    ${
      properties.sensor_status
        ? `<br><b>Sensor:</b> ${escapeHTML(properties.sensor_status)}`
        : ""
    }
    ${
      properties.signal_level !== undefined
        ? `<br><b>Signal level:</b> ${escapeHTML(properties.signal_level)}%`
        : ""
    }
  `;
}

// --------------------------------------------------
// BUOY DETAILS
// --------------------------------------------------

function showBuoyDetails(properties, coordinates) {
  const container = document.getElementById("objectDetails");

  if (!container) return;

  // Selecting a buoy invalidates any pending vessel request.
  beginObjectSelection();

  const status = getBuoyStatus(properties);
  const color = getBuoyColor(status);

  const error = properties.error || properties.problem;

  const latitude = coordinates.lat.toFixed(5);
  const longitude = coordinates.lng.toFixed(5);

  container.innerHTML = `
    <h4>${escapeHTML(properties.name || "Unknown buoy")}</h4>

    <p>
      <b>ID:</b>
      ${escapeHTML(properties.id || "Unknown")}
    </p>

    <p>
      <b>Status:</b>
      <strong style="color: ${color}">
        ${escapeHTML(getBuoyStatusLabel(status))}
      </strong>
    </p>

    <hr />

    <p>
      <b>Sensor status:</b>
      ${escapeHTML(properties.sensor_status || "Unknown")}
    </p>

    <p>
      <b>Error:</b>
      ${escapeHTML(error || "None")}
    </p>

    <p>
      <b>Signal level:</b>
      ${escapeHTML(properties.signal_level ?? "Unknown")}
      ${properties.signal_level !== undefined ? "%" : ""}
    </p>

    <p>
      <b>Last update:</b>
      ${escapeHTML(properties.last_update || "Unknown")}
    </p>

    <hr />

    <p>
      <b>Operator:</b>
      ${escapeHTML(properties.operator || "Unknown")}
    </p>

    <p>
      <b>Location:</b>
      ${escapeHTML(properties.location || "Unknown")}
    </p>

    <p>
      <b>Latitude:</b>
      ${latitude}
    </p>

    <p>
      <b>Longitude:</b>
      ${longitude}
    </p>
  `;
}

// --------------------------------------------------
// LOAD BUOYS
// --------------------------------------------------

export async function loadBuoys() {
  try {
    const response = await fetch("/api/buoys");

    if (!response.ok) {
      throw new Error("Could not load buoys");
    }

    const data = await response.json();

    // Update statistics.
    updateBuoyStatistics(data);

    buoyLayer.clearLayers();

    L.geoJSON(data, {
      pointToLayer: function (feature, latlng) {
        const properties = feature.properties || {};

        const status = getBuoyStatus(properties);
        const color = getBuoyColor(status);

        console.log(
          "BUOY:",
          properties.name,
          "STATUS:",
          status,
          "COLOR:",
          color,
        );

        return L.marker(latlng, {
          icon: L.divIcon({
            className: "",
            html: `
              <div
                class="buoy-marker"
                style="background-color: ${color}"
              ></div>
            `,
            iconSize: [14, 14],
            iconAnchor: [7, 7],
          }),
        });
      },

      onEachFeature: function (feature, layer) {
        const properties = feature.properties || {};
        const status = getBuoyStatus(properties);

        layer.bindPopup(buoyPopup(properties, status));

        layer.on("click", function () {
          showBuoyDetails(properties, layer.getLatLng());
        });
      },
    }).addTo(buoyLayer);
  } catch (error) {
    console.error("Buoy loading error:", error);
  }
}
