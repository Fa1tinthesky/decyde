// Live phone push via Verhaert Connect (AllThingsTalk). Never throws: the replay must not stall on the network.
(function (root) {
  const RC = root.RC || (typeof require !== 'undefined' ? require('./replay-core.js') : null);

  function createPusher({ fetchImpl, cfg, base = 'https://verhaert.allthingstalk.io' }) {
    const sentKeys = new Set();

    async function put(body) {
      if (!cfg || !cfg.deviceId || !cfg.token) return 'offline';
      try {
        const res = await fetchImpl(`${base}/device/${cfg.deviceId}/state`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        return res && res.ok ? 'sent' : 'offline';
      } catch (e) {
        return 'offline';
      }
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
