const { test } = require('node:test');
const assert = require('node:assert/strict');

test('defaults are local and environment overrides are validated before startup', async () => {
  const { readServerConfig } = await import('../dist/config/environment.js');
  assert.deepEqual(readServerConfig({}), { host: '127.0.0.1', port: 3000 });
  assert.deepEqual(readServerConfig({ HOST: '0.0.0.0', PORT: '3010' }), { host: '0.0.0.0', port: 3010 });
  for (const PORT of ['', '0', '-1', '3000abc', '1.5', '65536']) {
    assert.throws(() => readServerConfig({ PORT }), /PORT/);
  }
  assert.throws(() => readServerConfig({ HOST: ' ' }), /HOST/);
  assert.throws(() => readServerConfig({ NODE_ENV: 'invalid' }), /NODE_ENV/);
});

test('browser CORS accepts explicit origins and rejects malformed configuration', async () => {
  const { readCorsOrigins } = await import('../dist/config/environment.js');
  assert.ok(readCorsOrigins({}).includes('http://localhost:8081'));
  assert.deepEqual(readCorsOrigins({ CORS_ORIGINS: 'https://app.example.com, http://localhost:8090' }), ['https://app.example.com', 'http://localhost:8090']);
  assert.deepEqual(readCorsOrigins({ CORS_ORIGINS: '' }), []);
  for (const CORS_ORIGINS of ['*', 'https://example.com/path', 'ftp://example.com', 'https://user:password@example.com']) {
    assert.throws(() => readCorsOrigins({ CORS_ORIGINS }));
  }
});
