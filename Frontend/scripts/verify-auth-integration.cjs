// Explicit integration check only; never runs against the developer's beri database.
const assert = require('node:assert/strict');
require('./test-register.cjs');
(async () => {
  assert.ok(process.env.TEST_DATABASE_URL && process.env.DATABASE_URL === process.env.TEST_DATABASE_URL);
  assert.match(new URL(process.env.TEST_DATABASE_URL).pathname, /^\/beri_c06_test_[a-f0-9]{12}$/);
  process.env.AUTH_DEV_ENABLED = 'true';
  process.env.AUTH_RATE_LIMIT_SECRET = 'a06-integration-only-not-a-real-secret';
  const { createApp } = await import('../../Backend/dist/create-app.js');
  const { SessionController } = require('../src/entities/session/model/session-controller.ts');
  const { httpSessionApi } = require('../src/entities/session/api/http-session-api.ts');
  const app = await createApp(); app.useLogger(false);
  try {
    await app.listen(0, '127.0.0.1');
    process.env.EXPO_PUBLIC_API_URL = await app.getUrl();
    const storage = { value: null, async read() { return this.value; }, async write(value) { this.value = value; } };
    const first = new SessionController(httpSessionApi, storage);
    await first.restore();
    await first.signIn('a06_mobile', 'A06 test password 123', true);
    const old = storage.value.refreshToken;
    const firstUser = await first.check();
    const restarted = new SessionController(httpSessionApi, storage);
    await restarted.restore();
    assert.equal(restarted.getSnapshot().user.userId, firstUser.userId);
    assert.notEqual(storage.value.refreshToken, old);
    await Promise.all([restarted.check(), restarted.check()]);
    await restarted.logout();
    assert.equal(storage.value, null);
    await assert.rejects(restarted.check());
    await assert.rejects(first.signIn('a06_other', 'A06 test password 123', true));
    const newLogin = new SessionController(httpSessionApi, storage);
    await newLogin.restore();
    await newLogin.signIn('a06_mobile', 'A06 test password 123', false);
    const token = storage.value.refreshToken;
    await httpSessionApi.refresh(token);
    await assert.rejects(httpSessionApi.refresh(token), error => error.status === 401);
    await assert.rejects(newLogin.check(), error => error.status === 401);
    assert.equal(newLogin.getSnapshot().status, 'guest');
    console.log('A06 real HTTP integration passed: register, check, restart, rotate, concurrent check, logout, login, replay rejection.');
  } finally { await app.close(); }
})().catch(error => { console.error('A06 integration failed:', error?.name ?? 'Error'); process.exitCode = 1; });
