const { test } = require('node:test');
const assert = require('node:assert/strict');
const integrationUrl = process.env.TEST_DATABASE_URL;

test('search folds Cyrillic on a C-collated column even when the database uses ICU',
  { skip: !integrationUrl && 'Requires dedicated PostgreSQL' }, async () => {
    assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    process.env.DATABASE_URL = integrationUrl;
    const { DatabaseService } = await import('../dist/database/database.service.js');
    const { Prisma } = await import('../dist/generated/prisma/client.js');
    const { containsSearchText } = await import('../dist/database/text-search.js');
    const db = new DatabaseService();
    try {
      // Force the problematic collation locally without changing any database settings.
      const rows = await db.getClient().$queryRaw`
        SELECT name FROM (VALUES ('Шпатель' COLLATE "C"), ('Шуруповёрт' COLLATE "C")) AS products(name)
        WHERE ${containsSearchText(Prisma.sql`name`, 'шпатель')}`;
      assert.deepEqual(rows, [{ name: 'Шпатель' }]);
    } finally {
      await db.onModuleDestroy();
    }
  });
