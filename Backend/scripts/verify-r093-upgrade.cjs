const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const { expiryFixture } = require('../test/support/expiry-fixture.cjs');
(async () => {
  assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
  assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/beri_c06_test_[a-f0-9]{12}$/);
  const { DatabaseService } = await import('../dist/database/database.service.js');
  const { testRentalTerms } = await import('../dist/modules/policies/index.js');
  const db = new DatabaseService(); const c = db.getClient();
  const target = require('node:path').resolve(__dirname, '../.r093-upgrade-snapshot.json');
  const tables = ['pickup_points','locker_devices','locker_cells','products','product_photos','kit_items','tariffs','inventory_items','users','auth_identities','password_credentials','user_role_grants','auth_sessions','session_tokens','auth_attempts','external_auth_event_receipts','identity_audit_events','auth_rate_limit_buckets','rentals','rental_quotes','rental_requests','rental_events','rental_jobs','inventory_claims'];
  async function snapshot() { const result = {}; for(const table of tables) result[table] = (await c.$queryRawUnsafe(`SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY to_jsonb(t)::text`)).map(r => r.row); return result; }
  try {
    if(process.argv[2] === 'before') { await expiryFixture(c,testRentalTerms); writeFileSync(target,JSON.stringify(await snapshot())); console.log('Snapshot: 24 previous tables including rental graph'); }
    else { assert.deepEqual(await snapshot(), JSON.parse(readFileSync(target))); for(const table of ['payment_attempts','payment_results','payment_dispatch_jobs']) assert.equal((await c.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${table}"`))[0].n,0); console.log('Preserved all rows of 24 previous tables; 3 payment tables empty'); }
  } finally { await db.onModuleDestroy(); }
})().catch(error => { console.error(error); process.exitCode=1; });
