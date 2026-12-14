const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const integrationUrl = process.env.TEST_DATABASE_URL;

test('A03 schema enforces identity ownership, roles, token rotation and preserves catalog',
  { skip: !integrationUrl && 'Requires dedicated migrated PostgreSQL test database' }, async () => {
    assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    process.env.DATABASE_URL = integrationUrl;
    await import('reflect-metadata');
    const { DatabaseService } = await import('../dist/database/database.service.js');
    const service = new DatabaseService();
    const rollback = new Error('A03 rollback');
    try {
      const client = service.getClient();
      const before = await client.inventoryItem.findMany({ orderBy: { id: 'asc' } });
      await assert.rejects(client.$transaction(async tx => {
        await tx.$executeRawUnsafe(`CREATE FUNCTION pg_temp.a03_reject(statement text, expected_state text) RETURNS void LANGUAGE plpgsql AS $$
          DECLARE actual_state text;
          BEGIN
            BEGIN EXECUTE statement;
            EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual_state = RETURNED_SQLSTATE;
              IF actual_state = expected_state THEN RETURN; END IF;
              RAISE EXCEPTION 'Expected SQLSTATE %, got %', expected_state, actual_state;
            END;
            RAISE EXCEPTION 'Expected statement rejection with SQLSTATE %', expected_state;
          END $$`);
        await tx.$executeRawUnsafe(readFileSync(resolve(__dirname, '../prisma/verify-identity.sql'), 'utf8'));
        throw rollback;
      }, { timeout: 15000 }), error => error === rollback);
      assert.deepEqual(await client.inventoryItem.findMany({ orderBy: { id: 'asc' } }), before);
      assert.equal(await client.user.count(), 0);
    } finally { await service.onModuleDestroy(); }
  });
