// A08 test only; guard prevents using the developer's beri database.
const assert = require('node:assert/strict');
require('./test-register.cjs');
(async () => {
  assert.ok(process.env.TEST_DATABASE_URL && process.env.DATABASE_URL === process.env.TEST_DATABASE_URL);
  assert.match(new URL(process.env.TEST_DATABASE_URL).pathname, /^\/beri_c06_test_[a-f0-9]{12}$/);
  process.env.AUTH_DEV_ENABLED = 'true'; process.env.AUTH_RATE_LIMIT_SECRET = 'a08-integration-only-not-a-real-secret';
  const { createApp } = await import('../../Backend/dist/create-app.js');
  const { SessionController } = require('../src/entities/session/model/session-controller.ts');
  const { httpSessionApi } = require('../src/entities/session/api/http-session-api.ts');
  const { ProfileController } = require('../src/entities/user/model/profile-controller.ts');
  const { createHttpProfileRepository } = require('../src/entities/user/api/http-profile-repository.ts');
  const app = await createApp(); app.useLogger(false);
  const storage = { value: null, async read() { return this.value; }, async write(value) { this.value = value; } };
  let unsubscribe;
  function connect() {
    const session = new SessionController(httpSessionApi, storage);
    const profiles = new ProfileController(createHttpProfileRepository(session.authorized));
    unsubscribe = session.subscribe(() => {
      const state = session.getSnapshot();
      profiles.bind(state.status === 'authenticated' ? `${state.user.userId}:${state.user.sessionId}` : null);
    });
    return { session, profiles };
  }
  let account = connect();
  try {
    await app.listen(0, '127.0.0.1'); process.env.EXPO_PUBLIC_API_URL = await app.getUrl();
    await account.session.restore();
    await account.session.signIn('a08_first', 'A08 password 12345', true);
    await account.profiles.reload();
    const firstId = account.profiles.getSnapshot().profile.id;
    await account.profiles.saveProfile({ name: ' Server name ', email: ' first@example.com ' });
    await account.profiles.saveReminders(false);
    assert.equal(account.profiles.getSnapshot().profile.name, 'Server name');
    unsubscribe(); account = connect();
    await account.session.restore(); await account.profiles.reload();
    assert.deepEqual(account.profiles.getSnapshot().profile, { id: firstId, name: 'Server name', email: 'first@example.com', reminders: false });
    const transport = global.fetch;
    try {
      global.fetch = (url, options) => options?.method === 'PATCH' ? Promise.resolve(Response.json({ code: 'SERVICE_UNAVAILABLE' }, { status: 503 })) : transport(url, options);
      await assert.rejects(account.profiles.saveReminders(true));
      assert.equal(account.profiles.getSnapshot().profile.reminders, false);
    } finally { global.fetch = transport; }
    await account.session.logout();
    assert.equal(account.profiles.getSnapshot().profile, null);
    await account.session.signIn('a08_second', 'A08 password 12345', true); await account.profiles.reload();
    assert.notEqual(account.profiles.getSnapshot().profile.id, firstId);
    assert.equal(account.profiles.getSnapshot().profile.name, 'a08_second');
    assert.equal(account.profiles.getSnapshot().profile.reminders, true);
    await httpSessionApi.logout(storage.value.refreshToken);
    await account.profiles.reload();
    assert.equal(account.session.getSnapshot().status, 'guest');
    assert.equal(account.profiles.getSnapshot().profile, null);
    console.log('A08 real HTTP passed: profile load/save, restart persistence, error retention, account switch, revocation clears data.');
  } finally { unsubscribe?.(); await app.close(); }
})().catch(error => { console.error('A08 integration failed:', error?.name ?? 'Error'); process.exitCode = 1; });
