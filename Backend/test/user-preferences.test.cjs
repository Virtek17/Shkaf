const { test } = require('node:test');
const assert = require('node:assert/strict');
const integrationUrl = process.env.TEST_DATABASE_URL;

test('A07.2 reminder preference lives in users, defaults true and preserves false',
  { skip: !integrationUrl && 'Requires dedicated migrated PostgreSQL test database' }, async () => {
    assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    process.env.DATABASE_URL = integrationUrl;
    await import('reflect-metadata');
    const { DatabaseService } = await import('../dist/database/database.service.js');
    const database = new DatabaseService();
    const client = database.getClient();
    const rollback = new Error('A07.2 rollback');
    try {
      await assert.rejects(client.$transaction(async tx => {
        const { registerRenter } = await import('../dist/modules/users/index.js');
        const id = await registerRenter(tx, 'Reminder fixture');
        const initial = await tx.user.findUniqueOrThrow({ where: { id } });
        assert.equal(initial.rentalReminders, true);
        const changed = await tx.user.update({ where: { id }, data: { rentalReminders: false } });
        assert.equal(changed.rentalReminders, false);
        assert.ok(+changed.updatedAt >= +initial.updatedAt);
        assert.equal((await tx.user.findUniqueOrThrow({ where: { id } })).rentalReminders, false);
        const columns = await tx.$queryRaw`SELECT is_nullable, data_type, column_default FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'rental_reminders'`;
        assert.deepEqual(columns, [{ is_nullable: 'NO', data_type: 'boolean', column_default: 'true' }]);
        const tables = await tx.$queryRaw`SELECT to_regclass('public.user_preferences')::text AS name`;
        assert.equal(tables[0].name, null);
        const theme = await tx.$queryRaw`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'theme'`;
        assert.equal(theme.length, 0);
        throw rollback;
      }), error => error === rollback);
    } finally { await database.onModuleDestroy(); }
  });
