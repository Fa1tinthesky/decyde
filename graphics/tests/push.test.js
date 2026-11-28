const test = require('node:test');
const assert = require('node:assert');
const { createPusher } = require('../push.js');

const cfg = { deviceId: 'D1', token: 'T1' };
const alert = { level: 3, title: 'ALERT · coast guard dispatched', at: [56.79, 19.85], push: true };

function fakeFetch(respond) {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, init }); return respond(url, init); };
  f.calls = calls;
  return f;
}
const ok = () => ({ ok: true, status: 200 });

test('push skips events not marked push and makes no call', async () => {
  const f = fakeFetch(ok);
  assert.strictEqual(await createPusher({ fetchImpl: f, cfg }).push({ ...alert, push: false }, 'k'), 'skipped');
  assert.strictEqual(f.calls.length, 0);
});

test('push sends once per run key', async () => {
  const f = fakeFetch(ok), p = createPusher({ fetchImpl: f, cfg });
  assert.strictEqual(await p.push(alert, 's2:1:7'), 'sent');
  assert.strictEqual(await p.push(alert, 's2:1:7'), 'skipped');
  assert.strictEqual(f.calls.length, 1);
});

test('a rejected fetch reports offline without throwing', async () => {
  const f = fakeFetch(() => { throw new Error('net down'); });
  assert.strictEqual(await createPusher({ fetchImpl: f, cfg }).push(alert, 'k'), 'offline');
});

test('a 401 response reports offline', async () => {
  const f = fakeFetch(() => ({ ok: false, status: 401 }));
  assert.strictEqual(await createPusher({ fetchImpl: f, cfg }).push(alert, 'k'), 'offline');
});

test('missing config reports offline', async () => {
  const f = fakeFetch(ok);
  assert.strictEqual(await createPusher({ fetchImpl: f, cfg: undefined }).push(alert, 'k'), 'offline');
  assert.strictEqual(f.calls.length, 0);
});

test('clear sends level 0', async () => {
  const f = fakeFetch(ok);
  assert.strictEqual(await createPusher({ fetchImpl: f, cfg }).clear(), 'sent');
  assert.strictEqual(JSON.parse(f.calls[0].init.body).alert_level.value, 0);
});

test('push targets the Verhaert device state endpoint with the bearer token', async () => {
  const f = fakeFetch(ok);
  await createPusher({ fetchImpl: f, cfg }).push(alert, 'k');
  const { url, init } = f.calls[0];
  assert.strictEqual(url, 'https://verhaert.allthingstalk.io/device/D1/state');
  assert.strictEqual(init.method, 'PUT');
  assert.strictEqual(init.headers.Authorization, 'Bearer T1');
  assert.strictEqual(JSON.parse(init.body).alert_level.value, 3);
});
