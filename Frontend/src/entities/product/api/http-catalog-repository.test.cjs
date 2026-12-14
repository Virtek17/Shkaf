const { test } = require('node:test');
const assert = require('node:assert/strict');
const { httpCatalogRepository } = require('./http-catalog-repository.ts');
const { formatCatalogPrice, formatCatalogMoney, availabilityMessage } = require('../model/catalog-product.ts');

const hour = { periodCode: 'hour', durationMinutes: 60, amountMinor: 15000, currency: 'RUB' };
const summary = {
  id: 'inventory-1', productId: 'shared-product', displayCode: 'PHOTO-A', name: 'Фотоаппарат', category: 'technology', photoUrl: null,
  pickupPoint: { id: 'point-1', name: 'Холл', address: 'ул. Примерная, 12' },
  availability: { status: 'available', reason: null }, startingPrice: hour,
};
const detail = () => ({ ...structuredClone(summary), photoUrls: [], description: 'Описание из БД',
  condition: { label: 'Хорошее', details: null }, kit: [{ id: 'kit-1', name: 'Аккумулятор', quantity: 2 }],
  tariffs: [hour, { periodCode: 'three-hours', durationMinutes: 180, amountMinor: 40000, currency: 'RUB' }] });
async function transport(run) {
  const previousFetch = global.fetch;
  const previousUrl = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'http://example.invalid:3000';
  try { await run(); } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = previousUrl;
  }
}

test('catalog sends combined server filters and full results without pagination', () => transport(async () => {
  const controller = new AbortController();
  global.fetch = async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/api/v1/products');
    assert.deepEqual([...parsed.searchParams], [['q', 'камера & объектив'], ['category', 'technology'], ['pickupPointId', 'point-1']]);
    assert.equal(options.signal, controller.signal);
    return Response.json({ items: [{ ...summary, privateValue: 'must not escape' }] });
  };
  assert.deepEqual(await httpCatalogRepository.list({ q: ' камера & объектив ', category: 'technology', pickupPointId: 'point-1' }, controller.signal), [summary]);
  global.fetch = async url => {
    assert.equal(url, 'http://example.invalid:3000/api/v1/products');
    return Response.json({ items: [] });
  };
  assert.deepEqual(await httpCatalogRepository.list({}), []);
}));

test('detail loads without a list and retains ordered gallery, kit quantities and server tariffs', () => transport(async () => {
  for (const photoUrls of [[], ['https://example.com/front.jpg'], ['https://example.com/front.jpg', 'https://example.com/back.jpg']]) {
    const response = { ...detail(), photoUrls, photoUrl: photoUrls[0] ?? null };
    global.fetch = async url => {
      assert.equal(url, 'http://example.invalid:3000/api/v1/products/inventory-1');
      return Response.json(response);
    };
    const item = await httpCatalogRepository.find('inventory-1');
    assert.deepEqual(item, response);
    assert.equal(item.tariffs[1].amountMinor, 40000); // A three-hour price is not the hourly price multiplied by three.
    assert.deepEqual(item.kit, [{ id: 'kit-1', name: 'Аккумулятор', quantity: 2 }]);
  }
  assert.equal(formatCatalogMoney(15050), '150,5 ₽');
  assert.equal(formatCatalogPrice(null), 'Нет тарифа');
}));

test('404 is absent detail; other HTTP, network and cancellation failures stay errors', () => transport(async () => {
  global.fetch = async url => {
    assert.equal(url, 'http://example.invalid:3000/api/v1/products/a%2Fb');
    return new Response(null, { status: 404 });
  };
  assert.equal(await httpCatalogRepository.find('a/b'), undefined);
  global.fetch = async () => new Response('private server message', { status: 503 });
  await assert.rejects(httpCatalogRepository.find('id'), error => error.status === 503 && !error.message.includes('private'));
  await assert.rejects(httpCatalogRepository.list({ pickupPointId: 'bad' }), error => error.status === 503);
  global.fetch = async () => new Response(null, { status: 404 });
  await assert.rejects(httpCatalogRepository.list({ pickupPointId: 'missing' }), error => error.status === 404);
  global.fetch = async () => { throw new Error('Offline'); };
  await assert.rejects(httpCatalogRepository.list({}), error => error.category === 'network');
  const controller = new AbortController(); controller.abort();
  global.fetch = async (_, options) => { assert.equal(options.signal, controller.signal); throw controller.signal.reason; };
  await assert.rejects(httpCatalogRepository.find('id', controller.signal), error => error === controller.signal.reason);
}));

test('invalid catalog DTOs fail safely rather than inventing data', () => transport(async () => {
  const brokenDetails = [
    { ...detail(), photoUrls: ['https://example.com/a.jpg'] },
    { ...detail(), kit: [{ id: 'kit-1', name: 'Камера', quantity: 0 }] },
    { ...detail(), tariffs: [detail().tariffs[1], hour] },
    { ...detail(), startingPrice: null },
  ];
  const brokenItems = [null, {}, { ...summary, startingPrice: { ...hour, amountMinor: -1 } },
    { ...summary, startingPrice: { ...hour, amountMinor: '15000' } },
    { ...summary, startingPrice: { ...hour, currency: 'USD' } },
    { ...summary, photoUrl: 'javascript:alert(1)' }, { ...summary, availability: { status: 'available', reason: 'MAINTENANCE' } }];
  for (const item of brokenItems) {
    global.fetch = async () => Response.json({ items: [item] });
    await assert.rejects(httpCatalogRepository.list({}), error => error.category === 'http');
  }
  for (const item of brokenDetails) {
    global.fetch = async () => Response.json(item);
    await assert.rejects(httpCatalogRepository.find('id'), error => error.category === 'http');
  }
}));

test('no-tariff and unknown unavailable reasons remain readable', () => transport(async () => {
  const item = { ...detail(), availability: { status: 'unavailable', reason: 'FUTURE_REASON' }, startingPrice: null, tariffs: [] };
  global.fetch = async () => Response.json(item);
  const result = await httpCatalogRepository.find('id');
  assert.equal(result.startingPrice, null);
  assert.deepEqual(result.tariffs, []);
  assert.equal(availabilityMessage(result), 'Недоступно');
}));
