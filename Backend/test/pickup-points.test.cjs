const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const path = '/api/v1/pickup-points';

async function serve(databaseUrl, run) {
  if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
  else delete process.env.DATABASE_URL;
  const { createApp } = await import('../dist/create-app.js');
  const app = await createApp();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    await run(suffix => fetch(base + path + suffix), app);
  } finally {
    await app.close();
  }
}

async function expectError(response, status, code) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.code, code);
  assert.match(body.requestId, /^[0-9a-f-]{36}$/);
  assert.equal(typeof body.message, 'string');
  return body;
}

test('validates queries and returns a safe 503 with no database configured', async () => {
  await serve(undefined, async get => {
    const duplicate = await expectError(await get('?q=a&q=b'), 400, 'INVALID_QUERY');
    assert.equal(typeof duplicate.fieldErrors.q, 'string');
    await expectError(await get('?limit=2'), 400, 'INVALID_QUERY');
    await expectError(await get('?q=' + 'a'.repeat(101)), 400, 'INVALID_QUERY');
    await expectError(await get('/not-a-uuid'), 404, 'PICKUP_POINT_NOT_FOUND');
    await expectError(await get('/' + randomUUID() + '?q=any'), 400, 'INVALID_QUERY');
    await expectError(await get(''), 503, 'SERVICE_UNAVAILABLE');
  });
});

test('returns a safe 503 when the configured PostgreSQL socket is unreachable', async () => {
  await serve('postgresql://test:test@127.0.0.1:1/beri_c05_test_unreachable', async get => {
    const error = await expectError(await get(''), 503, 'SERVICE_UNAVAILABLE');
    assert.deepEqual(Object.keys(error).sort(), ['code', 'message', 'requestId']);
  });
});

const integrationUrl = process.env.TEST_DATABASE_URL;
test('reads seeded points, filters results and counts visible and available inventory',
  { skip: !integrationUrl && 'Requires a dedicated C05 test database with the C04 seed' }, async t => {
    assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    await serve(integrationUrl, async (get, app) => {
      const response = await get('');
      assert.equal(response.status, 200);
      const { items } = await response.json();
      const first = items.find(point => point.name === 'Холл дома № 12');
      const empty = items.find(point => point.name === 'Холл дома № 24');
      assert.deepEqual(items.map(point => point.id), items.map(point => point.id).sort());
      assert.equal(items.length, 2);
      assert.deepEqual(first.inventory, { totalCount: 8, availableCount: 8, categories: ['technology', 'leisure'] });
      assert.deepEqual(empty.inventory, { totalCount: 0, availableCount: 0, categories: [] });
      assert.equal(empty.status, 'available');
      assert.deepEqual(await (await get('/' + first.id)).json(), first);
      async function search(q) {
        const response = await get('?q=' + encodeURIComponent(q));
        assert.equal(response.status, 200);
        const body = await response.json();
        assert.deepEqual(Object.keys(body), ['items']);
        return body.items;
      }
      await t.test('Russian search matches names and addresses independently and keeps inventory intact', async () => {
        assert.deepEqual(await search('  хОЛЛ дОмА № 12  '), [first]);
        assert.deepEqual(await search('УЛ. ПРИМЕРНАЯ, 24'), [empty]);
        assert.deepEqual(await search('  ПРИМЁРНАЯ, 12  '), [first]);
        assert.deepEqual(await search('ХОЛЛ'), items);
        assert.deepEqual(await search('  '), items);
        assert.deepEqual(await search('%'), []);
        assert.deepEqual(await search('_'), []);
      });
      await expectError(await get('/' + randomUUID()), 404, 'PICKUP_POINT_NOT_FOUND');

      const { DatabaseService } = await import('../dist/database/database.service.js');
      const client = app.get(DatabaseService).getClient();
      await t.test('stored Ё and ё match е in a name and a partial address', async () => {
        const point = { name: 'Ёлки', address: 'ул. Берёзовая, 7' };
        try {
          await client.pickupPoint.update({ where: { id: empty.id }, data: point });
          assert.deepEqual(await search('елки'), [{ ...empty, ...point }]);
          assert.deepEqual(await search('БЕРЕЗ'), [{ ...empty, ...point }]);
        } finally {
          await client.pickupPoint.update({ where: { id: empty.id }, data: { name: empty.name, address: empty.address } });
        }
      });
      try {
        await client.$executeRaw`
          UPDATE public.inventory_items
          SET status = CASE WHEN display_code = 'DEMO-C04-01' THEN 'maintenance'::"InventoryStatus"
                            ELSE 'retired'::"InventoryStatus" END
          WHERE display_code IN ('DEMO-C04-01', 'DEMO-C04-02')
        `;
        await client.$executeRaw`
          UPDATE public.tariffs SET active = false
          WHERE product_id = (SELECT product_id FROM public.inventory_items WHERE display_code = 'DEMO-C04-03')
        `;
        const partial = await (await get('/' + first.id)).json();
        assert.deepEqual(partial.inventory, { totalCount: 7, availableCount: 5, categories: ['technology', 'leisure'] });
        await client.$executeRaw`
          UPDATE public.pickup_points SET status = 'maintenance', unavailable_reason = 'Техобслуживание'
          WHERE id = ${first.id}::uuid
        `;
        const closed = await (await get('/' + first.id)).json();
        assert.equal(closed.status, 'unavailable');
        assert.equal(closed.unavailableReason, 'Техобслуживание');
        assert.deepEqual(closed.inventory, { totalCount: 7, availableCount: 0, categories: ['technology', 'leisure'] });
      } finally {
        await client.$executeRaw`
          UPDATE public.pickup_points SET status = 'available', unavailable_reason = NULL WHERE id = ${first.id}::uuid
        `;
        await client.$executeRaw`
          UPDATE public.inventory_items SET status = 'in_service' WHERE display_code IN ('DEMO-C04-01', 'DEMO-C04-02')
        `;
        await client.$executeRaw`
          UPDATE public.tariffs SET active = true
          WHERE product_id = (SELECT product_id FROM public.inventory_items WHERE display_code = 'DEMO-C04-03')
        `;
      }
    });
  });
