const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

test('A04 configuration and transport reject unsafe values', async () => {
  const { readAuthConfig } = await import('../dist/config/auth-environment.js');
  assert.equal(readAuthConfig({}).devEnabled, false);
  assert.throws(() => readAuthConfig({ AUTH_DEV_ENABLED: 'yes' }));
  assert.throws(() => readAuthConfig({ AUTH_DEV_ENABLED: 'true' }));
  assert.throws(() => readAuthConfig({ NODE_ENV: 'production', AUTH_DEV_ENABLED: 'true', AUTH_RATE_LIMIT_SECRET: 'x'.repeat(32) }));
  const { credentials, bearer } = await import('../dist/modules/identity/controllers/auth-validation.js');
  assert.equal(credentials({ login: '  Tester_1 ', password: ' strong password ' }).login, 'tester_1');
  for (const value of [null, [], { login: 'ab', password: 'long password' }, { login: 'good', password: 'short' },
    { login: 'good', password: 'a'.repeat(129) }, { login: 'good', password: 'long password', role: 'operator' }, { login: ['good'], password: 'long password' }]) {
    assert.throws(() => credentials(value));
  }
  assert.throws(() => bearer('Basic abc'));
});

test('A04 password KDF uses random salts and preserves password spaces', async () => {
  const { NodeAuthCrypto } = await import('../dist/modules/identity/infrastructure/node-auth-crypto.js');
  const crypto = new NodeAuthCrypto('test-secret');
  const passwordHash = await crypto.hashPassword(' password with spaces ');
  assert.notEqual(passwordHash, await crypto.hashPassword(' password with spaces '));
  const credential = { passwordHash, hashVersion: 1 };
  assert.equal(await crypto.verifyPassword(' password with spaces ', credential), true);
  assert.equal(await crypto.verifyPassword('password with spaces', credential), false);
  assert.equal(await crypto.verifyPassword(' password with spaces ', null), false);
});

test('A04 dev endpoints are disabled by default and database failures are safe', async () => {
  const { createApp } = await import('../dist/create-app.js');
  const previous = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  const app = await createApp();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const response = await fetch(base + '/api/v1/auth/dev/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'tester', password: 'long test password' }) });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).code, 'DEV_AUTH_DISABLED');
    const refresh = await fetch(base + '/api/v1/auth/sessions/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: 'a'.repeat(43) }) });
    assert.equal(refresh.status, 503);
    const data = await refresh.json();
    assert.equal(data.code, 'SERVICE_UNAVAILABLE');
    assert.deepEqual(Object.keys(data).sort(), ['code', 'message', 'requestId']);
  } finally {
    await app.close();
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});

const integrationUrl = process.env.TEST_DATABASE_URL;
test('A04 HTTP sessions, concurrency, revocation and rate limits on PostgreSQL',
  { skip: !integrationUrl && 'Requires dedicated migrated PostgreSQL test database' }, async t => {
    assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    process.env.DATABASE_URL = integrationUrl;
    process.env.AUTH_DEV_ENABLED = 'true';
    process.env.AUTH_RATE_LIMIT_SECRET = 'a04-test-only-secret-not-used-outside-tests';
    const { createApp } = await import('../dist/create-app.js');
    const { DatabaseService } = await import('../dist/database/database.service.js');
    const database = new DatabaseService();
    const client = database.getClient();
    const catalog = await client.inventoryItem.findMany({ orderBy: { id: 'asc' } });
    const app = await createApp();
    const password = ' my test password 123 ';
    let base;
    let first;
    const request = (path, body, accessToken) => fetch(base + '/api/v1/auth/' + path, {
      method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const resetLimits = () => client.authRateLimitBucket.deleteMany();
    const login = (name = 'a04_tester') => request('dev/login', { login: name, password });
    async function expectError(response, status, code) {
      assert.equal(response.status, status, await response.clone().text());
      const data = await response.json();
      assert.equal(data.code, code);
      assert.match(data.requestId, /^[a-f0-9-]{36}$/);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return data;
    }
    try {
      await app.listen(0, '127.0.0.1'); base = await app.getUrl();
      await t.test('registration normalizes login; stores hashes; grants only renter; duplicate is atomic', async () => {
        await expectError(await request('dev/register', { login: 'a04_tester', password, role: 'operator' }), 400, 'INVALID_REQUEST');
        const response = await request('dev/register', { login: ' A04_TESTER ', password });
        assert.equal(response.status, 201, await response.clone().text()); first = await response.json();
        assert.deepEqual(first.user.roles, ['renter']);
        assert.equal(response.headers.get('cache-control'), 'no-store');
        const identity = await client.authIdentity.findUnique({ where: { provider_subject: { provider: 'dev_password', subject: 'a04_tester' } }, include: { passwordCredential: true } });
        assert.match(identity.passwordCredential.passwordHash, /^scrypt-v1\$/);
        assert.equal(JSON.stringify(identity).includes(password), false);
        const tokens = await client.sessionToken.findMany();
        assert.equal(tokens.length, 2);
        assert.ok(tokens.some(row => row.tokenHash === createHash('sha256').update(first.accessToken).digest('hex')));
        assert.equal(JSON.stringify(tokens).includes(first.refreshToken), false);
        await expectError(await request('dev/register', { login: 'a04_tester', password }), 409, 'LOGIN_UNAVAILABLE');
        assert.equal(await client.user.count(), 1);
        assert.equal((await client.user.findUnique({ where: { id: first.user.userId } })).rentalReminders, true);
        const races = await Promise.all([1, 2].map(() => request('dev/register', { login: 'a04_race', password })));
        assert.deepEqual(races.map(r => r.status).sort(), [201, 409]);
        assert.equal(await client.user.count(), 2);
      });
      await t.test('wrong and missing credentials have the same error; malformed input is rejected', async () => {
        await expectError(await fetch(base + '/api/v1/auth/dev/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken' }), 400, 'INVALID_REQUEST');
        await expectError(await fetch(base + '/api/v1/auth/dev/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'test', password: 'x'.repeat(110000) }) }), 413, 'INVALID_REQUEST');
        await expectError(await request('dev/login', { login: 'a04_tester', password: 'wrong password' }), 401, 'INVALID_CREDENTIALS');
        await expectError(await login('a04_missing'), 401, 'INVALID_CREDENTIALS');
        await expectError(await request('sessions/current'), 401, 'AUTH_REQUIRED');
        await expectError(await request('sessions/refresh', { refreshToken: first.accessToken }), 401, 'AUTH_REQUIRED');
        const preflight = await fetch(base + '/api/v1/auth/dev/login', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
        assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
      });
      await resetLimits();
      await t.test('parallel logins cannot exceed three active sessions; rejected sessions do not evict', async () => {
        const responses = await Promise.all([1, 2, 3, 4].map(() => login()));
        assert.deepEqual(responses.map(r => r.status).sort(), [200, 200, 409, 409]);
        assert.equal(await client.authSession.count({ where: { userId: first.user.userId, revokedAt: null } }), 3);
        assert.equal((await request('sessions/current', undefined, first.accessToken)).status, 200);
      });
      await t.test('a new application instance restores sessions; disabled dev provider rejects existing tokens', async () => {
        const restored = await createApp();
        try {
          await restored.listen(0, '127.0.0.1');
          const response = await fetch((await restored.getUrl()) + '/api/v1/auth/sessions/current', { headers: { Authorization: `Bearer ${first.accessToken}` } });
          assert.equal(response.status, 200);
          assert.equal((await response.json()).userId, first.user.userId);
        } finally { await restored.close(); }
        process.env.AUTH_DEV_ENABLED = 'false';
        const disabled = await createApp();
        try {
          await disabled.listen(0, '127.0.0.1');
          const response = await fetch((await disabled.getUrl()) + '/api/v1/auth/sessions/current', { headers: { Authorization: `Bearer ${first.accessToken}` } });
          assert.equal(response.status, 401);
        } finally { await disabled.close(); process.env.AUTH_DEV_ENABLED = 'true'; }
      });
      await t.test('refresh rotates once; replay revokes that family, other devices remain valid', async () => {
        const rotated = await request('sessions/refresh', { refreshToken: first.refreshToken });
        assert.equal(rotated.status, 200, await rotated.clone().text());
        const next = await rotated.json();
        assert.notEqual(next.refreshToken, first.refreshToken);
        await expectError(await request('sessions/refresh', { refreshToken: first.refreshToken }), 401, 'AUTH_REQUIRED');
        await expectError(await request('sessions/current', undefined, next.accessToken), 401, 'AUTH_REQUIRED');
        const other = await client.authSession.count({ where: { userId: first.user.userId, revokedAt: null } });
        assert.equal(other, 2);
        const logged = await login(); assert.equal(logged.status, 200); first = await logged.json();
        const parallel = await Promise.all([1, 2].map(() => request('sessions/refresh', { refreshToken: first.refreshToken })));
        assert.deepEqual(parallel.map(r => r.status).sort(), [200, 401]);
        const winner = await parallel.find(r => r.status === 200).json();
        await expectError(await request('sessions/current', undefined, winner.accessToken), 401, 'AUTH_REQUIRED');
      });
      await t.test('logout all invalidates refresh/access; current logout is repeatable with refresh', async () => {
        first = await (await login()).json();
        assert.equal((await request('sessions/logout-all', {}, first.accessToken)).status, 204);
        await expectError(await request('sessions/current', undefined, first.accessToken), 401, 'AUTH_REQUIRED');
        await expectError(await request('sessions/refresh', { refreshToken: first.refreshToken }), 401, 'AUTH_REQUIRED');
        first = await (await login()).json();
        for (let n = 0; n < 2; n++) assert.equal((await request('sessions/logout', { refreshToken: first.refreshToken })).status, 204);
        await expectError(await request('sessions/current', undefined, first.accessToken), 401, 'AUTH_REQUIRED');
      });
      await resetLimits();
      await t.test('blocking user, disabling identity and revoking role take effect immediately', async () => {
        first = await (await login()).json();
        await client.userRoleGrant.updateMany({ where: { userId: first.user.userId, revokedAt: null }, data: { revokedAt: new Date() } });
        assert.deepEqual((await (await request('sessions/current', undefined, first.accessToken)).json()).roles, []);
        await client.user.update({ where: { id: first.user.userId }, data: { status: 'blocked', blockedAt: new Date() } });
        await expectError(await login(), 401, 'INVALID_CREDENTIALS');
        await expectError(await request('sessions/current', undefined, first.accessToken), 401, 'AUTH_REQUIRED');
        await expectError(await request('sessions/refresh', { refreshToken: first.refreshToken }), 401, 'AUTH_REQUIRED');
        await client.user.update({ where: { id: first.user.userId }, data: { status: 'active', blockedAt: null } });
        await client.authIdentity.updateMany({ where: { userId: first.user.userId }, data: { status: 'disabled' } });
        await expectError(await request('sessions/current', undefined, first.accessToken), 401, 'AUTH_REQUIRED');
        await expectError(await login(), 401, 'INVALID_CREDENTIALS');
        await client.authIdentity.updateMany({ where: { userId: first.user.userId }, data: { status: 'active' } });
      });
      await t.test('persisted limits survive a new store and do not trust forwarded IP headers', async () => {
        await resetLimits();
        for (let n = 0; n < 10; n++) await expectError(await request('dev/login', { login: 'a04_missing', password }), 401, 'INVALID_CREDENTIALS');
        const limited = await request('dev/login', { login: 'a04_missing', password });
        await expectError(limited, 429, 'RATE_LIMITED');
        assert.ok(Number(limited.headers.get('retry-after')) > 0);
        const { PrismaAuthStore } = await import('../dist/modules/identity/infrastructure/prisma-auth-store.js');
        const { NodeAuthCrypto } = await import('../dist/modules/identity/infrastructure/node-auth-crypto.js');
        const key = new NodeAuthCrypto(process.env.AUTH_RATE_LIMIT_SECRET).rateKey('a04_missing');
        assert.ok(await new PrismaAuthStore(database).takeLimit('credentials-login', key, 10, 15 * 60_000) > 0);
        assert.equal((await client.authRateLimitBucket.findMany()).some(row => row.keyHash.includes('missing')), false);
        await resetLimits();
        const ipKey = new NodeAuthCrypto(process.env.AUTH_RATE_LIMIT_SECRET).rateKey('127.0.0.1');
        for (let n = 0; n < 30; n++) await new PrismaAuthStore(database).takeLimit('credentials-ip', ipKey, 30, 15 * 60_000);
        const spoof = await fetch(base + '/api/v1/auth/dev/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.1' }, body: JSON.stringify({ login: 'a04_tester', password }) });
        await expectError(spoof, 429, 'RATE_LIMITED');
      });
      await t.test('expired access, idle and absolute deadlines are rejected', async () => {
        await resetLimits();
        const identity = await client.authIdentity.findFirst({ where: { userId: first.user.userId } });
        const { NodeAuthCrypto } = await import('../dist/modules/identity/infrastructure/node-auth-crypto.js');
        const crypto = new NodeAuthCrypto(process.env.AUTH_RATE_LIMIT_SECRET);
        for (const days of [0.01, 31, 91]) {
          const createdAt = new Date(Date.now() - days * 86400_000);
          const absoluteExpiresAt = new Date(+createdAt + 90 * 86400_000);
          const tokens = crypto.tokens(createdAt, absoluteExpiresAt);
          await client.authSession.create({ data: { userId: identity.userId, identityId: identity.id, createdAt, lastRefreshedAt: createdAt,
            absoluteExpiresAt, idleExpiresAt: tokens.refreshExpiresAt, tokens: { create: [
              { kind: 'access', tokenHash: tokens.accessHash, issuedAt: createdAt, expiresAt: tokens.accessExpiresAt },
              { kind: 'refresh', tokenHash: tokens.refreshHash, issuedAt: createdAt, expiresAt: tokens.refreshExpiresAt },
            ] } } });
          await expectError(await request('sessions/current', undefined, tokens.accessToken), 401, 'AUTH_REQUIRED');
          if (days > 1) await expectError(await request('sessions/refresh', { refreshToken: tokens.refreshToken }), 401, 'AUTH_REQUIRED');
        }
      });
      assert.ok(await client.identityAuditEvent.count({ where: { action: 'refresh_replay' } }) >= 2);
      assert.deepEqual(await client.inventoryItem.findMany({ orderBy: { id: 'asc' } }), catalog);
      assert.equal((await fetch(base + '/api/v1/products')).status, 200);
    } finally {
      await app.close();
      // Guarded throwaway database only; remove all identity fixtures so A03 tests can assert users=0.
      await client.$executeRawUnsafe('TRUNCATE auth_rate_limit_buckets, identity_audit_events, external_auth_event_receipts, auth_attempts, session_tokens, auth_sessions, user_role_grants, password_credentials, auth_identities, users CASCADE');
      await database.onModuleDestroy();
      delete process.env.AUTH_DEV_ENABLED; delete process.env.AUTH_RATE_LIMIT_SECRET;
    }
  });
