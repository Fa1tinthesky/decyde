// Pure playback logic for replay.html. Works in the browser (globalThis.RC) and under node --test.
(function (root) {
  const P = (t) => (typeof t === 'number' ? t : Date.parse(t));
  const LEVELS = ['CLEAR', 'WATCH', 'WARNING', 'ALERT'];
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // scene.pace = [[elapsedS, isoTime], ...] keyframes; without it, time runs linearly start→end
  const keys = (scene) => (scene.pace || [[0, scene.start], [scene.durationS, scene.end]]).map(([e, t]) => [e, P(t)]);

  function simTimeAt(scene, elapsedS) {
    const k = keys(scene), e = clamp(elapsedS, 0, scene.durationS);
    for (let i = 1; i < k.length; i++) {
      if (e <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (e - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
    }
    return k[k.length - 1][1];
  }

  function elapsedFor(scene, tMs) {
    const k = keys(scene), t = clamp(tMs, k[0][1], k[k.length - 1][1]);
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i][1]) return k[i - 1][0] + ((k[i][0] - k[i - 1][0]) * (t - k[i - 1][1])) / (k[i][1] - k[i - 1][1]);
    }
    return scene.durationS;
  }

  function positionAt(pts, tMs) {
    if (tMs <= P(pts[0].t)) return pick(pts[0], pts[0], 0);
    for (let i = 1; i < pts.length; i++) {
      const t1 = P(pts[i].t);
      if (tMs <= t1) {
        const t0 = P(pts[i - 1].t);
        return pick(pts[i - 1], pts[i], (tMs - t0) / (t1 - t0 || 1));
      }
    }
    const last = pts[pts.length - 1];
    return pick(last, last, 0);
  }

  function pick(a, b, f) {
    return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, sog: a.sog, ais: a.ais };
  }

  const eventsUntil = (events, tMs) => events.filter((e) => P(e.t) <= tMs);

  function levelAt(events, tMs) {
    const alerts = eventsUntil(events, tMs).filter((e) => e.kind === 'alert');
    return alerts.length ? alerts[alerts.length - 1].level : 0;
  }

  function formatClock(tMs) {
    const d = new Date(tMs), p = (n) => String(n).padStart(2, '0');
    return `${p(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
  }

  function nextEventT(events, tMs) {
    const e = events.find((x) => P(x.t) > tMs);
    return e ? P(e.t) : null;
  }

  function prevEventT(events, tMs) {
    const before = events.filter((x) => P(x.t) < tMs);
    return before.length ? P(before[before.length - 1].t) : null;
  }

  // Deterministic offset within `km` (mulberry32 on the seed).
  function jitter(lat, lon, seed, km) {
    let s = (seed * 2654435761) >>> 0;
    const rnd = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ang = rnd() * 2 * Math.PI, dist = Math.sqrt(rnd()) * km * 0.999;
    return [lat + (dist * Math.cos(ang)) / 111.2, lon + (dist * Math.sin(ang)) / (111.2 * Math.cos((lat * Math.PI) / 180))];
  }

  function alertState(event) {
    const lv = LEVELS[event.level];
    let text = event.title.startsWith(`${lv} · `) ? event.title.slice(lv.length + 3) : event.title; // titles carry the level for the feed
    text = text[0].toUpperCase() + text.slice(1);
    const st = {
      alert_level: { value: event.level },
      alert_message: { value: `${lv}: ${text}` },
      ships_over_cable: { value: 1 },
    };
    if (event.at) st.ship_location = { value: { latitude: event.at[0], longitude: event.at[1] } };
    return st;
  }

  const clearState = () => ({ alert_level: { value: 0 }, alert_message: { value: 'CLEAR' }, ships_over_cable: { value: 0 } });

  // point at fraction f (0..1) of a [lat, lon] polyline's length (equirectangular, fine at map scale)
  function alongPath(pts, f) {
    const d = (a, b) => Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180));
    const legs = pts.slice(1).map((p, i) => d(pts[i], p)), total = legs.reduce((x, y) => x + y, 0);
    let s = clamp(f, 0, 1) * total;
    for (let i = 0; i < legs.length; i++) {
      if (s <= legs[i] || i === legs.length - 1) {
        const k = legs[i] ? Math.min(1, s / legs[i]) : 1, a = pts[i], b = pts[i + 1];
        return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      }
      s -= legs[i];
    }
    return pts[pts.length - 1].slice();
  }

  const RC = { alongPath, LEVELS, simTimeAt, elapsedFor, positionAt, eventsUntil, levelAt, formatClock, nextEventT, prevEventT, jitter, alertState, clearState };
  root.RC = RC;
  if (typeof module !== 'undefined' && module.exports) module.exports = RC;
})(typeof globalThis !== 'undefined' ? globalThis : this);
