// Live phone push via Verhaert Connect (AllThingsTalk). Never throws: the replay must not stall on the network.
(function (root) {
  const RC = root.RC || (typeof require !== 'undefined' ? require('./replay-core.js') : null);

  function createPusher({ fetchImpl, cfg, base = 'https://verhaert.allthingstalk.io', timeoutMs = 4000 }) {
    const sentKeys = new Set();
    let chain = Promise.resolve(); // one request at a time, so the device ends on the last state sent

    async function send(body) {
      const ctl = new AbortController();
      let timer;
      const timeout = new Promise((resolve) => { timer = setTimeout(() => { ctl.abort(); resolve('offline'); }, timeoutMs); });
      const request = (async () => {
        try {
          const res = await fetchImpl(`${base}/device/${cfg.deviceId}/state`, {
            method: 'PUT',
            headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: ctl.signal,
          });
          return res && res.ok ? 'sent' : 'offline';
        } catch (e) {
          return 'offline';
        }
      })();
      const result = await Promise.race([request, timeout]);
      clearTimeout(timer);
      return result;
    }

    function put(body) {
      if (!cfg || !cfg.deviceId || !cfg.token) return Promise.resolve('offline');
      const next = chain.then(() => send(body));
      chain = next;
      return next;
    }

    return {
      async push(event, runKey) {
        if (!event || event.push !== true || sentKeys.has(runKey)) return 'skipped';
        if (!cfg) return 'offline';
        sentKeys.add(runKey);
        return put(RC.alertState(event));
      },
      clear: () => put(RC.clearState()),
    };
  }

  root.createPusher = createPusher;
  if (typeof module !== 'undefined' && module.exports) module.exports = { createPusher };
})(typeof globalThis !== 'undefined' ? globalThis : this);
