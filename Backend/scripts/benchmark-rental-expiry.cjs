// FIX-08. Run in its own process with a fresh, seeded C09 database. No workers.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { Client } = require('pg');
const { validateTestDatabase } = require('./check-test-database.cjs');
const { expiryFixture } = require('../test/support/expiry-fixture.cjs');

const cases = [
  ...[0, 1, 5, 20, 50, 100].map(due => ({ due, filter: 'active', limit: 20 })),
  { due: 20, filter: 'history', limit: 1 },
  { due: 20, filter: 'history', limit: 20 },
];
const rounds = 7;

async function addCapacity(db) {
  const { productId, assignedCell } = await db.inventoryItem.findFirstOrThrow({
    where: { status: 'in_service', assignedCellId: { not: null }, product: { published: true } },
    include: { assignedCell: { include: { locker: true } } }, orderBy: { id: 'asc' },
  });
  const count = Math.max(...cases.map(c => c.due));
  const lockers = Array.from({ length: Math.ceil(count / 20) }, (_, index) => ({
    id: randomUUID(), pickupPointId: assignedCell.locker.pickupPointId, code: 'FIX08-' + index, name: 'FIX-08',
  }));
  const cells = Array.from({ length: count }, (_, i) => ({
    id: randomUUID(), lockerId: lockers[Math.floor(i / 20)].id, number: String(i % 20 + 1),
  }));
  await db.lockerDevice.createMany({ data: lockers });
  await db.lockerCell.createMany({ data: cells });
  await db.inventoryItem.createMany({ data: cells.map((cell, i) => ({
    productId, assignedCellId: cell.id, displayCode: 'FIX08-' + i, conditionLabel: 'FIX-08',
  })) });
}

// Only one request at a time. Count calls reaching pg, not Prisma methods or trigger internals.
// The wrappers forward all work to the real implementations and never retain SQL or parameters.
function instrument(store) {
  const query = Client.prototype.query;
  const reconcile = store.reconcile;
  let current;
  Client.prototype.query = function (...args) {
    if (current) current.sql++;
    return query.apply(this, args);
  };
  store.reconcile = async function (...args) {
    const before = current.sql;
    const start = performance.now();
    try { return await reconcile.apply(this, args); }
    finally {
      current.reconcileMs = performance.now() - start;
      current.reconcileSql = current.sql - before;
    }
  };
  return {
    async read(url, token, { filter, limit }) {
      const path = '/api/v1/rentals?filter=' + filter + '&limit=' + limit;
      const headers = { Authorization: 'Bearer ' + token };
      current = { sql: 0 };
      const start = performance.now();
      try {
        const response = await fetch(url + path, { headers });
        const body = await response.json();
        current.httpMs = performance.now() - start;
        assert.equal(response.status, 200, 'HTTP ' + response.status + ' ' + body.code);
        assert.ok(current.sql > current.reconcileSql && current.reconcileSql > 0);
        assert.equal(body.items.length, filter === 'active' ? 0 : limit);
        assert.ok(body.items.every(row => row.status === 'expired'));
        return current;
      } finally { current = null; }
    },
    restore() {
      Client.prototype.query = query;
      store.reconcile = reconcile;
    },
  };
}

async function verify(db, ids, expected) {
  assert.equal(await db.rental.count({ where: { status: 'reserved' } }), 0);
  if (!ids.length) return;
  const [row] = await db.$queryRaw`
    SELECT count(*)::int AS processed FROM rentals r
    JOIN inventory_claims c ON c.rental_id = r.id AND c.released_at = r.reservation_expires_at
    JOIN rental_jobs j ON j.rental_id = r.id AND j.kind = 'reservation_expire' AND j.status = 'succeeded'
    JOIN rental_events e ON e.rental_id = r.id AND e.sequence = 2 AND e.type = 'reservation_expired'
    WHERE r.id = ANY(${ids}::uuid[]) AND r.status = 'expired' AND r.version = 2
      AND r.closed_at = r.reservation_expires_at AND e.effective_at = r.reservation_expires_at`;
  assert.equal(row.processed, expected);
}

function summary(samples) {
  const median = values => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
  const ms = value => Number(value.toFixed(2));
  const sql = values => [...new Set(values)].join('/');
  return cases.map(({ filter, limit, due }) => {
    const group = samples.filter(s => s.filter === filter && s.limit === limit && s.due === due);
    const first = group.map(s => s.first);
    const times = first.map(s => s.httpMs);
    return {
      filter, limit, due, n: group.length, min: ms(Math.min(...times)), median: ms(median(times)), max: ms(Math.max(...times)),
      reconcileMs: ms(median(first.map(s => s.reconcileMs))), repeatMs: ms(median(group.map(s => s.repeat.httpMs))),
      sql: sql(first.map(s => s.sql)), reconcileSql: sql(first.map(s => s.reconcileSql)),
      repeatSql: sql(group.map(s => s.repeat.sql)), repeatReconcileSql: sql(group.map(s => s.repeat.reconcileSql)),
    };
  });
}

async function main() {
  try { validateTestDatabase(process.env); }
  catch {
    console.error('FIX-08 requires matching DATABASE_URL and TEST_DATABASE_URL for a fresh C09 test database.');
    process.exitCode = 1;
    return;
  }
  assert.notEqual(process.env.NODE_ENV, 'production');
  process.env.NODE_ENV = 'test';
  process.env.AUTH_DEV_ENABLED = 'true';
  process.env.AUTH_RATE_LIMIT_SECRET = randomUUID();
  const { createApp } = await import('../dist/create-app.js');
  const { DatabaseService } = await import('../dist/database/database.service.js');
  const { OwnRentalsService } = await import('../dist/modules/rentals/application/own-rentals-service.js');
  const { testRentalTerms } = await import('../dist/modules/policies/index.js');
  const app = await createApp();
  app.useLogger(false);
  let probe;
  try {
    const db = app.get(DatabaseService).getClient();
    const [info] = await db.$queryRaw`SELECT current_database() AS name, current_setting('server_version') AS version`;
    assert.equal('/' + info.name, new URL(process.env.TEST_DATABASE_URL).pathname);
    assert.equal(await db.user.count(), 0, 'Use a fresh dedicated database with demo catalog only');
    await addCapacity(db);
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const register = await fetch(url + '/api/v1/auth/dev/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'fix08_benchmark', password: randomUUID() }),
    });
    assert.equal(register.status, 201);
    const { user, accessToken } = await register.json();
    probe = instrument(app.get(OwnRentalsService).store);
    console.log('Node', process.version, 'PostgreSQL', info.version, process.platform, process.arch);

    async function pair(scenario) {
      const ids = [];
      for (let i = 0; i < scenario.due; i++) {
        const { rental } = await expiryFixture(db, testRentalTerms, { userId: user.userId, past: true });
        ids.push(rental.id);
      }
      assert.equal(await db.rental.count({ where: { status: 'reserved', userId: user.userId } }), scenario.due);
      const first = await probe.read(url, accessToken, scenario);
      const repeat = await probe.read(url, accessToken, scenario);
      await verify(db, ids, scenario.due);
      return { ...scenario, first, repeat };
    }

    // Warm up both paths and their connections. Closed rentals remain in history.
    for (const scenario of [cases[0], cases[2], cases.at(-1), cases.at(-2)]) await pair(scenario);
    const samples = [];
    for (let round = 1; round <= rounds; round++) {
      for (const scenario of round % 2 ? cases : cases.toReversed()) {
        const sample = await pair(scenario);
        samples.push(sample);
        console.log('SAMPLE', JSON.stringify({ round, ...sample }, (_, v) => typeof v === 'number' ? +v.toFixed(3) : v));
      }
    }
    console.log('SUMMARY', JSON.stringify(summary(samples)));
  } finally {
    probe?.restore();
    await app.close();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error('FIX-08 failed', error.code ?? error.name, error.code === 'ERR_ASSERTION' ? error.message : '');
    process.exitCode = 1;
  });
}
