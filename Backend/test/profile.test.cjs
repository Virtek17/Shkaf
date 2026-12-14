const { test } = require('node:test');
const assert = require('node:assert/strict');
const url = process.env.TEST_DATABASE_URL;

test('A07.3 database outage returns a safe profile error', async () => {
  const previous = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  const { createApp } = await import('../dist/create-app.js');
  const app = await createApp(); app.useLogger(false);
  try {
    await app.listen(0, '127.0.0.1');
    const response = await fetch((await app.getUrl()) + '/api/v1/me', { headers: { Authorization: 'Bearer ' + 'a'.repeat(43) } });
    assert.equal(response.status, 503);
    const data = await response.json();
    assert.equal(data.code, 'SERVICE_UNAVAILABLE');
    assert.deepEqual(Object.keys(data).sort(), ['code', 'message', 'requestId']);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally {
    await app.close();
    if (previous === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previous;
  }
});

test('A07.3 profile validation normalizes fields and rejects privilege fields', async () => {
  const { validateProfilePatch } = await import('../dist/modules/users/domain/profile.js');
  assert.deepEqual(validateProfilePatch({ displayName: '  Александр  ', email: '  ' }, false), { displayName: 'Александр', email: null });
  assert.deepEqual(validateProfilePatch({ displayName: '😀'.repeat(50) }, false), { displayName: '😀'.repeat(50) });
  assert.deepEqual(validateProfilePatch({ rentalReminders: false }, true), { rentalReminders: false });
  for (const value of [null, [], {}, { displayName: '' }, { displayName: 'a'.repeat(51) }, { displayName: 'a\nb' },
    { displayName: 'a\u200bb' }, { email: false }, { email: 'invalid' }, { email: 'x'.repeat(250) + '@a.com' },
    { role: 'operator' }, { userId: 'other' }, { theme: 'dark' }, { password: 'anything' }]) assert.throws(() => validateProfilePatch(value, false));
  for (const value of [{}, { rentalReminders: 'false' }, { rentalReminders: null }, { rentalReminders: false, theme: 'dark' }]) assert.throws(() => validateProfilePatch(value, true));
});

test('A07.3 own profile HTTP, persistence, user isolation and transactional revocation',
  { skip: !url && 'Requires dedicated migrated PostgreSQL test database' }, async t => {
    assert.match(new URL(url).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    process.env.DATABASE_URL = url;
    process.env.AUTH_DEV_ENABLED = 'true'; process.env.AUTH_RATE_LIMIT_SECRET = 'a07-test-only-secret-not-for-production';
    const { createApp } = await import('../dist/create-app.js');
    const { DatabaseService } = await import('../dist/database/database.service.js');
    const db = new DatabaseService(); const c = db.getClient();
    const app = await createApp(); app.useLogger(false);
    let base; let a; let b;
    const password = 'A07 test password 123';
    const request = (path, method = 'GET', body, token = a?.accessToken) => fetch(base + path, { method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    async function expect(response, status, code) {
      assert.equal(response.status, status, await response.clone().text());
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const data = await response.json();
      if (code) { assert.equal(data.code, code); assert.match(data.requestId, /^[0-9a-f-]{36}$/); assert.deepEqual(Object.keys(data).sort(), ['code', 'message', 'requestId']); }
      return data;
    }
    async function lockThenDeny(change) {
      const locked = Promise.withResolvers(); const release = Promise.withResolvers();
      const holder = c.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${a.user.userId}::uuid FOR UPDATE`;
        locked.resolve(); await release.promise; await change(tx);
      }, { timeout: 15000 });
      await locked.promise;
      const saving = request('/api/v1/me', 'PATCH', { displayName: 'Must not be saved' });
      try {
        let waiting = false;
        for (let n = 0; n < 100; n++) {
          const rows = await c.$queryRaw`SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE 'SELECT id FROM users WHERE%'`;
          if (rows.length) { waiting = true; break; }
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        assert.equal(waiting, true, 'Profile request must wait on the user row lock');
      } finally { release.resolve(); await holder; }
      await expect(await saving, 401, 'AUTH_REQUIRED');
      assert.notEqual((await c.user.findUniqueOrThrow({ where: { id: a.user.userId } })).displayName, 'Must not be saved');
    }
    try {
      await app.listen(0, '127.0.0.1'); base = await app.getUrl();
      a = await (await request('/api/v1/auth/dev/register', 'POST', { login: 'profile_a', password }, null)).json();
      b = await (await request('/api/v1/auth/dev/register', 'POST', { login: 'profile_b', password }, null)).json();
      assert.ok(a.accessToken && b.accessToken);
      await t.test('returns only own public fields; patches are normalized and isolated', async () => {
        const initial = await expect(await request('/api/v1/me'), 200);
        assert.deepEqual(initial, { id: a.user.userId, displayName: 'profile_a', email: null, preferences: { rentalReminders: true } });
        const changed = await expect(await request('/api/v1/me', 'PATCH', { displayName: '  Александр ', email: ' alex@example.com ' }), 200);
        assert.equal(changed.displayName, 'Александр'); assert.equal(changed.email, 'alex@example.com');
        assert.equal((await expect(await request('/api/v1/me/preferences', 'PATCH', { rentalReminders: false }), 200)).preferences.rentalReminders, false);
        const other = await expect(await request('/api/v1/me', 'GET', undefined, b.accessToken), 200);
        assert.equal(other.displayName, 'profile_b'); assert.equal(other.preferences.rentalReminders, true);
        await c.userRoleGrant.create({ data: { userId: b.user.userId, role: 'operator', source: 'bootstrap', reason: 'test_fixture' } });
        assert.equal((await expect(await request('/api/v1/me', 'GET', undefined, b.accessToken), 200)).id, b.user.userId);
        await expect(await request('/api/v1/me', 'PATCH', { email: null }), 200);
        assert.equal((await expect(await request('/api/v1/me'), 200)).email, null);
      });
      await t.test('rejects missing credentials, foreign IDs, privilege fields, invalid bodies and query', async () => {
        await expect(await request('/api/v1/me', 'GET', undefined, null), 401, 'AUTH_REQUIRED');
        await expect(await request('/api/v1/me', 'PATCH', { displayName: 'No' }, a.refreshToken), 401, 'AUTH_REQUIRED');
        for (const body of [{ userId: b.user.userId }, { id: b.user.userId }, { role: 'operator' }, { status: 'blocked' }, { theme: 'dark' }, {}, [], { email: 'invalid' }, { displayName: '  ' }]) {
          await expect(await request('/api/v1/me', 'PATCH', body), 400, 'INVALID_REQUEST');
        }
        await expect(await request('/api/v1/me/preferences', 'PATCH', { rentalReminders: 'false' }), 400, 'INVALID_REQUEST');
        await expect(await request('/api/v1/me?userId=' + b.user.userId), 400, 'INVALID_REQUEST');
        await expect(await request('/api/v1/me/' + b.user.userId), 404, 'NOT_FOUND');
        await expect(await fetch(base + '/api/v1/me', { method: 'PATCH', headers: { Authorization: `Bearer ${a.accessToken}`, 'Content-Type': 'application/json' }, body: '{broken' }), 400, 'INVALID_REQUEST');
        await expect(await fetch(base + '/api/v1/me', { method: 'PATCH', headers: { Authorization: `Bearer ${a.accessToken}`, 'Content-Type': 'text/plain' }, body: '{}' }), 400, 'INVALID_REQUEST');
      });
      await t.test('partial concurrent saves do not lose unrelated fields and survive a fresh app', async () => {
        const results = await Promise.all([request('/api/v1/me', 'PATCH', { displayName: 'New name' }), request('/api/v1/me', 'PATCH', { email: 'new@example.com' })]);
        assert.ok(results.every(r => r.status === 200));
        const restarted = await createApp(); restarted.useLogger(false);
        try {
          await restarted.listen(0, '127.0.0.1');
          const response = await fetch((await restarted.getUrl()) + '/api/v1/me', { headers: { Authorization: `Bearer ${a.accessToken}` } });
          const data = await expect(response, 200);
          assert.equal(data.displayName, 'New name'); assert.equal(data.email, 'new@example.com'); assert.equal(data.preferences.rentalReminders, false);
        } finally { await restarted.close(); }
        const preflight = await fetch(base + '/api/v1/me', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'PATCH' } });
        assert.match(preflight.headers.get('access-control-allow-methods'), /PATCH/);
      });
      await t.test('blocked user and disabled identity cannot read or change profile', async () => {
        await c.user.update({ where: { id: a.user.userId }, data: { status: 'blocked', blockedAt: new Date() } });
        await expect(await request('/api/v1/me'), 401, 'AUTH_REQUIRED');
        await expect(await request('/api/v1/me', 'PATCH', { displayName: 'Blocked' }), 401, 'AUTH_REQUIRED');
        await c.user.update({ where: { id: a.user.userId }, data: { status: 'active', blockedAt: null } });
        await c.authIdentity.updateMany({ where: { userId: a.user.userId }, data: { status: 'disabled' } });
        await expect(await request('/api/v1/me/preferences', 'PATCH', { rentalReminders: true }), 401, 'AUTH_REQUIRED');
        await c.authIdentity.updateMany({ where: { userId: a.user.userId }, data: { status: 'active' } });
      });
      await t.test('blocking committed while profile waits prevents the write', async () => {
        await lockThenDeny(tx => tx.user.update({ where: { id: a.user.userId }, data: { status: 'blocked', blockedAt: new Date() } }));
        await c.user.update({ where: { id: a.user.userId }, data: { status: 'active', blockedAt: null } });
      });
      await t.test('revocation committed while profile waits prevents the write', async () => {
        await lockThenDeny(tx => tx.authSession.update({ where: { id: a.user.sessionId }, data: { revokedAt: new Date(), revokeReason: 'test_revoke' } }));
        await expect(await request('/api/v1/me'), 401, 'AUTH_REQUIRED');
        assert.equal((await request('/api/v1/me', 'GET', undefined, b.accessToken)).status, 200);
      });
      await t.test('logout and disabled dev provider deny existing tokens', async () => {
        const logout = await request('/api/v1/auth/sessions/logout', 'POST', {}, b.accessToken); assert.equal(logout.status, 204);
        await expect(await request('/api/v1/me', 'GET', undefined, b.accessToken), 401, 'AUTH_REQUIRED');
        const login = await (await request('/api/v1/auth/dev/login', 'POST', { login: 'profile_b', password }, null)).json();
        process.env.AUTH_DEV_ENABLED = 'false';
        const disabled = await createApp(); disabled.useLogger(false);
        try {
          await disabled.listen(0, '127.0.0.1');
          await expect(await fetch((await disabled.getUrl()) + '/api/v1/me', { headers: { Authorization: `Bearer ${login.accessToken}` } }), 401, 'AUTH_REQUIRED');
        } finally { await disabled.close(); process.env.AUTH_DEV_ENABLED = 'true'; }
      });
      assert.equal((await fetch(base + '/api/v1/products')).status, 200);
    } finally {
      await app.close();
      await c.$executeRawUnsafe('TRUNCATE auth_rate_limit_buckets, identity_audit_events, external_auth_event_receipts, auth_attempts, session_tokens, auth_sessions, user_role_grants, password_credentials, auth_identities, users CASCADE');
      await db.onModuleDestroy(); delete process.env.AUTH_DEV_ENABLED; delete process.env.AUTH_RATE_LIMIT_SECRET;
    }
  });
