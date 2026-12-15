const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const integrationUrl = process.env.TEST_DATABASE_URL;

test('R04 quote input and test policies are explicit and bounded', async () => {
  const { quoteInput } = await import('../dist/modules/rentals/domain/quote.js');
  const id = randomUUID();
  assert.deepEqual(quoteInput({ inventoryItemId: id, periodCode: 'three-hours' }), { inventoryItemId: id, periodCode: 'three-hours' });
  for (const body of [null, [], {}, { inventoryItemId: 'bad', periodCode: 'hour' }, { inventoryItemId: id, periodCode: '__proto__' },
    { inventoryItemId: id, periodCode: 'week' }, { inventoryItemId: id, periodCode: 'hour', amountMinor: 1 }, { inventoryItemId: id, periodCode: 'hour', userId: id }]) assert.throws(() => quoteInput(body));
  const { readRentalTerms, testRentalTerms } = await import('../dist/modules/policies/index.js');
  assert.equal(readRentalTerms({ NODE_ENV: 'production', RENTAL_TEST_TERMS_ENABLED: 'true' }), null);
  assert.equal(readRentalTerms({ RENTAL_TEST_TERMS_ENABLED: 'false' }), null);
  assert.throws(() => readRentalTerms({ RENTAL_TEST_TERMS_ENABLED: 'yes' }));
  assert.equal(testRentalTerms.hash, createHash('sha256').update(testRentalTerms.text).digest('hex'));
});

test('R04 HTTP quotes: period prices, immutable snapshots, privacy, staleness and no reservation',
  { skip: !integrationUrl && 'Requires dedicated migrated PostgreSQL test database' }, async t => {
    const url = new URL(integrationUrl);
    assert.match(url.pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    // Exercise a non-UTC connection even when CI's PostgreSQL defaults to UTC.
    const options = url.searchParams.get('options') ?? '';
    url.searchParams.set('options', `${options} -c timezone=Asia/Yekaterinburg`.trim());
    process.env.DATABASE_URL = url.href;
    process.env.AUTH_DEV_ENABLED = 'true'; process.env.AUTH_RATE_LIMIT_SECRET = 'r04-test-only-secret-not-used-in-production';
    const { createApp } = await import('../dist/create-app.js');
    const { DatabaseService } = await import('../dist/database/database.service.js');
    const db = new DatabaseService(); const c = db.getClient();
    const app = await createApp(); app.useLogger(false);
    let base; let a; let b; let quote;
    const item = await c.inventoryItem.findFirstOrThrow({ where: { status: 'in_service', assignedCellId: { not: null }, product: { published: true } }, orderBy: { id: 'asc' }, include: { product: { include: { tariffs: true, kit: true } }, assignedCell: { include: { locker: { include: { pickupPoint: true } } } } } });
    const hour = item.product.tariffs.find(row => row.periodCode === 'hour' && row.active);
    const three = item.product.tariffs.find(row => row.periodCode === 'three_hours' && row.active);
    const request = (path, method = 'GET', body, token = a?.accessToken) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const create = (periodCode = 'hour', token = a?.accessToken) => request('/api/v1/rental-quotes', 'POST', { inventoryItemId: item.id, periodCode }, token);
    const read = value => request('/api/v1/rental-quotes/' + value.quoteId);
    async function expect(response, status, code) {
      assert.equal(response.status, status, await response.clone().text());
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const data = await response.json();
      if (code) { assert.equal(data.code, code); assert.match(data.requestId, /^[0-9a-f-]{36}$/); }
      return data;
    }
    async function reserveFixture(value) {
      await c.$transaction(async tx => {
        const q = await tx.rentalQuote.findUniqueOrThrow({ where: { id: value.quoteId } });
        const [clock] = await tx.$queryRaw`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`;
        const now = clock.now;
        const rental = await tx.rental.create({ data: { quoteId: q.id, userId: q.userId, inventoryItemId: q.inventoryItemId, productId: q.productId, cellId: q.cellId, pickupPointId: q.pickupPointId,
          periodCode: q.periodCode, durationMinutes: q.durationMinutes, amountMinor: q.amountMinor, currency: q.currency, termsVersion: q.termsVersion, termsHash: q.termsHash, termsAcceptedAt: now,
          snapshot: q.snapshot, reservedAt: now, reservationExpiresAt: new Date(+now + 300000), createdAt: now, updatedAt: now } });
        await tx.inventoryClaim.create({ data: { rentalId: rental.id, inventoryItemId: q.inventoryItemId, cellId: q.cellId, createdAt: now } });
        await tx.rentalEvent.create({ data: { rentalId: rental.id, sequence: 1, type: 'reservation_created', toStatus: 'reserved', actorKind: 'user', actorUserId: q.userId, occurredAt: now, effectiveAt: now } });
        await tx.rentalJob.create({ data: { rentalId: rental.id, kind: 'reservation_expire', expectedVersion: 1, expectedDeadline: rental.reservationExpiresAt, runAt: rental.reservationExpiresAt, maxAttempts: 3, createdAt: now, updatedAt: now } });
      });
    }
    try {
      await app.listen(0, '127.0.0.1'); base = await app.getUrl();
      const password = 'R04 test password 123';
      a = await (await request('/api/v1/auth/dev/register', 'POST', { login: 'r04_first', password }, null)).json();
      b = await (await request('/api/v1/auth/dev/register', 'POST', { login: 'r04_second', password }, null)).json();
      assert.ok(a.accessToken && b.accessToken);
      await t.test('quote times match PostgreSQL epoch milliseconds across time zones', async () => {
        // Numeric epoch values bypass the timestamp decoder used for the API response.
        const [before] = await c.$queryRaw`SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS ms`;
        const value = await expect(await create(), 201);
        const [stored] = await c.$queryRaw`
          SELECT (extract(epoch FROM created_at) * 1000)::bigint AS created,
                 (extract(epoch FROM expires_at) * 1000)::bigint AS expires,
                 floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS observed
          FROM rental_quotes WHERE id = ${value.quoteId}::uuid`;
        const serverTime = Date.parse(value.serverTime);
        assert.ok(before.ms <= stored.created && stored.created <= stored.observed);
        assert.ok(stored.created <= serverTime && serverTime <= stored.observed, 'serverTime outside request window');
        assert.equal(stored.expires - stored.created, 120000n);
        assert.equal(Date.parse(value.expiresAt), Number(stored.expires));
        const reread = await expect(await read(value), 200);
        assert.equal(reread.expiresAt, value.expiresAt);
      });
      await t.test('prices use the entire selected period; quotes never reserve an item', async () => {
        quote = await expect(await create(), 201);
        assert.equal(quote.amountMinor, hour.amountMinor); assert.equal(quote.durationMinutes, 60); assert.equal(quote.currency, 'RUB');
        assert.equal(Date.parse(quote.expiresAt) - Date.parse((await c.rentalQuote.findUniqueOrThrow({ where: { id: quote.quoteId } })).createdAt.toISOString()), 120000);
        await c.tariff.update({ where: { id: three.id }, data: { amountMinor: hour.amountMinor * 3 - 17 } });
        const result = await expect(await create('three-hours'), 201);
        assert.equal(result.amountMinor, hour.amountMinor * 3 - 17); assert.equal(result.durationMinutes, 180);
        const day = await expect(await create('day'), 201); assert.equal(day.durationMinutes, 1440);
        await expect(await create('hour', b.accessToken), 201);
        assert.equal(await c.rental.count(), 0); assert.equal(await c.inventoryClaim.count(), 0); assert.equal(await c.rentalJob.count(), 0);
        await expect(await read(quote), 200);
        const terms = await expect(await request(quote.termsUrl), 200);
        assert.equal(terms.mode, 'test'); assert.equal(terms.hash, quote.termsHash);
        assert.equal(terms.hash, createHash('sha256').update(terms.text).digest('hex'));
        await c.tariff.update({ where: { id: three.id }, data: { amountMinor: three.amountMinor } });
      });
      await t.test('validates transport, authentication and owner privacy', async () => {
        await expect(await create('hour', null), 401, 'AUTH_REQUIRED');
        await expect(await create('hour', a.refreshToken), 401, 'AUTH_REQUIRED');
        for (const body of [{ inventoryItemId: item.id, periodCode: 'hour', amountMinor: 1 }, { inventoryItemId: item.id, periodCode: 'week' }, { inventoryItemId: item.id, periodCode: 'hour', cellId: item.assignedCellId }, { inventoryItemId: item.id, periodCode: 'hour', paid: true }]) await expect(await request('/api/v1/rental-quotes', 'POST', body), 400, 'INVALID_REQUEST');
        await expect(await request('/api/v1/rental-quotes', 'POST', { inventoryItemId: item.productId, periodCode: 'hour' }), 404, 'PRODUCT_NOT_FOUND');
        await expect(await request('/api/v1/rental-quotes/' + quote.quoteId, 'GET', undefined, b.accessToken), 404, 'QUOTE_NOT_FOUND');
        await expect(await request(quote.termsUrl, 'GET', undefined, b.accessToken), 404, 'QUOTE_NOT_FOUND');
        await expect(await request('/api/v1/rental-quotes/' + randomUUID()), 404, 'QUOTE_NOT_FOUND');
        await expect(await request('/api/v1/rental-quotes/' + quote.quoteId + '?userId=' + b.user.userId), 400, 'INVALID_REQUEST');
        await expect(await fetch(base + '/api/v1/rental-quotes', { method: 'POST', headers: { Authorization: `Bearer ${a.accessToken}`, 'Content-Type': 'application/json' }, body: '{broken' }), 400, 'INVALID_REQUEST');
      });
      await t.test('expired quote cannot be used; its original test terms remain readable by owner', async () => {
        const q = await c.rentalQuote.findUniqueOrThrow({ where: { id: quote.quoteId } });
        const createdAt = new Date(Date.now() - 180000);
        const expired = await c.rentalQuote.create({ data: { ...q, id: randomUUID(), createdAt, expiresAt: new Date(+createdAt + 120000) } });
        await expect(await read({ quoteId: expired.id }), 410, 'QUOTE_EXPIRED');
        await expect(await request('/api/v1/rental-quotes/' + expired.id + '/terms'), 200);
      });
      await t.test('maintenance, hidden product and missing active tariff are rejected', async () => {
        await c.inventoryItem.update({ where: { id: item.id }, data: { status: 'maintenance' } }); await expect(await create(), 409, 'ITEM_UNAVAILABLE');
        await c.inventoryItem.update({ where: { id: item.id }, data: { status: item.status } });
        await c.product.update({ where: { id: item.productId }, data: { published: false } }); await expect(await create(), 404, 'PRODUCT_NOT_FOUND');
        await c.product.update({ where: { id: item.productId }, data: { published: true } });
        await c.tariff.update({ where: { id: hour.id }, data: { active: false } }); await expect(await create(), 409, 'TARIFF_UNAVAILABLE');
        await c.tariff.update({ where: { id: hour.id }, data: { active: true } });
      });
      await t.test('changed price, A→B→A revision, kit or terms require a new quote', async () => {
        const old = await expect(await create(), 201);
        await c.tariff.update({ where: { id: hour.id }, data: { amountMinor: hour.amountMinor + 1 } });
        await expect(await read(old), 409, 'QUOTE_STALE');
        await c.tariff.update({ where: { id: hour.id }, data: { amountMinor: hour.amountMinor } });
        await expect(await read(old), 409, 'QUOTE_STALE');
        const fresh = await expect(await create(), 201); await expect(await read(fresh), 200);
        const kit = item.product.kit[0];
        await c.kitItem.update({ where: { id: kit.id }, data: { quantity: kit.quantity + 1 } }); await expect(await read(fresh), 409, 'QUOTE_STALE');
        await c.kitItem.update({ where: { id: kit.id }, data: { quantity: kit.quantity } });
        const { PrismaQuoteStore } = await import('../dist/modules/rentals/infrastructure/prisma-quote-store.js');
        const { AuthService } = await import('../dist/modules/identity/index.js');
        const { testRentalTerms } = await import('../dist/modules/policies/index.js');
        const changed = new PrismaQuoteStore(db, app.get(AuthService), { ...testRentalTerms, version: 'pilot-test-v2' });
        await assert.rejects(changed.read(a.accessToken, fresh.quoteId), error => error.code === 'QUOTE_STALE');
        const stored = await c.rentalQuote.findUniqueOrThrow({ where: { id: old.quoteId } }); assert.equal(stored.amountMinor, hour.amountMinor);
      });
      await t.test('active claim prevents new quotes; consumed quote is reported with the booking API rejecting malformed input', async () => {
        const value = await expect(await create(), 201); await reserveFixture(value);
        await expect(await create(), 409, 'ITEM_UNAVAILABLE'); await expect(await read(value), 409, 'QUOTE_CONSUMED');
        assert.equal((await request('/api/v1/rentals', 'POST', {})).status, 400);
      });
      await t.test('missing test policy and rate limits fail safely', async () => {
        const { PrismaQuoteStore } = await import('../dist/modules/rentals/infrastructure/prisma-quote-store.js');
        const { AuthService } = await import('../dist/modules/identity/index.js');
        const empty = new PrismaQuoteStore(db, app.get(AuthService), null);
        const other = await c.inventoryItem.findFirstOrThrow({ where: { id: { not: item.id }, status: 'in_service', assignedCellId: { not: null } } });
        await assert.rejects(empty.create(a.accessToken, { inventoryItemId: other.id, periodCode: 'hour' }), error => error.code === 'SERVICE_UNAVAILABLE');
        const { NodeAuthCrypto } = await import('../dist/modules/identity/infrastructure/node-auth-crypto.js');
        await c.authRateLimitBucket.deleteMany();
        const key = new NodeAuthCrypto(process.env.AUTH_RATE_LIMIT_SECRET).rateKey(a.user.userId);
        const window = Math.floor(Date.now() / 60000) * 60000;
        await c.authRateLimitBucket.createMany({ data: [0, 1].map(offset => ({ scope: 'quote-create-user', keyHash: key, windowStartedAt: new Date(window + offset * 60000), requestCount: 30, expiresAt: new Date(window + (offset + 1) * 60000) })) });
        const limited = await create(); await expect(limited, 429, 'RATE_LIMITED'); assert.ok(Number(limited.headers.get('retry-after')) > 0);
      });
      await t.test('revoked and blocked sessions cannot create or read proposals', async () => {
        await c.user.update({ where: { id: a.user.userId }, data: { status: 'blocked', blockedAt: new Date() } });
        await expect(await read(quote), 401, 'AUTH_REQUIRED');
        await c.user.update({ where: { id: a.user.userId }, data: { status: 'active', blockedAt: null } });
        await request('/api/v1/auth/sessions/logout', 'POST', {});
        await expect(await read(quote), 401, 'AUTH_REQUIRED');
      });
    } finally {
      await app.close();
      await c.$executeRawUnsafe('TRUNCATE rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes, auth_rate_limit_buckets, identity_audit_events, external_auth_event_receipts, auth_attempts, session_tokens, auth_sessions, user_role_grants, password_credentials, auth_identities, users CASCADE');
      await c.inventoryItem.update({ where: { id: item.id }, data: { status: item.status } });
      await c.product.update({ where: { id: item.productId }, data: { published: item.product.published } });
      for (const tariff of item.product.tariffs) await c.tariff.update({ where: { id: tariff.id }, data: { active: tariff.active, amountMinor: tariff.amountMinor } });
      for (const kit of item.product.kit) await c.kitItem.update({ where: { id: kit.id }, data: { quantity: kit.quantity } });
      await db.onModuleDestroy(); delete process.env.AUTH_DEV_ENABLED; delete process.env.AUTH_RATE_LIMIT_SECRET;
    }
  });
