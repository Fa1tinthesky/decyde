import { updateVessel } from "./vessels.js";

let socket = null;

let reconnectDelay = 2000;

export function connectAIS() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";

  const url = `${protocol}//${window.location.host}/ws/ais`;

  socket = new WebSocket(url);

  socket.onopen = () => {
    console.log("Connected to AIS backend");

    reconnectDelay = 2000;

    const status = document.getElementById("connectionStatus");

    status.textContent = "AIS connected";

    status.classList.add("connected");

    status.classList.remove("error");
  };

  socket.onmessage = (event) => {
    let data;

    try {
      data = JSON.parse(event.data);
    } catch (error) {
      console.error("Invalid AIS JSON:", error);

      return;
    }

    if (data.type === "event") {
      updateVessel(data);
    } else if (data.type === "connection_status") {
      console.log("Backend status:", data);
    } else if (data.type === "error") {
      console.error("AIS error:", data);
    } else {
      console.log("AIS message:", data);
    }
  };

  socket.onerror = (error) => {
    console.error("WebSocket error:", error);
  };

  socket.onclose = () => {
    const status = document.getElementById("connectionStatus");

    status.textContent = "AIS disconnected";

    status.classList.remove("connected");

    status.classList.add("error");

    console.log("Reconnecting to AIS...");

    setTimeout(connectAIS, reconnectDelay);

    reconnectDelay = Math.min(reconnectDelay * 2, 30000);
  };
}
