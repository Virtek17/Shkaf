const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const integrationUrl = process.env.TEST_DATABASE_URL;

test('R05 strict consent, canonical UUIDs and idempotency input', async () => {
  const { bookingInput } = await import('../dist/modules/rentals/domain/booking.js');
  const id = randomUUID();
  assert.equal(bookingInput({ quoteId: id.toUpperCase(), acceptedTermsVersion: 'pilot-test-v1', acceptedTerms: true }).quoteId, id);
  for (const body of [null, [], {}, { quoteId: id, acceptedTermsVersion: 'pilot-test-v1', acceptedTerms: false },
    { quoteId: id, acceptedTermsVersion: '', acceptedTerms: true }, { quoteId: id, acceptedTermsVersion: 'pilot-test-v1', acceptedTerms: true, paid: true }]) assert.throws(() => bookingInput(body));
});

test('R05 atomic reservation, concurrent competition, replay, ownership and rollback', { skip: !integrationUrl && 'Requires dedicated PostgreSQL' }, async t => {
  assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
  process.env.CORS_ORIGINS = 'http://localhost:8090';
  process.env.DATABASE_URL = integrationUrl; process.env.AUTH_DEV_ENABLED = 'true'; process.env.AUTH_RATE_LIMIT_SECRET = 'r05-test-secret-only-not-for-production';
  const { createApp } = await import('../dist/create-app.js');
  const { DatabaseService } = await import('../dist/database/database.service.js');
  const db = new DatabaseService(); const c = db.getClient();
  let app = await createApp(); app.useLogger(false); let base; let a; let b;
  const items = await c.inventoryItem.findMany({ where: { status: 'in_service', assignedCellId: { not: null }, product: { published: true } }, orderBy: { id: 'asc' }, include: { product: { include: { tariffs: true } }, assignedCell: { include: { locker: true } } } });
  assert.ok(items.length >= 6);
  const send = (path, method = 'GET', body, token = a?.accessToken, key) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(key ? { 'Idempotency-Key': key } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  async function result(response, status, code) {
    const body = await response.json(); assert.equal(response.status, status, JSON.stringify(body));
    if (code) assert.equal(body.code, code);
    if (response.url.includes('/rentals')) assert.equal(response.headers.get('cache-control'), 'no-store');
    return body;
  }
  async function databaseNow() { const [row] = await c.$queryRaw`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`; return row.now; }
  async function waitPast(deadline) {
    for (let attempt = 0; attempt < 250; attempt++) {
      if (await databaseNow() >= deadline) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail('database deadline did not pass');
  }
  const quote = async (item = items[0], token = a.accessToken) => result(await send('/api/v1/rental-quotes', 'POST', { inventoryItemId: item.id, periodCode: 'hour' }, token), 201);
  const body = q => ({ quoteId: q.quoteId, acceptedTermsVersion: q.termsVersion, acceptedTerms: true });
  const book = (q, key = randomUUID(), token = a.accessToken) => send('/api/v1/rentals', 'POST', body(q), token, key);
  async function start() {
    await app.listen(0, '127.0.0.1'); base = await app.getUrl(); }
  try {
    await start();
    const preflight = await fetch(base + '/api/v1/rentals', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8090', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type,idempotency-key' } });
    assert.equal(preflight.status, 204); assert.match(preflight.headers.get('access-control-allow-headers').toLowerCase(), /idempotency-key/);
    a = await result(await send('/api/v1/auth/dev/register', 'POST', { login: 'booking_a', password: 'booking-test-password-a' }, null), 201);
    b = await result(await send('/api/v1/auth/dev/register', 'POST', { login: 'booking_b', password: 'booking-test-password-b' }, null), 201);
    await t.test('format/auth errors do not register keys; foreign quotes never disclose owner', async () => {
      const q = await quote(); const key = randomUUID();
      await result(await book(q, key, null), 401, 'AUTH_REQUIRED');
      await result(await book(q, key, a.refreshToken), 401, 'AUTH_REQUIRED');
      await result(await send('/api/v1/rentals', 'POST', body(q)), 400, 'INVALID_REQUEST');
      await result(await send('/api/v1/rentals', 'POST', body(q), a.accessToken, 'bad'), 400, 'INVALID_REQUEST');
      for (const invalid of [{ ...body(q), acceptedTerms: false }, { ...body(q), amountMinor: 0 }, { ...body(q), userId: b.user.userId }]) await result(await send('/api/v1/rentals', 'POST', invalid, a.accessToken, key), 400, 'INVALID_REQUEST');
      await result(await send('/api/v1/rentals?userId=' + b.user.userId, 'POST', body(q), a.accessToken, key), 400, 'INVALID_REQUEST');
      assert.equal(await c.rentalRequest.count(), 0);
      const foreignKey = randomUUID(); const foreign = await result(await book(q, foreignKey, b.accessToken), 404, 'QUOTE_NOT_FOUND');
      assert.deepEqual(await result(await book(q, foreignKey, b.accessToken), 404), foreign);
      await result(await book({ ...q, quoteId: randomUUID() }, randomUUID(), b.accessToken), 404, 'QUOTE_NOT_FOUND');
      const mismatchKey = randomUUID();
      const mismatch = await result(await send('/api/v1/rentals', 'POST', { ...body(q), acceptedTermsVersion: 'other-v1' }, a.accessToken, mismatchKey), 409, 'TERMS_MISMATCH');
      assert.deepEqual(Object.keys(mismatch).sort(), ['code', 'message', 'requestId']);
      assert.equal(mismatch.message, 'Подтвердите версию условий предложения.');
      const saved = await c.rentalRequest.findFirstOrThrow({ where: { userId: a.user.userId, idempotencyKey: mismatchKey } });
      assert.equal(saved.outcome, 'rejected');
      assert.equal(saved.httpStatus, 409);
      assert.deepEqual(saved.responseBody, mismatch);
      assert.deepEqual(await result(await send('/api/v1/rentals', 'POST', { ...body(q), acceptedTermsVersion: 'other-v1' }, a.accessToken, mismatchKey), 409), mismatch);
      await result(await book(q, mismatchKey), 409, 'IDEMPOTENCY_CONFLICT');
    });
    await t.test('two users compete: exactly one graph commits and catalog/counts exclude claimed item', async () => {
      const qa = await quote(); const qb = await quote(items[0], b.accessToken);
      const pointBefore = await result(await send('/api/v1/pickup-points/' + qa.pickupPointId), 200);
      const sharedKey = randomUUID();
      const responses = await Promise.all([book(qa, sharedKey), book(qb, sharedKey, b.accessToken)]);
      assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
      for (const r of responses) if (r.status === 409) await result(r, 409, 'ITEM_UNAVAILABLE');
      const success = await result(responses.find(r => r.status === 201), 201);
      const rental = await c.rental.findUniqueOrThrow({ where: { id: success.rentalId }, include: { claims: true, events: true, jobs: true, requests: true, quote: true } });
      assert.equal(rental.status, 'reserved'); assert.equal(rental.paymentState, 'none'); assert.equal(rental.version, 1);
      assert.equal(+rental.reservationExpiresAt - +rental.reservedAt, 300000);
      assert.equal(+rental.termsAcceptedAt, +rental.reservedAt); assert.deepEqual(rental.snapshot, rental.quote.snapshot);
      assert.equal(rental.claims.length, 1); assert.equal(rental.events.length, 1); assert.equal(rental.jobs.length, 1); assert.equal(rental.requests.length, 1);
      assert.deepEqual(success, {
        rentalId: rental.id, status: 'reserved', inventoryItemId: rental.inventoryItemId,
        pickupPointId: rental.pickupPointId, periodCode: 'hour', durationMinutes: 60,
        amountMinor: rental.quote.amountMinor, currency: 'RUB', termsVersion: rental.quote.termsVersion,
        reservedAt: rental.reservedAt.toISOString(), reservationExpiresAt: rental.reservationExpiresAt.toISOString(),
        pickupExpiresAt: null, startedAt: null, dueAt: null, serverTime: rental.reservedAt.toISOString(),
      });
      assert.equal(rental.requests[0].httpStatus, 201);
      assert.deepEqual(rental.requests[0].responseBody, success);
      assert.equal(rental.jobs[0].status, 'pending'); assert.equal(+rental.jobs[0].runAt, +rental.reservationExpiresAt);
      const [deadline] = await c.$queryRaw`
        SELECT (extract(epoch FROM run_at) * 1000)::bigint AS ms,
               floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint AS observed
        FROM rental_jobs WHERE id = ${rental.jobs[0].id}::uuid`;
      assert.equal(Date.parse(success.reservationExpiresAt), Number(deadline.ms));
      assert.equal(Date.parse(success.reservedAt), Number(deadline.ms) - 300000);
      const serverTime = Date.parse(success.serverTime);
      assert.ok(Date.parse(success.reservedAt) <= serverTime && serverTime <= deadline.observed);
      assert.equal(rental.events[0].actorUserId, rental.userId); assert.equal(rental.claims[0].releasedAt, null);
      const detail = await result(await send('/api/v1/products/' + items[0].id), 200);
      assert.deepEqual(detail.availability, { status: 'unavailable', reason: 'RESERVED' });
      const pointAfter = await result(await send('/api/v1/pickup-points/' + qa.pickupPointId), 200);
      assert.equal(pointAfter.inventory.availableCount, pointBefore.inventory.availableCount - 1); assert.equal(pointAfter.inventory.totalCount, pointBefore.inventory.totalCount);
    });
    await t.test('same key concurrent requests and fresh process return identical original result; new key consumed', async () => {
      const q = await quote(items[1]); const key = randomUUID();
      const replies = await Promise.all([book(q, key), book(q, key)]);
      const first = await result(replies[0], 201); assert.deepEqual(await result(replies[1], 201), first);
      await result(await book(q), 409, 'QUOTE_CONSUMED');
      const otherQ = await quote(items[2]); await result(await book(otherQ, key), 409, 'IDEMPOTENCY_CONFLICT');
      await app.close(); app = await createApp(); app.useLogger(false); await start();
      assert.deepEqual(await result(await book(q, key), 201), first);
      assert.equal(await c.rental.count({ where: { quoteId: q.quoteId } }), 1);
      // Valid replay precedes current catalog/terms checks.
      await c.inventoryItem.update({ where: { id: items[1].id }, data: { status: 'maintenance' } });
      assert.deepEqual(await result(await book(q, key), 201), first);
      await c.inventoryItem.update({ where: { id: items[1].id }, data: { status: 'in_service' } });
    });
    await t.test('stale price, terms and expired quotes cannot silently change consent; rejection replays', async () => {
      const q = await quote(items[2]); const tariff = items[2].product.tariffs.find(t => t.periodCode === 'hour');
      await c.tariff.update({ where: { id: tariff.id }, data: { amountMinor: tariff.amountMinor + 1 } });
      const key = randomUUID(); const rejected = await result(await book(q, key), 409, 'QUOTE_STALE');
      await c.tariff.update({ where: { id: tariff.id }, data: { amountMinor: tariff.amountMinor } });
      assert.deepEqual(await result(await book(q, key), 409), rejected);
      await result(await book(q), 409, 'QUOTE_STALE');
      const current = await quote(items[2]);
      const { PrismaBookingStore } = await import('../dist/modules/rentals/infrastructure/prisma-booking-store.js');
      const { BookingService } = await import('../dist/modules/rentals/application/booking-service.js');
      const { bookingPresenter } = await import('../dist/modules/rentals/controllers/booking-presenter.js');
      const { AuthService } = await import('../dist/modules/identity/index.js');
      const { testRentalTerms } = await import('../dist/modules/policies/index.js');
      const store = new PrismaBookingStore(db, app.get(AuthService), { ...testRentalTerms, version: 'pilot-test-v2' });
      const bookings = new BookingService(store, bookingPresenter);
      const stale = await bookings.create(a.accessToken, randomUUID(), body(current));
      assert.equal(stale.body.code, 'QUOTE_STALE');
      const original = await c.rentalQuote.findUniqueOrThrow({ where: { id: current.quoteId } });
      const createdAt = new Date(+await databaseNow() - 180000);
      const expired = await c.rentalQuote.create({ data: { ...original, id: randomUUID(), createdAt, expiresAt: new Date(+createdAt + 120000) } });
      const expiredKey = randomUUID(); const failure = await result(await book({ ...current, quoteId: expired.id }, expiredKey), 410, 'QUOTE_EXPIRED');
      assert.deepEqual(await result(await book({ ...current, quoteId: expired.id }, expiredKey), 410), failure);
      assert.equal(await c.rental.count({ where: { inventoryItemId: items[2].id } }), 0);
    });
    await t.test('failure after rental/claim/job writes rolls back graph and key; same key can retry', async () => {
      const q = await quote(items[2]); const key = randomUUID();
      await c.$executeRawUnsafe("CREATE FUNCTION r05_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected test-only failure'; END $$");
      await c.$executeRawUnsafe('CREATE TRIGGER r05_test_failure BEFORE INSERT ON rental_events FOR EACH ROW EXECUTE FUNCTION r05_test_failure()');
      try { await result(await book(q, key), 500, 'INTERNAL_ERROR'); }
      finally { await c.$executeRawUnsafe('DROP TRIGGER r05_test_failure ON rental_events'); await c.$executeRawUnsafe('DROP FUNCTION r05_test_failure()'); }
      assert.equal(await c.rental.count({ where: { quoteId: q.quoteId } }), 0);
      assert.equal(await c.inventoryClaim.count({ where: { inventoryItemId: items[2].id } }), 0);
      assert.equal(await c.rentalRequest.count({ where: { idempotencyKey: key } }), 0);
      const success = await result(await book(q, key), 201); assert.ok(success.rentalId);
    });
    await t.test('successful replay survives quote expiry and canonical body order; maintenance refusal is persisted', async () => {
      const q = await quote(items[4]); const original = await c.rentalQuote.findUniqueOrThrow({ where: { id: q.quoteId } });
      const createdAt = new Date(+await databaseNow() - 118500);
      const soon = await c.rentalQuote.create({ data: { ...original, id: randomUUID(), createdAt, expiresAt: new Date(+createdAt + 120000) } });
      const short = { ...q, quoteId: soon.id }; const key = randomUUID();
      const first = await result(await book(short, key), 201);
      await waitPast(soon.expiresAt);
      const reordered = { acceptedTerms: true, acceptedTermsVersion: q.termsVersion, quoteId: soon.id.toUpperCase() };
      assert.deepEqual(await result(await send('/api/v1/rentals', 'POST', reordered, a.accessToken, key.toUpperCase()), 201), first);
      const unavailable = await quote(items[5]); const failedKey = randomUUID();
      await c.inventoryItem.update({ where: { id: items[5].id }, data: { status: 'maintenance' } });
      const refused = await result(await book(unavailable, failedKey), 409, 'ITEM_UNAVAILABLE');
      await c.inventoryItem.update({ where: { id: items[5].id }, data: { status: 'in_service' } });
      assert.deepEqual(await result(await book(unavailable, failedKey), 409), refused);
    });
    await t.test('deadline is checked after resource lock wait, not transaction start', async () => {
      const q = await quote(items[3]); const original = await c.rentalQuote.findUniqueOrThrow({ where: { id: q.quoteId } });
      const createdAt = new Date(+await databaseNow() - 118000);
      const soon = await c.rentalQuote.create({ data: { ...original, id: randomUUID(), createdAt, expiresAt: new Date(+createdAt + 120000) } });
      const { Client } = require('pg'); const blocker = new Client({ connectionString: integrationUrl }); await blocker.connect();
      try {
        await blocker.query('BEGIN');
        await blocker.query('SELECT id FROM pickup_points WHERE id=$1 FOR NO KEY UPDATE', [q.pickupPointId]);
        const pending = book({ ...q, quoteId: soon.id });
        let waiting = false;
        for (let attempt = 0; attempt < 100; attempt++) {
          const check = await blocker.query('SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1::int=ANY(pg_blocking_pids(pid))) AS waiting', [blocker.processID]);
          if (check.rows[0].waiting) { waiting = true; break; }
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.equal(waiting, true, 'booking must actually wait for the resource lock');
        // Wait past the stored deadline while the booking is unable to acquire resource locks.
        await waitPast(soon.expiresAt);
        await blocker.query('COMMIT'); await result(await pending, 410, 'QUOTE_EXPIRED');
        assert.equal(await c.rental.count({ where: { quoteId: soon.id } }), 0);
      } finally { await blocker.query('ROLLBACK'); await blocker.end(); }
    });
    await t.test('revoked/blocked caller cannot replay a successful result', async () => {
      const saved = await c.rentalRequest.findFirstOrThrow({ where: { userId: a.user.userId, outcome: 'succeeded' }, include: { rental: true } });
      const q = { quoteId: saved.rental.quoteId, termsVersion: saved.rental.termsVersion };
      await c.user.update({ where: { id: a.user.userId }, data: { status: 'blocked', blockedAt: new Date() } });
      await result(await book(q, saved.idempotencyKey), 401, 'AUTH_REQUIRED');
      await c.user.update({ where: { id: a.user.userId }, data: { status: 'active', blockedAt: null } });
      assert.equal((await send('/api/v1/auth/sessions/logout', 'POST', {})).status, 204);
      await result(await book(q, saved.idempotencyKey), 401, 'AUTH_REQUIRED');
    });
  } finally {
    await app.close();
    await c.$executeRawUnsafe('DROP TRIGGER IF EXISTS r05_test_failure ON rental_events');
    await c.$executeRawUnsafe('DROP FUNCTION IF EXISTS r05_test_failure()');
    await c.$executeRawUnsafe('TRUNCATE rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes, auth_rate_limit_buckets, identity_audit_events, external_auth_event_receipts, auth_attempts, session_tokens, auth_sessions, user_role_grants, password_credentials, auth_identities, users CASCADE');
    for (const item of items) { await c.inventoryItem.update({ where: { id: item.id }, data: { status: item.status } }); for (const tariff of item.product.tariffs) await c.tariff.update({ where: { id: tariff.id }, data: { amountMinor: tariff.amountMinor } }); }
    await db.onModuleDestroy(); delete process.env.CORS_ORIGINS; delete process.env.AUTH_DEV_ENABLED; delete process.env.AUTH_RATE_LIMIT_SECRET;
  }
});
