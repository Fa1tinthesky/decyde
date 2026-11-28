const test = require('node:test');
const assert = require('node:assert');
const RC = require('../replay-core.js');

const P = Date.parse;
const scene = { start: '2024-11-17T05:00:00Z', end: '2024-11-18T04:00:00Z', durationS: 36 };

function hav(a, b) {
  const r = Math.PI / 180, [la1, lo1, la2, lo2] = [a[0] * r, a[1] * r, b[0] * r, b[1] * r];
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

test('simTimeAt maps elapsed seconds linearly and clamps', () => {
  assert.strictEqual(RC.simTimeAt(scene, 18), P('2024-11-17T16:30:00Z'));
  assert.strictEqual(RC.simTimeAt(scene, -5), P(scene.start));
  assert.strictEqual(RC.simTimeAt(scene, 99), P(scene.end));
});

test('elapsedFor is the clamped inverse of simTimeAt', () => {
  assert.strictEqual(RC.elapsedFor(scene, P('2024-11-17T16:30:00Z')), 18);
  assert.strictEqual(RC.elapsedFor(scene, P('2030-01-01T00:00:00Z')), 36);
});

test('pace keyframes make sim time piecewise linear, and elapsedFor inverts it', () => {
  const paced = { ...scene, pace: [[0, '2024-11-17T05:00:00Z'], [10, '2024-11-17T06:00:00Z'], [36, '2024-11-18T04:00:00Z']] };
  assert.strictEqual(RC.simTimeAt(paced, 5), P('2024-11-17T05:30:00Z'));
  assert.strictEqual(RC.simTimeAt(paced, 10), P('2024-11-17T06:00:00Z'));
  assert.strictEqual(RC.elapsedFor(paced, P('2024-11-17T05:30:00Z')), 5);
  assert.strictEqual(RC.simTimeAt(paced, 99), P(scene.end));
  assert.strictEqual(RC.elapsedFor(paced, P('2030-01-01T00:00:00Z')), 36);
});

test('positionAt interpolates and takes ais/sog from the earlier sample', () => {
  const pts = [
    { t: '2024-11-17T00:00:00Z', lat: 0, lon: 0, sog: 10, ais: true },
    { t: '2024-11-17T01:00:00Z', lat: 1, lon: 2, sog: 5, ais: false },
  ];
  const p = RC.positionAt(pts, P('2024-11-17T00:30:00Z'));
  assert.strictEqual(p.lat, 0.5);
  assert.strictEqual(p.lon, 1);
  assert.strictEqual(p.ais, true);
  assert.strictEqual(p.sog, 10);
  assert.deepStrictEqual([RC.positionAt(pts, 0).lat, RC.positionAt(pts, P('2030-01-01T00:00:00Z')).lon], [0, 2]);
});

const events = [
  { t: '2024-11-17T06:00:00Z', kind: 'info', title: 'a' },
  { t: '2024-11-17T07:00:00Z', kind: 'alert', level: 1, title: 'WATCH' },
  { t: '2024-11-17T08:00:00Z', kind: 'alert', level: 3, title: 'ALERT' },
];

test('eventsUntil returns events at or before t in order', () => {
  assert.deepStrictEqual(RC.eventsUntil(events, P('2024-11-17T07:00:00Z')).map(e => e.title), ['a', 'WATCH']);
  assert.strictEqual(RC.eventsUntil(events, P('2024-11-17T05:00:00Z')).length, 0);
});

test('levelAt follows the last alert', () => {
  assert.strictEqual(RC.levelAt(events, P('2024-11-17T05:00:00Z')), 0);
  assert.strictEqual(RC.levelAt(events, P('2024-11-17T07:30:00Z')), 1);
  assert.strictEqual(RC.levelAt(events, P('2024-11-17T09:00:00Z')), 3);
  assert.deepStrictEqual(RC.LEVELS, ['CLEAR', 'WATCH', 'WARNING', 'ALERT']);
});

test('formatClock renders projector clock text', () => {
  assert.strictEqual(RC.formatClock(P('2024-11-17T08:00:00Z')), '17 NOV 2024 · 08:00 UTC');
});

test('next/prev event time step strictly and return null at the ends', () => {
  assert.strictEqual(RC.nextEventT(events, P('2024-11-17T06:00:00Z')), P('2024-11-17T07:00:00Z'));
  assert.strictEqual(RC.prevEventT(events, P('2024-11-17T07:00:00Z')), P('2024-11-17T06:00:00Z'));
  assert.strictEqual(RC.nextEventT(events, P('2024-11-17T08:00:00Z')), null);
  assert.strictEqual(RC.prevEventT(events, P('2024-11-17T06:00:00Z')), null);
});

test('jitter is deterministic and bounded', () => {
  assert.deepStrictEqual(RC.jitter(56, 19, 7, 3), RC.jitter(56, 19, 7, 3));
  for (let s = 0; s < 100; s++) assert.ok(hav([56, 19], RC.jitter(56, 19, s, 3)) <= 3.0001, `seed ${s}`);
  assert.notDeepStrictEqual(RC.jitter(56, 19, 1, 3), RC.jitter(56, 19, 2, 3));
});

test('alertState builds the Verhaert device state body', () => {
  const st = RC.alertState({ level: 3, title: 'ALERT · coast guard dispatched', at: [56.79, 19.85] });
  assert.strictEqual(st.alert_level.value, 3);
  assert.strictEqual(st.alert_message.value, 'ALERT: Coast guard dispatched');
  assert.strictEqual(RC.alertState({ level: 1, title: 'AIS positions jumping' }).alert_message.value, 'WATCH: AIS positions jumping');
  assert.deepStrictEqual(st.ship_location.value, { latitude: 56.79, longitude: 19.85 });
  assert.strictEqual(st.ships_over_cable.value, 1);
  assert.ok(!('ship_location' in RC.alertState({ level: 2, title: 'x' })));
});

test('clearState resets the device to level 0', () => {
  assert.deepStrictEqual(RC.clearState(), {
    alert_level: { value: 0 }, alert_message: { value: 'CLEAR' }, ships_over_cable: { value: 0 },
  });
});

test('alongPath walks a polyline by distance fraction', () => {
  const pts = [[0, 0], [0, 1], [1, 1]]; // two ~equal legs near the equator
  const mid = RC.alongPath(pts, 0.5);
  assert.ok(Math.abs(mid[0]) < 0.01 && Math.abs(mid[1] - 1) < 0.01, `mid ${mid}`);
  assert.deepStrictEqual(RC.alongPath(pts, 0), [0, 0]);
  assert.deepStrictEqual(RC.alongPath(pts, 1), [1, 1]);
  assert.deepStrictEqual(RC.alongPath(pts, 2), [1, 1]);
  const q = RC.alongPath(pts, 0.25);
  assert.ok(Math.abs(q[0]) < 0.01 && Math.abs(q[1] - 0.5) < 0.01, `quarter ${q}`);
});
