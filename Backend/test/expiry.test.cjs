const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { expiryFixture } = require('./support/expiry-fixture.cjs');
const integrationUrl = process.env.TEST_DATABASE_URL;

test('R06 deadline equality and unresolved payments keep the safety boundary', async () => {
  const { expiryDecision } = await import('../dist/modules/rentals/domain/reservation-expiry.js');
  const deadline = new Date('2026-11-29T10:00:00.000Z');
  const rental = { status: 'reserved', paymentState: 'none', reservationExpiresAt: deadline };
  assert.equal(expiryDecision(rental, new Date(+deadline - 1)), null);
  assert.equal(expiryDecision(rental, deadline), 'expired');
  assert.equal(expiryDecision({ ...rental, paymentState: 'rejected' }, deadline), 'expired');
  assert.equal(expiryDecision({ ...rental, paymentState: 'unresolved' }, deadline), 'review');
  for (const status of ['review', 'waiting_pickup', 'active', 'expired']) assert.equal(expiryDecision({ ...rental, status }, new Date(+deadline + 1)), null);
});

test('R06 worker shutdown waits for the current tick and cancels polling', async () => {
  const { ReservationWorker } = await import('../dist/modules/rentals/infrastructure/reservation-worker.js');
  let release; let entered; let calls = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const ready = new Promise(resolve => { entered = resolve; });
  const worker = new ReservationWorker({ claim: async () => { calls++; entered(); await gate; return null; }, process: async () => assert.fail('not claimed'), fail: async () => assert.fail('not failed') });
  worker.start(); await ready;
  let stopped = false; const ending = worker.stop().then(() => { stopped = true; });
  await Promise.resolve(); assert.equal(stopped, false); release(); await ending;
  assert.equal(stopped, true); assert.equal(calls, 1);
});

test('R06 PostgreSQL durable expiry, leases, request fallback and recovery', { skip: !integrationUrl && 'Requires dedicated PostgreSQL' }, async t => {
  assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
  process.env.DATABASE_URL = integrationUrl; process.env.AUTH_DEV_ENABLED = 'true'; process.env.AUTH_RATE_LIMIT_SECRET = 'r06-test-only-secret-not-for-production';
  const { createApp } = await import('../dist/create-app.js');
  const { DatabaseService } = await import('../dist/database/database.service.js');
  const { PrismaExpiryQueue } = await import('../dist/modules/rentals/infrastructure/prisma-expiry-queue.js');
  const { ReservationWorker } = await import('../dist/modules/rentals/infrastructure/reservation-worker.js');
  const { lockExpiryRental, reconcileExpiredItem, expiryClock } = await import('../dist/modules/rentals/infrastructure/reservation-expiry.js');
  const { testRentalTerms } = await import('../dist/modules/policies/index.js');
  const db = new DatabaseService(); const c = db.getClient(); const queue = new PrismaExpiryQueue(db);
  const app = await createApp(); app.useLogger(false); await app.listen(0, '127.0.0.1'); const base = await app.getUrl();
  const fixtures = options => expiryFixture(c, testRentalTerms, options);
  const clear = () => c.$executeRawUnsafe('TRUNCATE rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes CASCADE');
  const scenario = (name, work) => t.test(name, async () => { await clear(); await work(); });
  const now = async () => { const [row] = await c.$queryRaw`SELECT date_trunc('milliseconds',clock_timestamp()) AS now`; return row.now; };
  const read = id => c.rental.findUniqueOrThrow({ where: { id }, include: { claims: true, events: { orderBy: { sequence: 'asc' } }, jobs: true } });
  async function postQuote(itemId) { return fetch(base + '/api/v1/rental-quotes', { method: 'POST', headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ inventoryItemId: itemId, periodCode: 'hour' }) }); }
  async function paymentState(f, paymentState, obsoleteOld = false) {
    return c.$transaction(async tx => {
      const rental = await lockExpiryRental(tx, f.rental.id); const time = await expiryClock(tx);
      await tx.rental.update({ where: { id: rental.id }, data: { paymentState, version: rental.version + 1, updatedAt: time } });
      await tx.rentalEvent.create({ data: { rentalId: rental.id, sequence: rental.version + 1, type: 'state_changed', fromStatus: 'reserved', toStatus: 'reserved', actorKind: 'system', occurredAt: time, effectiveAt: rental.reservedAt } });
      const next = await tx.rentalJob.create({ data: { rentalId: rental.id, kind: 'reservation_expire', expectedVersion: rental.version + 1, expectedDeadline: rental.reservationExpiresAt, runAt: rental.reservationExpiresAt, maxAttempts: 3, createdAt: time, updatedAt: time } });
      if (obsoleteOld) await tx.rentalJob.update({ where: { id: f.job.id }, data: { status: 'obsolete', finishedAt: time, leaseOwner: null, lockedUntil: null } });
      return next;
    });
  }
  let session;
  try {
    const registered = await fetch(base + '/api/v1/auth/dev/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'expiry_tester', password: 'expiry-test-password-123' }) });
    assert.equal(registered.status, 201); session = await registered.json();
    await scenario('future deadline is not claimed; competing workers produce exactly one transition', async () => {
      await fixtures({ past: false }); assert.equal(await queue.claim(randomUUID()), null); await clear();
      const f = await fixtures(); const leases = await Promise.all([queue.claim(randomUUID()), new PrismaExpiryQueue(db).claim(randomUUID())]);
      assert.equal(leases.filter(Boolean).length, 1); const lease = leases.find(Boolean);
      assert.equal(await queue.process(lease), 'expired'); assert.equal(await queue.process(lease), 'lost');
      const r = await read(f.rental.id); assert.equal(r.version, 2); assert.equal(r.status, 'expired'); assert.equal(+r.closedAt, +f.rental.reservationExpiresAt);
      assert.equal(r.events.length, 2); assert.equal(+r.events[1].effectiveAt, +r.closedAt); assert.ok(r.events[1].occurredAt > r.closedAt);
      assert.equal(r.events[1].actorKind, 'worker'); assert.equal(+r.claims[0].releasedAt, +r.closedAt); assert.equal(r.jobs[0].status, 'succeeded');
      const product = await (await fetch(base + '/api/v1/products/' + f.item.id)).json(); assert.equal(product.availability.status, 'available');
    });
    await scenario('abandoned lease is recovered with a new fencing token; stale completion/failure is inert', async () => {
      const f = await fixtures(); const first = await queue.claim(randomUUID());
      await c.rentalJob.update({ where: { id: first.id }, data: { lockedUntil: new Date(+await now() - 1) } });
      const second = await new PrismaExpiryQueue(db).claim(randomUUID()); assert.equal(second.token, first.token + 1);
      assert.equal(await queue.process(first), 'lost'); await queue.fail(first);
      assert.equal((await read(f.rental.id)).status, 'reserved'); assert.equal(await queue.process(second), 'expired');
      assert.equal((await read(f.rental.id)).events.length, 2);
    });
    await scenario('transaction failure rolls back rental/claim/event; retry backoff does not move the business deadline', async () => {
      const f = await fixtures(); const lease = await queue.claim(randomUUID());
      await c.$executeRawUnsafe("CREATE FUNCTION r06_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$");
      await c.$executeRawUnsafe('CREATE TRIGGER r06_test_failure BEFORE INSERT ON rental_events FOR EACH ROW EXECUTE FUNCTION r06_test_failure()');
      try { await assert.rejects(queue.process(lease)); }
      finally { await c.$executeRawUnsafe('DROP TRIGGER r06_test_failure ON rental_events'); await c.$executeRawUnsafe('DROP FUNCTION r06_test_failure()'); }
      let r = await read(f.rental.id); assert.equal(r.status, 'reserved'); assert.equal(r.claims[0].releasedAt, null); assert.equal(r.events.length, 1);
      await queue.fail(lease); let job = await c.rentalJob.findUniqueOrThrow({ where: { id: f.job.id } });
      assert.equal(job.status, 'pending'); assert.equal(job.attempts, 1); assert.equal(+job.expectedDeadline, +f.rental.reservationExpiresAt); assert.ok(job.runAt > await now());
      assert.equal(await queue.claim(randomUUID()), null);
      await c.rentalJob.update({ where: { id: job.id }, data: { runAt: await now() } });
      const retry = await queue.claim(randomUUID()); assert.equal(retry.token, 2); assert.equal(await queue.process(retry), 'expired');
    });
    await scenario('failed job retains claim; authenticated request reconciles safely without reviving the failed job', async () => {
      const f = await fixtures({ maxAttempts: 1 }); const lease = await queue.claim(randomUUID()); await queue.fail(lease);
      assert.equal((await c.rentalJob.findUniqueOrThrow({ where: { id: f.job.id } })).status, 'failed');
      assert.equal((await read(f.rental.id)).claims[0].releasedAt, null);
      const response = await postQuote(f.item.id); assert.equal(response.status, 201, await response.clone().text());
      const r = await read(f.rental.id); assert.equal(r.status, 'expired'); assert.equal(r.events[1].actorKind, 'system'); assert.equal(r.jobs[0].status, 'failed');
    });
    await scenario('crash on last permitted attempt becomes failed on recovery, with claim preserved', async () => {
      const f = await fixtures({ maxAttempts: 1 }); const lease = await queue.claim(randomUUID());
      await c.rentalJob.update({ where: { id: lease.id }, data: { lockedUntil: new Date(+await now() - 1) } });
      assert.equal(await queue.claim(randomUUID()), null);
      const r = await read(f.rental.id); assert.equal(r.jobs[0].status, 'failed'); assert.equal(r.jobs[0].lastErrorCode, 'ATTEMPTS_EXHAUSTED'); assert.equal(r.claims[0].releasedAt, null);
      await reconcileExpiredItem(db, f.item.id); assert.equal((await read(f.rental.id)).status, 'expired');
    });
    await scenario('obsolete version cannot release; unresolved payment goes to review and remains unavailable', async () => {
      const f = await fixtures(); const current = await paymentState(f, 'unresolved');
      await c.rentalJob.update({ where: { id: current.id }, data: { runAt: new Date(+await now() + 10000) } });
      const old = await queue.claim(randomUUID()); assert.equal(old.id, f.job.id); assert.equal(await queue.process(old), 'obsolete');
      assert.equal((await read(f.rental.id)).status, 'reserved');
      await c.rentalJob.update({ where: { id: current.id }, data: { runAt: await now() } });
      assert.equal(await queue.process(await queue.claim(randomUUID())), 'review');
      const r = await read(f.rental.id); assert.equal(r.reviewReason, 'PAYMENT_UNRESOLVED'); assert.equal(r.reviewFromStatus, 'reserved'); assert.equal(r.claims[0].releasedAt, null); assert.equal(r.closedAt, null);
      assert.equal((await postQuote(f.item.id)).status, 409);
    });
    await scenario('rejected payment can expire; service maintenance still prevents a new issue', async () => {
      const f = await fixtures(); await paymentState(f, 'rejected', true);
      await c.inventoryItem.update({ where: { id: f.item.id }, data: { status: 'maintenance' } });
      try {
        const response = await postQuote(f.item.id); assert.equal(response.status, 409);
        assert.equal((await read(f.rental.id)).status, 'expired');
        const product = await (await fetch(base + '/api/v1/products/' + f.item.id)).json(); assert.equal(product.availability.reason, 'MAINTENANCE');
      } finally { await c.inventoryItem.update({ where: { id: f.item.id }, data: { status: f.item.status } }); }
    });
    await scenario('request races with leased worker: release and event commit only once', async () => {
      const f = await fixtures(); const lease = await queue.claim(randomUUID());
      const results = await Promise.all([queue.process(lease), postQuote(f.item.id)]);
      assert.ok(['expired', 'lost'].includes(results[0])); assert.equal(results[1].status, 201);
      const r = await read(f.rental.id); assert.equal(r.version, 2); assert.equal(r.events.length, 2); assert.ok(r.claims[0].releasedAt);
    });
    await scenario('booking request expires the old claim before atomically creating the new reservation', async () => {
      const first = await c.inventoryItem.findFirstOrThrow({ where: { status: 'in_service', assignedCellId: { not: null }, product: { published: true } }, orderBy: { id: 'asc' } });
      const quoted = await postQuote(first.id); assert.equal(quoted.status, 201); const proposal = await quoted.json();
      const f = await fixtures(); assert.equal(f.item.id, first.id);
      const response = await fetch(base + '/api/v1/rentals', { method: 'POST', headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
        body: JSON.stringify({ quoteId: proposal.quoteId, acceptedTermsVersion: proposal.termsVersion, acceptedTerms: true }) });
      assert.equal(response.status, 201, await response.clone().text());
      const next = await response.json(); assert.notEqual(next.rentalId, f.rental.id);
      assert.equal((await read(f.rental.id)).status, 'expired'); assert.equal((await read(next.rentalId)).status, 'reserved');
      assert.equal(await c.inventoryClaim.count({ where: { inventoryItemId: first.id, releasedAt: null } }), 1);
    });
    await scenario('state change while worker waits invalidates the lease and cannot release an unresolved item', async () => {
      const f = await fixtures(); const lease = await queue.claim(randomUUID());
      let unblock; const gate = new Promise(resolve => { unblock = resolve; }); let locked;
      const ready = new Promise(resolve => { locked = resolve; });
      const competing = c.$transaction(async tx => {
        const r = await lockExpiryRental(tx, f.rental.id); locked(); await gate;
        const time = await expiryClock(tx);
        await tx.rental.update({ where: { id: r.id }, data: { paymentState: 'unresolved', version: 2, updatedAt: time } });
        await tx.rentalEvent.create({ data: { rentalId: r.id, sequence: 2, type: 'state_changed', fromStatus: 'reserved', toStatus: 'reserved', actorKind: 'system', occurredAt: time, effectiveAt: r.reservedAt } });
        await tx.rentalJob.update({ where: { id: f.job.id }, data: { status: 'obsolete', finishedAt: time, leaseOwner: null, lockedUntil: null } });
        await tx.rentalJob.create({ data: { rentalId: r.id, kind: 'reservation_expire', expectedVersion: 2, expectedDeadline: r.reservationExpiresAt, runAt: r.reservationExpiresAt, maxAttempts: 3, createdAt: time, updatedAt: time } });
      }, { timeout: 15000 });
      await ready; const pending = queue.process(lease); unblock(); await competing; assert.equal(await pending, 'lost');
      assert.equal((await read(f.rental.id)).claims[0].releasedAt, null); assert.equal(await queue.process(await queue.claim(randomUUID())), 'review');
    });
    await scenario('real main entry automatically drains overdue work after a process restart', async () => {
      const f = await fixtures();
      const net = require('node:net'); const { spawn } = require('node:child_process');
      const probe = net.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve)); const port = probe.address().port;
      await new Promise(resolve => probe.close(resolve));
      const child = spawn(process.execPath, ['dist/main.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) }, stdio: 'ignore', windowsHide: true });
      let launchError; child.once('error', error => { launchError = error; });
      const exited = new Promise(resolve => child.once('exit', resolve));
      try {
        for (let count = 0; count < 160 && (await read(f.rental.id)).status !== 'expired'; count++) {
          if (launchError) throw launchError;
          assert.equal(child.exitCode, null, 'server exited before processing');
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        assert.equal((await read(f.rental.id)).status, 'expired');
        assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
      } finally { if (child.exitCode === null && !launchError) { child.kill('SIGTERM'); await exited; } }
    });
    await scenario('worker starts after restart and shutdown drains its in-flight tick', async () => {
      const f = await fixtures(); const abandoned = await queue.claim(randomUUID());
      await c.rentalJob.update({ where: { id: abandoned.id }, data: { lockedUntil: new Date(+await now() - 1) } });
      const fresh = new ReservationWorker(new PrismaExpiryQueue(db)); fresh.start(); fresh.start();
      try {
        for (let attempts = 0; attempts < 100 && (await read(f.rental.id)).status !== 'expired'; attempts++) await new Promise(resolve => setTimeout(resolve, 25));
        assert.equal((await read(f.rental.id)).status, 'expired');
      } finally { await fresh.stop(); }
      const before = (await read(f.rental.id)).events.length;
      const next = new ReservationWorker(new PrismaExpiryQueue(db)); next.start(); await next.stop();
      assert.equal((await read(f.rental.id)).events.length, before);
    });
  } finally {
    await app.close();
    await c.$executeRawUnsafe('DROP TRIGGER IF EXISTS r06_test_failure ON rental_events'); await c.$executeRawUnsafe('DROP FUNCTION IF EXISTS r06_test_failure()');
    await c.$executeRawUnsafe('TRUNCATE rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes, auth_rate_limit_buckets, identity_audit_events, external_auth_event_receipts, auth_attempts, session_tokens, auth_sessions, user_role_grants, password_credentials, auth_identities, users CASCADE');
    await db.onModuleDestroy(); delete process.env.AUTH_DEV_ENABLED; delete process.env.AUTH_RATE_LIMIT_SECRET;
  }
});
