const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SessionController } = require('./session-controller.ts');
const { ApiError } = require('../../../shared/api/client.ts');
const pair = (n = 1, expired = false) => ({ user: { userId: 'user', sessionId: 'session', roles: ['renter'] }, accessToken: `access${n}`, refreshToken: `refresh${n}`, accessExpiresAt: new Date(Date.now() + (expired ? -1 : 600000)).toISOString(), refreshExpiresAt: new Date(Date.now() + 86400000).toISOString() });
function fixture(saved = null) {
  const calls = [];
  const storage = { value: saved, async read() { return this.value; }, async write(value) { this.value = value; } };
  const api = {
    async signIn(login, password, register) { calls.push(['signIn', login, password, register]); return pair(); },
    async refresh(token) { calls.push(['refresh', token]); return pair(2); },
    async current(token) { calls.push(['current', token]); return pair().user; },
    async logout(token) { calls.push(['logout', token]); },
  };
  return { storage, api, calls, controller: new SessionController(api, storage) };
}
test('guest restore and login persist only refresh; login normalized, password unchanged', async () => {
  const f = fixture();
  await f.controller.restore(); assert.equal(f.controller.getSnapshot().status, 'guest');
  await f.controller.signIn(' Tester ', ' password ', true);
  assert.deepEqual(f.calls[0], ['signIn', 'tester', ' password ', true]);
  assert.deepEqual(f.storage.value, { refreshToken: 'refresh1' });
  assert.equal(f.controller.getSnapshot().status, 'authenticated');
  const restored = new SessionController(f.api, f.storage);
  await restored.restore();
  assert.equal(restored.getSnapshot().status, 'authenticated');
  assert.deepEqual(f.storage.value, { refreshToken: 'refresh2' });
});
test('concurrent expired access checks rotate refresh once; each request uses new access', async () => {
  const f = fixture(); f.api.signIn = async () => pair(1, true);
  await f.controller.signIn('tester', 'password', false);
  await Promise.all([f.controller.check(), f.controller.check(), f.controller.check()]);
  assert.equal(f.calls.filter(c => c[0] === 'refresh').length, 1);
  assert.deepEqual(f.calls.filter(c => c[0] === 'current').map(c => c[1]), ['access2', 'access2', 'access2']);
});
test('logout waits for in-flight refresh, revokes newest refresh and prevents queued protected calls', async () => {
  const f = fixture(); await f.controller.signIn('tester', 'password', false);
  let release;
  let attempts = 0;
  f.api.current = async () => { if (attempts++ === 0) throw new ApiError(401); return pair().user; };
  f.api.refresh = async () => { await new Promise(resolve => { release = resolve; }); return pair(3); };
  const check = f.controller.check().catch(() => undefined);
  while (!release) await new Promise(resolve => setImmediate(resolve));
  const logout = f.controller.logout(); release(); await Promise.all([check, logout]);
  assert.deepEqual(f.calls.at(-1), ['logout', 'refresh3']);
  assert.equal(f.controller.getSnapshot().status, 'guest');
  await assert.rejects(f.controller.check());
});
test('offline logout survives restart and never refreshes a session marked for revocation', async () => {
  const f = fixture(); await f.controller.signIn('tester', 'password', false);
  f.api.logout = async () => { throw new Error('offline'); };
  await f.controller.logout();
  assert.equal(f.controller.getSnapshot().status, 'guest');
  assert.deepEqual(f.storage.value, { refreshToken: 'refresh1', revoke: true });
  const restored = new SessionController(f.api, f.storage);
  await restored.restore();
  assert.equal(restored.getSnapshot().status, 'guest');
  assert.equal(f.calls.filter(c => c[0] === 'refresh').length, 0);
  await assert.rejects(restored.signIn('other', 'password', false));
  f.api.logout = async () => undefined;
  await restored.restore(); assert.equal(f.storage.value, null);
});
test('revoked session clears credentials, network failure retains retryable refresh without authenticating', async () => {
  const f = fixture({ refreshToken: 'old' });
  f.api.refresh = async () => { throw new Error('offline'); };
  await f.controller.restore();
  assert.equal(f.controller.getSnapshot().status, 'unavailable');
  assert.equal(f.storage.value.refreshToken, 'old');
  await assert.rejects(f.controller.signIn('tester', 'password', false));
  f.api.refresh = async () => { throw new ApiError(401); };
  await f.controller.restore();
  assert.equal(f.controller.getSnapshot().status, 'guest'); assert.equal(f.storage.value, null);
});
test('storage failure never publishes new tokens and attempts server revocation', async () => {
  const f = fixture();
  f.storage.write = async () => { throw new Error('locked'); };
  await assert.rejects(f.controller.signIn('tester', 'password', false));
  assert.notEqual(f.controller.getSnapshot().status, 'authenticated');
  assert.deepEqual(f.calls.at(-1), ['logout', 'refresh1']);
});
test('denied access and denied refresh clear authenticated state; permissions read from server', async () => {
  const f = fixture(); await f.controller.signIn('tester', 'password', false);
  f.api.current = async () => ({ ...pair().user, roles: [] });
  assert.deepEqual((await f.controller.check()).roles, []);
  f.api.current = f.api.refresh = async () => { throw new ApiError(401); };
  await assert.rejects(f.controller.check());
  assert.equal(f.controller.getSnapshot().status, 'guest'); assert.equal(f.storage.value, null);
});

test('authorized profile requests share refresh and reject work queued for a previous session', async () => {
  const f = fixture(); f.api.signIn = async () => pair(1, true);
  await f.controller.signIn('tester', 'password', false);
  const used = [];
  await Promise.all([1, 2].map(() => f.controller.authorized(async token => { used.push(token); return 'profile'; })));
  assert.deepEqual(used, ['access2', 'access2']);
  assert.equal(f.calls.filter(c => c[0] === 'refresh').length, 1);
  f.api.signIn = async () => ({ ...pair(3), user: { ...pair().user, sessionId: 'session_b' } });
  const logout = f.controller.logout();
  const login = f.controller.signIn('other', 'password', false);
  let called = false;
  const stale = f.controller.authorized(async () => { called = true; });
  await Promise.all([logout, login]); await assert.rejects(stale);
  assert.equal(called, false);
});
