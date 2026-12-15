const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

async function serve(databaseUrl, run) {
  if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
  else delete process.env.DATABASE_URL;
  const { createApp } = await import('../dist/create-app.js');
  const app = await createApp();
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    await run(suffix => fetch(base + '/api/v1/products' + suffix), app);
  } finally { await app.close(); }
}

async function expectError(response, status, code) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.code, code);
  assert.match(body.requestId, /^[0-9a-f-]{36}$/);
  assert.equal(typeof body.message, 'string');
  assert.deepEqual(Object.keys(body).sort(),
    (status === 400 ? ['code', 'fieldErrors', 'message', 'requestId'] : ['code', 'message', 'requestId']));
  return body;
}

test('catalog rejects invalid transport data before reading the database', async () => {
  await serve(undefined, async get => {
    for (const query of ['?q=a&q=b', '?category=all', '?category=technology&category=leisure',
      '?pickupPointId=a&pickupPointId=b', '?pickupPointId=bad', '?pickupPointId=',
      '?limit=20', '?cursor=a', '?q=' + 'a'.repeat(101), '?q=%00', '?q[x]=a']) {
      await expectError(await get(query), 400, 'INVALID_QUERY');
    }
    await expectError(await get('/bad'), 404, 'PRODUCT_NOT_FOUND');
    await expectError(await get('/' + randomUUID() + '?q=a'), 400, 'INVALID_QUERY');
    await expectError(await get(''), 503, 'SERVICE_UNAVAILABLE');
  });
});

test('catalog hides connection details on PostgreSQL failure', async () => {
  await serve('postgresql://test:test@127.0.0.1:1/beri_c06_test_unreachable', async get => {
    await expectError(await get(''), 503, 'SERVICE_UNAVAILABLE');
  });
});

const integrationUrl = process.env.TEST_DATABASE_URL;
test('catalog implements S03 over PostgreSQL: filters, physical items, gallery and availability',
  { skip: !integrationUrl && 'Requires a disposable C05/C06 database with the C04 seed' }, async t => {
    assert.match(new URL(integrationUrl).pathname, /^\/beri_c0[56]_test_[a-z0-9_]+$/);
    await serve(integrationUrl, async (get, app) => {
      async function list(query = '') {
        const response = await get(query);
        assert.equal(response.status, 200);
        const body = await response.json();
        assert.deepEqual(Object.keys(body), ['items']);
        return body.items;
      }
      async function detail(id) {
        const response = await get('/' + id);
        assert.equal(response.status, 200);
        return response.json();
      }
      const { DatabaseService } = await import('../dist/database/database.service.js');
      const database = app.get(DatabaseService);
      const client = database.getClient();
      const baseline = await list();
      assert.equal(baseline.length, 8);
      assert.deepEqual(baseline.map(i => i.id), baseline.map(i => i.id).sort());
      const byCode = n => baseline.find(i => i.displayCode === 'DEMO-C04-' + n);
      const pointId = baseline[0].pickupPoint.id;
      const empty = await client.pickupPoint.findFirstOrThrow({ where: { id: { not: pointId } } });
      // Resolve the product from the physical item in PostgreSQL, independently of
      // both the API's productId and its JSON price projection.
      const source = await client.$queryRaw`
        SELECT i.id AS "itemId", t.period_code::text AS "periodCode",
               t.duration_minutes AS "durationMinutes", t.amount_minor AS "amountMinor", t.currency
        FROM inventory_items i JOIN tariffs t ON t.product_id = i.product_id
        WHERE t.active ORDER BY t.duration_minutes, t.id`;
      for (const item of baseline) {
        const expected = source.filter(row => row.itemId === item.id)
          .map(({ periodCode, durationMinutes, amountMinor, currency }) => ({ periodCode, durationMinutes, amountMinor, currency }));
        assert.deepEqual(item.startingPrice, expected[0], `list price for ${item.displayCode}`);
        for (const field of ['id', 'productId', 'displayCode', 'name', 'category']) assert.equal(typeof item[field], 'string');
        assert.ok(Number.isSafeInteger(item.startingPrice.amountMinor));
        assert.equal(item.startingPrice.currency, 'RUB');
        assert.deepEqual(Object.keys(item).sort(), ['availability', 'category', 'displayCode', 'id', 'name', 'photoUrl', 'pickupPoint', 'productId', 'startingPrice'].sort());
        assert.deepEqual(item.availability, { status: 'available', reason: null });
        assert.equal(item.photoUrl, null);
        assert.deepEqual(Object.keys(item.pickupPoint).sort(), ['address', 'id', 'name']);
        const full = await detail(item.id);
        assert.deepEqual(full.startingPrice, expected[0], `detail price for ${item.displayCode}`);
        assert.deepEqual(full.tariffs, expected, `all tariffs for ${item.displayCode}`);
        assert.deepEqual(Object.keys(full).sort(), [...Object.keys(item), 'photoUrls', 'description', 'condition', 'kit', 'tariffs'].sort());
        const { photoUrls, description, condition, kit, tariffs, ...summary } = full;
        assert.deepEqual(summary, item);
        assert.deepEqual(photoUrls, []);
        assert.equal(typeof description, 'string');
        assert.equal(condition.label, 'Хорошее');
        assert.equal(condition.details, null);
        assert.deepEqual(kit, await client.kitItem.findMany({ where: { productId: item.productId }, orderBy: { position: 'asc' }, select: { id: true, name: true, quantity: true } }));
        assert.deepEqual(tariffs.map(t => t.periodCode), ['hour', 'three-hours', 'day']);
        assert.deepEqual(tariffs.map(t => t.durationMinutes), [60, 180, 1440]);
      }
      await t.test('the backend withholds a list or detail with a one-kopeck projection error', async t => {
        // Change only the SQL result in memory. The independent Prisma read still sees the real tariff.
        const injected = [];
        const altered = client.$extends({
          query: {
            async $queryRaw({ args, query }) {
              const rows = await query(args);
              const item = rows[0]?.item;
              if (item?.startingPrice) {
                const price = item.tariffs ? item.tariffs.at(-1) : item.startingPrice;
                price.amountMinor += 1;
                injected.push(price.periodCode);
              }
              return rows;
            },
          },
        });
        t.mock.method(database, 'getClient', () => altered);
        await expectError(await get(''), 500, 'INTERNAL_ERROR');
        await expectError(await get('/' + byCode('01').id), 500, 'INTERNAL_ERROR');
        assert.deepEqual(injected, ['hour', 'day']);
      });
      await t.test('starting price follows the shortest active period, including a zero price', async () => {
        const item = byCode('01');
        const original = await client.tariff.findMany({ where: { productId: item.productId, active: true } });
        const hour = original.find(tariff => tariff.periodCode === 'hour');
        const three = original.find(tariff => tariff.periodCode === 'three_hours');
        const hourly = { periodCode: 'hour', durationMinutes: 60, amountMinor: 2345, currency: 'RUB' };
        const free = { periodCode: 'three-hours', durationMinutes: 180, amountMinor: 0, currency: 'RUB' };
        async function check(startingPrice) {
          const listed = (await list()).find(row => row.id === item.id);
          const full = await detail(item.id);
          assert.deepEqual(listed.startingPrice, startingPrice);
          assert.deepEqual(full.startingPrice, startingPrice);
          assert.deepEqual(full.tariffs.find(tariff => tariff.periodCode === 'three-hours'), free);
        }
        try {
          await client.tariff.update({ where: { id: hour.id }, data: { amountMinor: hourly.amountMinor } });
          await client.tariff.update({ where: { id: three.id }, data: { amountMinor: free.amountMinor } });
          await check(hourly);
          await client.tariff.update({ where: { id: hour.id }, data: { active: false } });
          await check(free);
        } finally {
          for (const { id, amountMinor, active } of [hour, three]) {
            await client.tariff.update({ where: { id }, data: { amountMinor, active } });
          }
        }
      });
      assert.deepEqual(await list('?q=   '), baseline);
      assert.deepEqual(await list('?pickupPointId=' + pointId), baseline);
      assert.deepEqual(await list('?pickupPointId=' + empty.id), []);
      await t.test('Russian search includes the first letter and preserves category and point filters', async () => {
        for (const q of ['Шпатель', 'шпатель', '  ШПаТЕЛЬ  ', 'шПа', 'ПАТЕЛЬ']) {
          assert.deepEqual(await list('?q=' + encodeURIComponent(q)), [byCode('01')], q);
        }
        const search = '?q=' + encodeURIComponent('ШВЁЙНАЯ'.normalize('NFD'));
        assert.deepEqual(await list(search + '&category=technology&pickupPointId=' + pointId), [byCode('07')]);
        assert.deepEqual(await list(search + '&category=leisure'), []);
        assert.deepEqual(await list(search + '&pickupPointId=' + empty.id), []);
      });
      assert.deepEqual(await list('?q=' + encodeURIComponent('  ШВЁЙНАЯ  ')), [byCode('07')]);
      assert.deepEqual(await list('?q=' + encodeURIComponent('насос') + '&category=technology&pickupPointId=' + pointId), [byCode('04')]);
      assert.deepEqual(await list('?q=' + encodeURIComponent('насос') + '&category=leisure'), []);
      assert.equal((await list('?category=leisure')).length, 2);
      for (const q of ['%', '_', "' OR 1=1 --", 'ничего не найдено']) assert.deepEqual(await list('?q=' + encodeURIComponent(q)), []);
      await expectError(await get('?pickupPointId=' + randomUUID()), 404, 'PICKUP_POINT_NOT_FOUND');
      await expectError(await get('/' + randomUUID()), 404, 'PRODUCT_NOT_FOUND');

      const originals = await client.inventoryItem.findMany();
      const cells = await client.lockerCell.findMany();
      const spare = cells.find(c => c.number === '09');
      const cloneId = randomUUID();
      const photoIds = [];
      try {
        // Insert photos out of order: the stored position, not insertion order, defines the gallery.
        for (const [item, position, url] of [
          [byCode('01'), 20, 'https://example.com/back.jpg'],
          [byCode('01'), 0, 'https://example.com/front.jpg'],
          [byCode('01'), 10, 'https://example.com/kit.jpg'],
          [byCode('02'), 0, 'https://example.com/single.jpg'],
        ]) {
          const photo = await client.productPhoto.create({ data: { productId: item.productId, position, url } });
          photoIds.push(photo.id);
        }
        assert.deepEqual((await detail(byCode('01').id)).photoUrls, ['https://example.com/front.jpg', 'https://example.com/kit.jpg', 'https://example.com/back.jpg']);
        assert.deepEqual((await detail(byCode('02').id)).photoUrls, ['https://example.com/single.jpg']);
        assert.equal((await list()).find(i => i.id === byCode('01').id).photoUrl, 'https://example.com/front.jpg');
        await client.inventoryItem.create({ data: { id: cloneId, productId: byCode('01').productId, assignedCellId: spare.id, displayCode: 'C06-CLONE', conditionLabel: 'Новое', conditionDetails: 'Тестовый экземпляр' } });
        assert.equal((await list('?q=' + encodeURIComponent('Шпатель'))).length, 2);
        assert.deepEqual((await detail(cloneId)).condition, { label: 'Новое', details: 'Тестовый экземпляр' });
        await client.inventoryItem.update({ where: { id: byCode('01').id }, data: { status: 'maintenance' } });
        await client.inventoryItem.update({ where: { id: byCode('02').id }, data: { status: 'retired' } });
        await client.inventoryItem.update({ where: { id: byCode('03').id }, data: { assignedCellId: null } });
        await client.product.update({ where: { id: byCode('04').productId }, data: { published: false } });
        await client.tariff.updateMany({ where: { productId: byCode('05').productId }, data: { active: false } });
        const altered = await list();
        assert.equal(altered.length, 6);
        assert.deepEqual((await detail(byCode('01').id)).availability, { status: 'unavailable', reason: 'MAINTENANCE' });
        assert.deepEqual((await detail(cloneId)).availability, { status: 'available', reason: null });
        for (const n of ['02', '03', '04']) await expectError(await get('/' + byCode(n).id), 404, 'PRODUCT_NOT_FOUND');
        const noPrice = await detail(byCode('05').id);
        assert.equal(altered.find(item => item.id === noPrice.id).startingPrice, null);
        assert.deepEqual(noPrice.availability, { status: 'unavailable', reason: 'NO_ACTIVE_TARIFF' });
        assert.equal(noPrice.startingPrice, null);
        assert.deepEqual(noPrice.tariffs, []);
        // Check all levels of maintenance, including priority over missing tariffs.
        for (const [model, where] of [
          [client.pickupPoint, { id: pointId }],
          [client.lockerDevice, { id: spare.lockerId }],
          [client.lockerCell, { id: originals.find(i => i.id === byCode('05').id).assignedCellId }],
        ]) {
          await model.update({ where, data: { status: 'maintenance' } });
          assert.deepEqual((await detail(byCode('05').id)).availability, { status: 'unavailable', reason: 'MAINTENANCE' });
          await model.update({ where, data: { status: 'available' } });
        }
        await client.tariff.updateMany({ where: { productId: byCode('06').productId, periodCode: 'hour' }, data: { active: false } });
        const longer = await detail(byCode('06').id);
        assert.equal(longer.startingPrice.periodCode, 'three-hours');
        assert.deepEqual(longer.tariffs.map(t => t.durationMinutes), [180, 1440]);
      } finally {
        await client.inventoryItem.deleteMany({ where: { id: cloneId } });
        await client.productPhoto.deleteMany({ where: { id: { in: photoIds } } });
        for (const item of originals) await client.inventoryItem.update({ where: { id: item.id }, data: { status: item.status, assignedCellId: item.assignedCellId } });
        await client.product.update({ where: { id: byCode('04').productId }, data: { published: true } });
        await client.tariff.updateMany({ where: { productId: { in: [byCode('05').productId, byCode('06').productId] } }, data: { active: true } });
        await client.pickupPoint.update({ where: { id: pointId }, data: { status: 'available' } });
        await client.lockerDevice.update({ where: { id: spare.lockerId }, data: { status: 'available' } });
        await client.lockerCell.updateMany({ data: { status: 'available' } });
      }
    });
  });
