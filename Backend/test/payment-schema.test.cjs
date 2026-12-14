const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { expiryFixture } = require('./support/expiry-fixture.cjs');
const url = process.env.TEST_DATABASE_URL;
test('R09.3 payment schema ownership, durable intent, immutable results and fences', { skip: !url && 'Requires dedicated PostgreSQL' }, async t => {
  assert.match(new URL(url).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/); process.env.DATABASE_URL = url;
  const { DatabaseService } = await import('../dist/database/database.service.js');
  const { testRentalTerms } = await import('../dist/modules/policies/index.js');
  const db = new DatabaseService(); const c = db.getClient(); const rollback = new Error('rollback');
  async function start(tx, f, omit = false) {
    const at = new Date(+f.rental.reservedAt + 1000); const id = randomUUID();
    await tx.rental.update({ where: { id: f.rental.id }, data: { paymentState: 'unresolved', version: 2 } });
    await tx.rentalEvent.create({ data: { rentalId: f.rental.id, sequence: 2, type: 'payment_started', fromStatus: 'reserved', toStatus: 'reserved', actorKind: 'system', requestId: id, occurredAt: at, effectiveAt: at } });
    await tx.rentalJob.create({ data: { rentalId: f.rental.id, kind: 'reservation_expire', expectedVersion: 2, expectedDeadline: f.rental.reservationExpiresAt, runAt: f.rental.reservationExpiresAt, maxAttempts: 3, createdAt: at, updatedAt: at } });
    const a = await tx.paymentAttempt.create({ data: { id, rentalId: f.rental.id, userId: f.user.id, idempotencyKey: randomUUID(), requestHash: 'a'.repeat(64), amountMinor: f.rental.amountMinor, currency: 'RUB', createdAt: at, updatedAt: at } });
    const job = omit ? null : await tx.paymentDispatchJob.create({ data: { attemptId: id, scenario: 'unknown', maxAttempts: 3, runAt: at, createdAt: at, updatedAt: at } });
    return { a, job, at };
  }
  const receipt = (a, at, extra = {}) => ({ attemptId: a.id, adapter: 'test', eventId: randomUUID(), payloadHash: 'b'.repeat(64), outcome: 'unknown', amountMinor: a.amountMinor, currency: 'RUB', isCanonical: true, disposition: 'observed', receivedAt: at, ...extra });
  async function rolled(work) { await assert.rejects(c.$transaction(async tx => { await work(tx); await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE'); throw rollback; }, { timeout: 15000 }), e => e === rollback); }
  async function rejects(f, work, pattern) { await assert.rejects(c.$transaction(async tx => { const s = await start(tx, f); await work(tx, s); await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE'); }, { timeout: 15000 }), e => pattern.test(e.message)); }
  const fixtures = [];
  try {
    const f = await expiryFixture(c, testRentalTerms); fixtures.push(f);
    await t.test('valid intent commits only with dispatch and rental projection', async () => {
      await rolled(async tx => { const { a } = await start(tx, f); assert.equal(a.status, 'pending'); });
      await assert.rejects(c.$transaction(async tx => { await start(tx, f, true); await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE'); }), /durable dispatch/);
      assert.equal(await c.paymentAttempt.count(), 0); assert.equal((await c.rental.findUniqueOrThrow({ where: { id: f.rental.id } })).version, 1);
    });
    await t.test('owner, price, keys and one open attempt cannot be forged', async () => {
      await rejects(f, async (tx, { a }) => { await tx.paymentAttempt.create({ data: { ...a, id: randomUUID(), idempotencyKey: randomUUID() } }); }, /Unique constraint/);
      await rejects(f, async (tx, { a }) => { await tx.paymentAttempt.update({ where: { id: a.id }, data: { amountMinor: a.amountMinor + 1 } }); }, /identity is immutable/);
      await rejects(f, async (tx, { a }) => { const other = await tx.user.create({ data: { displayName: 'Other' } }); await tx.paymentAttempt.create({ data: { ...a, id: randomUUID(), userId: other.id, idempotencyKey: randomUUID() } }); }, /eligible rental/);
      await rejects(f, async (tx, { a }) => { await tx.paymentAttempt.update({ where: { id: a.id }, data: { status: 'unresolved', version: 1 } }); }, /version must advance/);
    });
    await t.test('canonical result deduplication and conflicting payload preservation', async () => {
      await rolled(async tx => {
        const { a, at } = await start(tx, f); const data = receipt(a, at);
        await tx.paymentResult.create({ data });
        await tx.paymentAttempt.update({ where: { id: a.id }, data: { needsReview: true, version: 2 } });
        await tx.paymentResult.create({ data: { ...data, payloadHash: 'c'.repeat(64), isCanonical: false, disposition: 'conflict', outcome: 'success' } });
      });
      await rejects(f, async (tx, { a, at }) => { const data = receipt(a, at); await tx.paymentResult.create({ data }); await tx.paymentResult.create({ data }); }, /Unique constraint/);
      await rejects(f, async (tx, { a, at }) => { await tx.paymentResult.create({ data: receipt(a, at, { isCanonical: false, disposition: 'conflict' }) }); }, /canonical receipt/);
      await rejects(f, async (tx, { a, at }) => { await tx.paymentResult.create({ data: receipt(a, at, { amountMinor: a.amountMinor + 1 }) }); }, /price mismatch/);
      await rejects(f, async (tx, { a, at }) => { const r = await tx.paymentResult.create({ data: receipt(a, at) }); await tx.paymentResult.update({ where: { id: r.id }, data: { outcome: 'success' } }); }, /results are immutable/);
    });
    await t.test('unbacked final outcome and applied result cannot commit', async () => {
      await rejects(f, async (tx, { a, at }) => { await tx.paymentAttempt.update({ where: { id: a.id }, data: { status: 'succeeded', applicationState: 'applied', acceptedAt: at, version: 2 } }); }, /needs its result/);
      await rejects(f, async (tx, { a, at }) => { await tx.paymentResult.create({ data: receipt(a, at, { outcome: 'success', disposition: 'applied', appliedAt: at, appliedRentalVersion: 3 }) }); }, /matching (rental event|attempt outcome)/);
      await rejects(f, async (tx, { a, at }) => { await tx.paymentResult.create({ data: receipt(a, at, { disposition: 'late' }) }); }, /needs review/);
    });
    await t.test('accepted success links attempt, result, rental event and pickup deadline atomically', async () => {
      await rolled(async tx => {
        const { a, at } = await start(tx, f); const id = randomUUID();
        await tx.paymentAttempt.update({ where: { id: a.id }, data: { status: 'succeeded', version: 2, applicationState: 'applied', acceptedAt: at } });
        await tx.rental.update({ where: { id: f.rental.id }, data: { status: 'waiting_pickup', version: 3, paymentState: 'confirmed', paymentConfirmedAt: at, pickupExpiresAt: new Date(+at + 600000) } });
        await tx.rentalEvent.create({ data: { rentalId: f.rental.id, sequence: 3, type: 'payment_result_applied', fromStatus: 'reserved', toStatus: 'waiting_pickup', actorKind: 'system', requestId: id, occurredAt: at, effectiveAt: at } });
        await tx.rentalJob.create({ data: { rentalId: f.rental.id, kind: 'pickup_expire', expectedVersion: 3, expectedDeadline: new Date(+at + 600000), runAt: new Date(+at + 600000), maxAttempts: 3, createdAt: at, updatedAt: at } });
        await tx.paymentResult.create({ data: { ...receipt(a, at), id, outcome: 'success', disposition: 'applied', appliedAt: at, appliedRentalVersion: 3 } });
      });
    });
    await t.test('late result is retained independently from rental lifecycle', async () => {
      await rolled(async tx => {
        const { a, at } = await start(tx, f);
        await tx.paymentAttempt.update({ where: { id: a.id }, data: { status: 'succeeded', applicationState: 'late', needsReview: true, acceptedAt: at, version: 2 } });
        await tx.paymentResult.create({ data: receipt(a, at, { outcome: 'success', disposition: 'late' }) });
        assert.equal((await tx.rental.findUniqueOrThrow({ where: { id: f.rental.id } })).paymentState, 'unresolved');
      });
    });
    await t.test('lease fencing, immutable scenario and finite dispatch attempts', async () => {
      await rolled(async tx => { const { job } = await start(tx, f); const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`; const running = await tx.paymentDispatchJob.update({ where: { id: job.id }, data: { status: 'running', leaseOwner: randomUUID(), leaseToken: 1, attempts: 1, lockedUntil: new Date(+clock.now + 60000) } }); assert.equal(running.attempts, 1); });
      await rejects(f, async (tx, { job }) => { await tx.paymentDispatchJob.update({ where: { id: job.id }, data: { scenario: 'success' } }); }, /identity or result is immutable/);
      await rejects(f, async (tx, { job }) => { await tx.paymentDispatchJob.update({ where: { id: job.id }, data: { status: 'running', leaseOwner: randomUUID(), leaseToken: 0, attempts: 1, lockedUntil: new Date(Date.now() + 60000) } }); }, /Invalid payment lease/);
    });
  } finally {
    await c.$executeRawUnsafe('TRUNCATE payment_results, payment_dispatch_jobs, payment_attempts, rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes, users CASCADE');
    await db.onModuleDestroy();
  }
});
