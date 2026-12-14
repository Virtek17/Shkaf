const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { expiryFixture } = require('./support/expiry-fixture.cjs');
const integrationUrl = process.env.TEST_DATABASE_URL;

test('R07 list validation and scoped, tamper-resistant stable cursors', async () => {
  const { rentalListQuery } = await import('../dist/modules/rentals/domain/own-rentals.js');
  const { RentalCursor } = await import('../dist/modules/rentals/infrastructure/rental-cursor.js');
  assert.deepEqual(rentalListQuery({}), { filter: 'active', limit: 20 });
  for (const q of [{ userId: randomUUID() }, { filter: ['active'] }, { filter: 'completed' }, { limit: '0' }, { limit: '51' }, { limit: '01' }, { limit: 5 }, { cursor: '' }, { cursor: 'a'.repeat(513) }]) assert.throws(() => rentalListQuery(q));
  const codec = new RentalCursor('r07-test-only-secret-not-for-production'); const user = randomUUID(); const position = { id: randomUUID(), reservedAt: new Date('2026-11-29T11:12:13.456Z') };
  const value = codec.encode(position, user, 'history'); assert.deepEqual(codec.decode(value, user, 'history'), position);
  for (const [cursor, owner, filter] of [[value + 'x', user, 'history'], [value, randomUUID(), 'history'], [value, user, 'active'], ['invalid', user, 'history']]) assert.throws(() => codec.decode(cursor, owner, filter));
  const [payload, signature] = value.split('.'); assert.throws(() => codec.decode(payload.slice(0, -1) + 'x.' + signature, user, 'history'));
  assert.throws(() => new RentalCursor('short').encode(position, user, 'history'), error => error.code === 'SERVICE_UNAVAILABLE');
});

test('R07 own HTTP rental list/detail, history, keyset pagination and revocation', { skip: !integrationUrl && 'Requires dedicated PostgreSQL' }, async t => {
  assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
  process.env.DATABASE_URL = integrationUrl; process.env.AUTH_DEV_ENABLED = 'true'; process.env.AUTH_RATE_LIMIT_SECRET = 'r07-test-only-secret-not-for-production';
  const { createApp } = await import('../dist/create-app.js');
  const { DatabaseService } = await import('../dist/database/database.service.js');
  const { testRentalTerms } = await import('../dist/modules/policies/index.js');
  const { PrismaExpiryQueue } = await import('../dist/modules/rentals/infrastructure/prisma-expiry-queue.js');
  const db = new DatabaseService(); const c = db.getClient(); const app = await createApp(); app.useLogger(false); await app.listen(0, '127.0.0.1'); const base = await app.getUrl();
  let a; let b;
  const request = (path, token = a?.accessToken) => fetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  async function expect(response, status, code) { const data = await response.json(); assert.equal(response.status, status, JSON.stringify(data)); assert.equal(response.headers.get('cache-control'), 'no-store'); if (code) assert.equal(data.code, code); return data; }
  const now = async () => { const [row] = await c.$queryRaw`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`; return row.now; };
  const fixture = options => expiryFixture(c, testRentalTerms, { userId: a.user.userId, ...options });
  const clear = () => c.$executeRawUnsafe('TRUNCATE rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes CASCADE');
  const scenario = (name, work) => t.test(name, async () => { await clear(); await work(); });
  async function close(f, status = 'cancelled') {
    await c.$transaction(async tx => {
      const at = new Date(+f.rental.reservedAt + 60000);
      await tx.rental.update({ where: { id: f.rental.id }, data: { status, version: 2, closedAt: at } });
      await tx.inventoryClaim.update({ where: { rentalId: f.rental.id }, data: { releasedAt: at, releaseReason: 'TEST_CANCELLED' } });
      await tx.rentalEvent.create({ data: { rentalId: f.rental.id, sequence: 2, type: 'cancelled', fromStatus: 'reserved', toStatus: status, actorKind: 'user', actorUserId: f.user.id, occurredAt: await now(), effectiveAt: at } });
    });
  }
  async function completed(f) {
    await c.$transaction(async tx => {
      const r = f.rental; const time = await now();
      const paymentConfirmedAt = new Date(+r.reservedAt + 60000); const pickupExpiresAt = new Date(+paymentConfirmedAt + 600000);
      const openedAt = new Date(+r.reservedAt + 120000); const inspectionDeadlineAt = new Date(+openedAt + 300000); const startedAt = new Date(+r.reservedAt + 180000); const closedAt = new Date(+r.reservedAt + 480000);
      async function event(sequence, fromStatus, toStatus, effectiveAt) { await tx.rentalEvent.create({ data: { rentalId: r.id, sequence, type: 'state_changed', fromStatus, toStatus, actorKind: 'system', occurredAt: time, effectiveAt } }); }
      await tx.rental.update({ where: { id: r.id }, data: { status: 'waiting_pickup', version: 2, paymentState: 'confirmed', paymentConfirmedAt, pickupExpiresAt } });
      await event(2, 'reserved', 'waiting_pickup', paymentConfirmedAt);
      await tx.rental.update({ where: { id: r.id }, data: { status: 'inspecting', version: 3, openedAt, inspectionDeadlineAt } }); await event(3, 'waiting_pickup', 'inspecting', openedAt);
      await tx.rental.update({ where: { id: r.id }, data: { status: 'active', version: 4, startedAt, dueAt: new Date(+startedAt + 3600000), startReason: 'confirmed' } }); await event(4, 'inspecting', 'active', startedAt);
      await tx.rental.update({ where: { id: r.id }, data: { status: 'completed', version: 5, closedAt } }); await event(5, 'active', 'completed', closedAt);
      await tx.inventoryClaim.update({ where: { rentalId: r.id }, data: { releasedAt: closedAt, releaseReason: 'TEST_COMPLETED' } });
    });
  }
  async function review(f) {
    await c.$transaction(async tx => {
      await tx.rental.update({ where: { id: f.rental.id }, data: { status: 'review', version: 2, paymentState: 'unresolved', reviewFromStatus: 'reserved', reviewReason: 'PAYMENT_UNRESOLVED' } });
      await tx.rentalEvent.create({ data: { rentalId: f.rental.id, sequence: 2, type: 'review_requested', fromStatus: 'reserved', toStatus: 'review', actorKind: 'system', occurredAt: await now(), effectiveAt: f.rental.reservationExpiresAt, reasonCode: 'PAYMENT_UNRESOLVED' } });
    });
  }
  try {
    for (const login of ['own_rentals_a', 'own_rentals_b']) {
      const response = await fetch(base + '/api/v1/auth/dev/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login, password: 'r07-test-password-123' }) });
      assert.equal(response.status, 201); const session = await response.json(); if (!a) a = session; else b = session;
    }
    await scenario('empty list, strict queries and auth; foreign ID does not reconcile or expose the rental', async () => {
      const empty = await expect(await request('/api/v1/rentals'), 200); assert.deepEqual(empty.items, []); assert.equal(empty.nextCursor, null); assert.ok(Number.isFinite(Date.parse(empty.serverTime)));
      for (const token of [null, a.refreshToken]) await expect(await request('/api/v1/rentals', token), 401, 'AUTH_REQUIRED');
      for (const query of ['userId=' + b.user.userId, 'filter=other', 'limit=0', 'limit=51', 'filter=active&filter=history', 'cursor=bad', 'status=active']) await expect(await request('/api/v1/rentals?' + query), 400, 'INVALID_REQUEST');
      const foreign = await fixture({ userId: b.user.userId });
      await expect(await request('/api/v1/rentals/' + foreign.rental.id), 404, 'RENTAL_NOT_FOUND');
      const grant = await c.userRoleGrant.create({ data: { userId: a.user.userId, role: 'operator', source: 'bootstrap' } });
      try { await expect(await request('/api/v1/rentals/' + foreign.rental.id), 404, 'RENTAL_NOT_FOUND'); }
      finally { await c.userRoleGrant.update({ where: { id: grant.id }, data: { revokedAt: await now(), reason: 'test complete' } }); }

      await expect(await request('/api/v1/rentals/' + randomUUID()), 404, 'RENTAL_NOT_FOUND');
      await expect(await request('/api/v1/rentals/not-a-uuid'), 400, 'INVALID_REQUEST');
      await expect(await request('/api/v1/rentals/' + foreign.rental.id + '?userId=' + b.user.userId), 400, 'INVALID_REQUEST');
      await expect(await request('/api/v1/rentals?filter=all'), 200);
      assert.equal((await c.rental.findUniqueOrThrow({ where: { id: foreign.rental.id } })).status, 'reserved');
      const ownB = await expect(await request('/api/v1/rentals/' + foreign.rental.id, b.accessToken), 200); assert.equal(ownB.status, 'expired');
    });
    await scenario('active and history partition all states, update expiry without worker, and preserve review', async () => {
      const cancelled = await fixture(); await close(cancelled);
      const finished = await fixture(); await completed(finished);
      const expired = await fixture(); const disputed = await fixture(); await review(disputed);
      const reserved = await fixture({ past: false });
      const active = await expect(await request('/api/v1/rentals?filter=active'), 200);
      assert.deepEqual(new Set(active.items.map(r => r.rentalId)), new Set([disputed.rental.id, reserved.rental.id]));
      const history = await expect(await request('/api/v1/rentals?filter=history'), 200);
      assert.deepEqual(new Set(history.items.map(r => r.status)), new Set(['cancelled', 'completed', 'expired']));
      assert.equal((await c.rental.findUniqueOrThrow({ where: { id: expired.rental.id } })).status, 'expired');
      const all = await expect(await request('/api/v1/rentals?filter=all'), 200); assert.equal(all.items.length, 5);
      const detail = await expect(await request('/api/v1/rentals/' + finished.rental.id), 200); assert.equal(detail.status, 'completed'); assert.ok(detail.startedAt); assert.ok(detail.dueAt); assert.equal(detail.events.length, 5);
      const problem = await expect(await request('/api/v1/rentals/' + disputed.rental.id), 200); assert.equal(problem.reviewReason, 'PAYMENT_UNRESOLVED'); assert.equal(problem.closedAt, null);
      assert.equal((await c.inventoryClaim.findUniqueOrThrow({ where: { rentalId: disputed.rental.id } })).releasedAt, null);
    });
    await scenario('history ordering handles equal timestamps, new inserts and cursor scope; restart preserves cursor', async () => {
      const at = new Date(+await now() - 600000); const saved = [];
      for (let i = 0; i < 5; i++) { const f = await fixture({ at }); await close(f); saved.push(f.rental.id); }
      const foreign = await fixture({ userId: b.user.userId, at }); await close(foreign);
      const first = await expect(await request('/api/v1/rentals?filter=history&limit=2'), 200); assert.equal(first.items.length, 2); assert.ok(first.nextCursor);
      assert.deepEqual(first.items.map(r => r.rentalId), [...saved].sort().reverse().slice(0, 2));
      await expect(await request('/api/v1/rentals?filter=all&cursor=' + first.nextCursor), 400, 'INVALID_REQUEST');
      await expect(await request('/api/v1/rentals?filter=history&cursor=' + first.nextCursor, b.accessToken), 400, 'INVALID_REQUEST');
      const newer = await fixture({ at: new Date(+at + 1000) }); await close(newer);
      const restarted = await createApp(); restarted.useLogger(false);
      try {
        await restarted.listen(0, '127.0.0.1');
        const second = await expect(await fetch((await restarted.getUrl()) + '/api/v1/rentals?filter=history&limit=2&cursor=' + first.nextCursor, { headers: { Authorization: `Bearer ${a.accessToken}` } }), 200);
        const third = await expect(await request('/api/v1/rentals?filter=history&limit=2&cursor=' + second.nextCursor), 200); assert.equal(third.nextCursor, null);
        assert.deepEqual([...first.items, ...second.items, ...third.items].map(r => r.rentalId), [...saved].sort().reverse());
      } finally { await restarted.close(); }
    });
    await scenario('detail is the original snapshot after catalog edits and relocation; no internal identity or job data', async () => {
      const f = await fixture(); await completed(f);
      const original = await expect(await request('/api/v1/rentals/' + f.rental.id), 200);
      const kit = f.item.product.kit[0];
      try {
        await c.product.update({ where: { id: f.item.productId }, data: { name: 'Changed after rental' } });
        if (kit) await c.kitItem.update({ where: { id: kit.id }, data: { quantity: kit.quantity + 1 } });
        await c.pickupPoint.update({ where: { id: f.point.id }, data: { name: 'Changed point' } });
        await c.inventoryItem.update({ where: { id: f.item.id }, data: { assignedCellId: null } });
        const current = await expect(await request('/api/v1/rentals/' + f.rental.id), 200); assert.deepEqual(current.snapshot, original.snapshot); assert.deepEqual(current.events, original.events); assert.deepEqual(current.product, original.product);
        for (const forbidden of ['userId', 'quoteId', 'jobs', 'requests', 'claims', 'actorUserId', 'sessionId', 'leaseToken', 'password', 'accessToken', 'requestHash']) assert.equal(JSON.stringify(current).includes('"' + forbidden + '"'), false, forbidden);
      } finally {
        await c.product.update({ where: { id: f.item.productId }, data: { name: f.item.product.name } });
        if (kit) await c.kitItem.update({ where: { id: kit.id }, data: { quantity: kit.quantity } });
        await c.pickupPoint.update({ where: { id: f.point.id }, data: { name: f.point.name } });
        await c.inventoryItem.update({ where: { id: f.item.id }, data: { assignedCellId: f.cell.id } });
      }
    });
    await scenario('detail read races with worker without duplicate events and reports a coherent version', async () => {
      const f = await fixture(); const queue = new PrismaExpiryQueue(db); const lease = await queue.claim(randomUUID());
      const results = await Promise.all([request('/api/v1/rentals/' + f.rental.id), queue.process(lease)]);
      const current = await expect(results[0], 200); assert.equal(current.status, 'expired'); assert.equal(current.version, 2); assert.equal(current.events.length, 2); assert.equal(current.events.at(-1).toStatus, current.status);
      assert.ok(['expired', 'lost'].includes(results[1]));
    });
    await scenario('database outage is a safe 503 for list and detail', async () => {
      const saved = process.env.DATABASE_URL;
      const brokenUrl = new URL(saved); brokenUrl.port = '1'; process.env.DATABASE_URL = brokenUrl.toString();
      const broken = await createApp(); broken.useLogger(false);
      try {
        await broken.listen(0, '127.0.0.1'); const address = await broken.getUrl();
        for (const suffix of ['', '/' + randomUUID()]) {
          const response = await fetch(address + '/api/v1/rentals' + suffix, { headers: { Authorization: 'Bearer ' + 'x'.repeat(43) } });
          const data = await expect(response, 503, 'SERVICE_UNAVAILABLE');
          assert.deepEqual(Object.keys(data).sort(), ['code', 'message', 'requestId']); assert.equal(JSON.stringify(data).includes('postgresql'), false);
        }
      } finally { await broken.close(); process.env.DATABASE_URL = saved; }
    });
    await scenario('blocked or revoked sessions cannot list/detail, including a request waiting for identity lock', async () => {
      const f = await fixture({ past: false });
      const { Client } = require('pg'); const blocker = new Client({ connectionString: integrationUrl }); await blocker.connect();
      try {
        await blocker.query('BEGIN'); await blocker.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [a.user.userId]);
        const pending = request('/api/v1/rentals/' + f.rental.id);
        let waiting = false;
        for (let i = 0; i < 100; i++) { const r = await blocker.query('SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1::int=ANY(pg_blocking_pids(pid))) AS waiting', [blocker.processID]); if (r.rows[0].waiting) { waiting = true; break; } await new Promise(resolve => setTimeout(resolve, 10)); }
        assert.equal(waiting, true);
        await blocker.query("UPDATE users SET status='blocked', blocked_at=clock_timestamp() WHERE id=$1", [a.user.userId]); await blocker.query('COMMIT');
        await expect(await pending, 401, 'AUTH_REQUIRED'); await expect(await request('/api/v1/rentals'), 401, 'AUTH_REQUIRED');
      } finally { await blocker.query('ROLLBACK'); await blocker.end(); await c.user.update({ where: { id: a.user.userId }, data: { status: 'active', blockedAt: null } }); }
      await c.authIdentity.updateMany({ where: { userId: a.user.userId }, data: { status: 'disabled' } });
      await expect(await request('/api/v1/rentals'), 401, 'AUTH_REQUIRED'); await c.authIdentity.updateMany({ where: { userId: a.user.userId }, data: { status: 'active' } });
      const logout = await fetch(base + '/api/v1/auth/sessions/logout', { method: 'POST', headers: { Authorization: `Bearer ${a.accessToken}`, 'Content-Type': 'application/json' }, body: '{}' }); assert.equal(logout.status, 204);
      await expect(await request('/api/v1/rentals'), 401, 'AUTH_REQUIRED'); await expect(await request('/api/v1/rentals/' + f.rental.id), 401, 'AUTH_REQUIRED');
      await expect(await request('/api/v1/rentals', b.accessToken), 200);
    });
  } finally {
    await app.close();
    await c.$executeRawUnsafe('TRUNCATE rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes, auth_rate_limit_buckets, identity_audit_events, external_auth_event_receipts, auth_attempts, session_tokens, auth_sessions, user_role_grants, password_credentials, auth_identities, users CASCADE');
    await db.onModuleDestroy(); delete process.env.AUTH_DEV_ENABLED; delete process.env.AUTH_RATE_LIMIT_SECRET;
  }
});
