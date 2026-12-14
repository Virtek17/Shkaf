const { test } = require('node:test');
const assert = require('node:assert/strict');

test('compiled Nest application serves health over HTTP', async () => {
  const { createApp } = await import('../dist/create-app.js');
  const app = await createApp();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const response = await fetch(`${base}/health`, { headers: { Origin: 'http://localhost:8081' } });
    assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:8081');
    const blocked = await fetch(`${base}/health`, { headers: { Origin: 'https://untrusted.invalid' } });
    assert.equal(blocked.headers.get('access-control-allow-origin'), null);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok', service: 'beri-backend' });
  } finally {
    await app.close();
  }
});
