const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const url = process.env.TEST_DATABASE_URL;

test('R03 rental schema: atomicity, ownership, immutable terms, claims, requests, jobs and history',
  { skip: !url && 'Requires dedicated migrated PostgreSQL test database' }, async t => {
    assert.match(new URL(url).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    process.env.DATABASE_URL = url;
    await import('reflect-metadata');
    const { DatabaseService } = await import('../dist/database/database.service.js');
    const database = new DatabaseService(); const c = database.getClient();
    const before = await c.inventoryItem.findMany({ orderBy: { id: 'asc' } });
    const rollback = new Error('R03 rollback');
    async function fixture(tx, options = {}) {
      const user = await tx.user.create({ data: { displayName: 'R03 fixture' } });
      const item = await tx.inventoryItem.findFirstOrThrow({ where: { status: 'in_service', assignedCellId: { not: null }, product: { published: true } }, orderBy: { id: 'asc' },
        include: { product: { include: { kit: { orderBy: { position: 'asc' } }, tariffs: true } }, assignedCell: { include: { locker: { include: { pickupPoint: true } } } } } });
      const cell = item.assignedCell; const point = cell.locker.pickupPoint;
      const tariff = item.product.tariffs.find(row => row.periodCode === 'hour' && row.active);
      const now = new Date(Date.now() - (options.past ? 10 * 60000 : 0));
      const terms = 'Тестовые условия. Денежных списаний и команд устройству нет.';
      const termsHash = createHash('sha256').update(terms).digest('hex');
      const snapshot = { version: 1,
        inventoryItem: { id: item.id, productId: item.productId, displayCode: item.displayCode, name: item.product.name, description: item.product.description, conditionLabel: item.conditionLabel, conditionDetails: item.conditionDetails },
        kit: item.product.kit.map(({ name, quantity, position }) => ({ name, quantity, position })),
        pickupPoint: { id: point.id, name: point.name, address: point.address }, cell: { id: cell.id, number: cell.number },
        tariff: { id: tariff.id, revision: tariff.revision, periodCode: 'hour', durationMinutes: 60, amountMinor: tariff.amountMinor, currency: 'RUB' },
        terms: { version: 'r03-test-v1', hash: termsHash, text: terms } };
      const [fingerprint] = await tx.$queryRaw`SELECT rental_catalog_fingerprint(${JSON.stringify(snapshot)}::jsonb) AS hash`;
      const quote = await tx.rentalQuote.create({ data: { userId: user.id, inventoryItemId: item.id, productId: item.productId, cellId: cell.id, pickupPointId: point.id,
        tariffId: tariff.id, tariffRevision: tariff.revision, periodCode: 'hour', durationMinutes: 60, amountMinor: tariff.amountMinor, currency: 'RUB',
        catalogFingerprint: fingerprint.hash, termsVersion: 'r03-test-v1', termsHash, snapshot, createdAt: now, expiresAt: new Date(+now + 120000) } });
      const rentalData = { quoteId: quote.id, userId: user.id, inventoryItemId: item.id, productId: item.productId, cellId: cell.id, pickupPointId: point.id,
        periodCode: 'hour', durationMinutes: 60, amountMinor: tariff.amountMinor, currency: 'RUB', termsVersion: quote.termsVersion, termsHash,
        termsAcceptedAt: now, snapshot, reservedAt: now, reservationExpiresAt: new Date(+now + 300000), createdAt: now, updatedAt: now };
      const rental = await tx.rental.create({ data: rentalData });
      const claim = options.omitClaim ? null : await tx.inventoryClaim.create({ data: { rentalId: rental.id, inventoryItemId: item.id, cellId: cell.id, createdAt: now } });
      const event = options.omitEvent ? null : await tx.rentalEvent.create({ data: { rentalId: rental.id, sequence: 1, type: 'reservation_created', toStatus: 'reserved', actorKind: 'user', actorUserId: user.id, occurredAt: now, effectiveAt: now } });
      const job = options.omitJob ? null : await tx.rentalJob.create({ data: { rentalId: rental.id, kind: 'reservation_expire', expectedVersion: 1, expectedDeadline: rental.reservationExpiresAt, runAt: rental.reservationExpiresAt, maxAttempts: 3, createdAt: now, updatedAt: now } });
      const request = await tx.rentalRequest.create({ data: { userId: user.id, operation: 'create_rental', idempotencyKey: randomUUID(), requestHash: 'a'.repeat(64),
        rentalId: rental.id, outcome: 'succeeded', httpStatus: 201, responseBody: { rentalId: rental.id }, createdAt: now, completedAt: now } });
      return { user, item, cell, point, tariff, quote, rental, rentalData, claim, event, job, request, now };
    }
    async function rolled(work) {
      await assert.rejects(c.$transaction(async tx => { await work(tx); await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE'); throw rollback; }, { timeout: 15000 }), error => error === rollback);
    }
    async function rejects(work, message, options = {}) {
      await assert.rejects(c.$transaction(async tx => { const f = await fixture(tx, options); await work(tx, f); await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE'); }, { timeout: 15000 }), error => message.test(error.message));
    }
    async function event(tx, f, version, fromStatus, toStatus) {
      await tx.rentalEvent.create({ data: { rentalId: f.rental.id, sequence: version, type: toStatus === 'expired' ? 'reservation_expired' : 'state_changed', fromStatus, toStatus, actorKind: 'system', occurredAt: new Date(), effectiveAt: toStatus === 'expired' ? f.rental.reservationExpiresAt : f.now } });
    }
    try {
      await t.test('complete graph passes deferred checks; quote and request uniqueness hold', async () => {
        await rolled(async tx => { const f = await fixture(tx); assert.equal(f.rental.status, 'reserved'); assert.equal(f.rental.amountMinor, f.tariff.amountMinor); });
        await rejects(async (tx, f) => { await tx.rental.create({ data: { ...f.rentalData, id: randomUUID() } }); }, /Unique constraint/);
        await rejects(async (tx, f) => { await tx.rentalRequest.create({ data: { userId: f.user.id, operation: 'create_rental', idempotencyKey: f.request.idempotencyKey, requestHash: 'b'.repeat(64) } }); }, /Unique constraint/);
      });
      await t.test('missing claim, event or durable deadline cannot commit', async () => {
        await rejects(async () => {}, /active claim must commit together/, { omitClaim: true });
        await rejects(async () => {}, /transition needs its event/, { omitEvent: true });
        await rejects(async () => {}, /deadline needs a durable job/, { omitJob: true });
        await rejects(async (tx, f) => { await tx.rentalJob.delete({ where: { id: f.job.id } }); }, /deadline needs a durable job/);
      });
      await t.test('ownership FKs and immutable snapshots reject forged records', async () => {
        await rejects(async (tx, f) => { await tx.rental.update({ where: { id: f.rental.id }, data: { amountMinor: 1 } }); }, /agreed terms are immutable/);
        await rejects(async (tx, f) => { await tx.rentalQuote.update({ where: { id: f.quote.id }, data: { expiresAt: new Date(+f.now + 180000) } }); }, /Quote is immutable/);
        await rejects(async (tx, f) => { const other = await tx.user.create({ data: { displayName: 'Other' } }); await tx.rentalRequest.create({ data: { userId: other.id, operation: 'cancel_rental', idempotencyKey: randomUUID(), requestHash: 'b'.repeat(64), rentalId: f.rental.id, outcome: 'succeeded', httpStatus: 200, responseBody: { rentalId: f.rental.id }, createdAt: f.now, completedAt: new Date() } }); }, /Foreign key constraint/);
        await rejects(async (tx, f) => { await tx.rentalQuote.create({ data: { ...f.quote, id: randomUUID(), snapshot: { ...f.quote.snapshot, terms: { ...f.quote.snapshot.terms, text: 'Forged' } } } }); }, /Invalid quote snapshot/);
      });
      await t.test('active claim blocks relocation; maintenance does not release the item', async () => {
        await rejects(async (tx, f) => { await tx.inventoryItem.update({ where: { id: f.item.id }, data: { assignedCellId: null } }); }, /Claimed item cannot move/);
        await rejects(async (tx, f) => { await tx.inventoryClaim.update({ where: { id: f.claim.id }, data: { releasedAt: new Date(), releaseReason: 'unsafe' } }); }, /active claim must commit together/);
        await rolled(async tx => { const f = await fixture(tx); await tx.inventoryItem.update({ where: { id: f.item.id }, data: { status: 'maintenance' } }); assert.equal((await tx.inventoryClaim.findUnique({ where: { id: f.claim.id } })).releasedAt, null); });
      });
      await t.test('safe expiry and release are atomic; history survives later relocation', async () => {
        await rolled(async tx => {
          const f = await fixture(tx, { past: true });
          await tx.rental.update({ where: { id: f.rental.id }, data: { status: 'expired', version: 2, closedAt: f.rental.reservationExpiresAt } });
          await tx.inventoryClaim.update({ where: { id: f.claim.id }, data: { releasedAt: f.rental.reservationExpiresAt, releaseReason: 'expired' } });
          await event(tx, f, 2, 'reserved', 'expired');
          await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
          await tx.inventoryItem.update({ where: { id: f.item.id }, data: { assignedCellId: null } });
          assert.equal((await tx.rental.findUnique({ where: { id: f.rental.id } })).cellId, f.cell.id);
        });
        await rejects(async (tx, f) => { await tx.rental.update({ where: { id: f.rental.id }, data: { status: 'expired', version: 2, closedAt: f.rental.reservationExpiresAt } }); await event(tx, f, 2, 'reserved', 'expired'); }, /active claim must commit together/, { past: true });
      });
      await t.test('review retains claim; new rental version requires event and replacement deadline job', async () => {
        await rolled(async tx => { const f = await fixture(tx); await tx.rental.update({ where: { id: f.rental.id }, data: { status: 'review', paymentState: 'unresolved', reviewFromStatus: 'reserved', reviewReason: 'PAYMENT_UNKNOWN', version: 2 } }); await event(tx, f, 2, 'reserved', 'review'); });
        await rolled(async tx => { const f = await fixture(tx); await tx.rental.update({ where: { id: f.rental.id }, data: { status: 'review', paymentState: 'unresolved', reviewFromStatus: 'reserved', reviewReason: 'PAYMENT_UNKNOWN', version: 2 } }); await event(tx, f, 2, 'reserved', 'review'); await tx.rental.update({ where: { id: f.rental.id }, data: { paymentState: 'rejected', reviewReason: 'PAYMENT_REJECTED', version: 3 } }); await event(tx, f, 3, 'review', 'review'); });
        await rejects(async (tx, f) => { await tx.rentalJob.update({ where: { id: f.job.id }, data: { status: 'obsolete', finishedAt: new Date() } }); }, /deadline needs a durable job/);
        await rejects(async (tx, f) => { await tx.rental.update({ where: { id: f.rental.id }, data: { paymentState: 'unresolved', version: 2 } }); await event(tx, f, 2, 'reserved', 'reserved'); }, /deadline needs a durable job/);
        await rolled(async tx => { const f = await fixture(tx); await tx.rental.update({ where: { id: f.rental.id }, data: { paymentState: 'unresolved', version: 2 } }); await event(tx, f, 2, 'reserved', 'reserved'); await tx.rentalJob.create({ data: { rentalId: f.rental.id, kind: 'reservation_expire', expectedVersion: 2, expectedDeadline: f.rental.reservationExpiresAt, runAt: f.rental.reservationExpiresAt, maxAttempts: 3 } }); });
      });
      await t.test('tariff revision records A→B→A; cannot be forged', async () => {
        await rolled(async tx => { const f = await fixture(tx); const a = await tx.tariff.update({ where: { id: f.tariff.id }, data: { amountMinor: f.tariff.amountMinor + 1 } }); const b = await tx.tariff.update({ where: { id: f.tariff.id }, data: { amountMinor: f.tariff.amountMinor } }); assert.equal(a.revision, f.tariff.revision + 1); assert.equal(b.revision, f.tariff.revision + 2); assert.equal((await tx.rental.findUnique({ where: { id: f.rental.id } })).amountMinor, f.tariff.amountMinor); });
        await rejects(async (tx, f) => { await tx.tariff.update({ where: { id: f.tariff.id }, data: { revision: 99 } }); }, /revision is server managed/);
      });
      await t.test('unfinished requests, changed results and event edits are rejected', async () => {
        await rejects(async (tx, f) => { await tx.rentalRequest.create({ data: { userId: f.user.id, operation: 'cancel_rental', idempotencyKey: randomUUID(), requestHash: 'b'.repeat(64) } }); }, /Request must complete/);
        await rejects(async (tx, f) => { await tx.rentalRequest.update({ where: { id: f.request.id }, data: { responseBody: { rentalId: f.rental.id, token: 'unsafe' } } }); }, /Request result is immutable/);
        await rejects(async (tx, f) => { await tx.rentalEvent.update({ where: { id: f.event.id }, data: { reasonCode: 'FORGED' } }); }, /append only/);
      });
      await t.test('worker fencing counter advances once and rejects stale completion token', async () => {
        await rolled(async tx => {
          const f = await fixture(tx, { past: true }); const leaseOwner = randomUUID();
          const job = await tx.rentalJob.update({ where: { id: f.job.id }, data: { status: 'running', leaseOwner, leaseToken: 1, attempts: 1, lockedUntil: new Date(Date.now() + 60000) } });
          assert.equal(job.leaseToken, 1);
        });
        await rejects(async (tx, f) => { await tx.rentalJob.update({ where: { id: f.job.id }, data: { status: 'running', leaseOwner: randomUUID(), leaseToken: 1, attempts: 1, lockedUntil: new Date(Date.now() + 60000) } }); await tx.rentalJob.update({ where: { id: f.job.id }, data: { status: 'succeeded', leaseOwner: null, lockedUntil: null, finishedAt: new Date(), leaseToken: 0 } }); }, /Stale job token/, { past: true });
      });
      await t.test('nullable lifecycle metadata cannot bypass checks; future job cannot run early', async () => {
        await rejects(async (tx, f) => { await tx.rental.update({ where: { id: f.rental.id }, data: { status: 'review', reviewFromStatus: 'reserved', reviewReason: null, version: 2 } }); }, /rental_shape/);
        await rejects(async (tx, f) => { await tx.inventoryClaim.update({ where: { id: f.claim.id }, data: { releasedAt: new Date(), releaseReason: null } }); }, /claim_shape/);
        await rejects(async (tx, f) => { await tx.rentalJob.update({ where: { id: f.job.id }, data: { status: 'running', leaseOwner: randomUUID(), leaseToken: 1, attempts: 1, lockedUntil: new Date(Date.now() + 60000) } }); }, /Invalid job claim/);
      });
      await t.test('two concurrent reservations cannot both commit claims for one item/cell', async () => {
        const results = await Promise.allSettled([1, 2].map(() => c.$transaction(async tx => fixture(tx), { timeout: 15000 })));
        assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
        const rejected = results.find(result => result.status === 'rejected');
        assert.equal(rejected.reason.code, 'P2002');
        assert.equal(await c.inventoryClaim.count({ where: { releasedAt: null } }), 1);
        assert.equal(await c.rental.count(), 1);
      });
      assert.deepEqual(await c.inventoryItem.findMany({ orderBy: { id: 'asc' } }), before);
    } finally {
      // Dedicated throwaway DB only. Restore empty identity/rental fixtures for the other test files.
      await c.$executeRawUnsafe('TRUNCATE rental_events, rental_jobs, rental_requests, inventory_claims, rentals, rental_quotes, auth_rate_limit_buckets, identity_audit_events, external_auth_event_receipts, auth_attempts, session_tokens, auth_sessions, user_role_grants, password_credentials, auth_identities, users CASCADE');
      await database.onModuleDestroy();
    }
  });
