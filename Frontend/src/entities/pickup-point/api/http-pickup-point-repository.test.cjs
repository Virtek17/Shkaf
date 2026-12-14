const { test } = require('node:test');
const assert = require('node:assert/strict');
const { httpPickupPointRepository } = require('./http-pickup-point-repository.ts');
const { filterPickupPoints } = require('../model/pickup-point.ts');

const point = {
  id: 'b9501171-9345-4e22-8aba-3a076b8de3bc', name: 'Холл дома № 12',
  address: 'Зелёная улица', hoursText: 'Круглосуточно', status: 'available', unavailableReason: null,
  inventory: { availableCount: 3, totalCount: 8, categories: ['technology', 'leisure'] },
};
async function withTransport(run) {
  const fetchBefore = global.fetch;
  const urlBefore = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'http://example.invalid:3000';
  try { await run(); }
  finally {
    global.fetch = fetchBefore;
    if (urlBefore === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = urlBefore;
  }
}

test('HTTP points map S03 fields and use server inventory; refresh reads new data', () => withTransport(async () => {
  let response = { items: [structuredClone(point)] };
  const signal = new AbortController().signal;
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://example.invalid:3000/api/v1/pickup-points');
    assert.equal(options.signal, signal);
    return Response.json(response);
  };
  const [mapped] = await httpPickupPointRepository.list(signal);
  assert.equal(mapped.hours, point.hoursText);
  assert.deepEqual(mapped.inventory, point.inventory);
  assert.deepEqual(filterPickupPoints([mapped], ' ЗЕЛЕНАЯ '), [mapped]);
  response.items[0].name = 'Новое название';
  response.items[0].inventory.availableCount = 1;
  response.items[0].status = 'unavailable';
  response.items[0].unavailableReason = 'Обслуживание';
  const [updated] = await httpPickupPointRepository.list(signal);
  assert.equal(updated.name, 'Новое название');
  assert.equal(updated.inventory.availableCount, 1);
  assert.equal(updated.unavailableReason, 'Обслуживание');
  assert.equal(updated.status, 'unavailable');
  response = { items: [] };
  assert.deepEqual(await httpPickupPointRepository.list(signal), []);
}));

test('invalid S03 responses fail instead of showing a misleading empty or demo list', () => withTransport(async () => {
  const invalid = [null, [], {}, { items: null }, { items: [null] },
    { items: [point, point] },
    { items: [{ ...point, inventory: { ...point.inventory, availableCount: 9 } }] },
    { items: [{ ...point, inventory: { ...point.inventory, categories: ['unknown'] } }] },
    { items: [{ ...point, inventory: { ...point.inventory, totalCount: '8' } }] },
    { items: [{ ...point, status: 'unknown' }] },
    { items: [{ ...point, hoursText: null }] }];
  for (const body of invalid) {
    global.fetch = async () => Response.json(body);
    await assert.rejects(httpPickupPointRepository.list(), error => error.category === 'http');
  }
}));

test('HTTP points preserve configuration, HTTP, network and cancellation failures without fallback', () => withTransport(async () => {
  delete process.env.EXPO_PUBLIC_API_URL;
  global.fetch = async () => { throw new Error('Must not run'); };
  await assert.rejects(httpPickupPointRepository.list(), error => error.category === 'configuration');
  process.env.EXPO_PUBLIC_API_URL = 'http://example.invalid:3000';
  global.fetch = async () => new Response('private database details', { status: 503 });
  await assert.rejects(httpPickupPointRepository.list(), error => error.status === 503 && !error.message.includes('private'));
  global.fetch = async () => { throw new Error('Offline'); };
  await assert.rejects(httpPickupPointRepository.list(), error => error.category === 'network');
  const controller = new AbortController(); controller.abort();
  global.fetch = async () => { throw controller.signal.reason; };
  await assert.rejects(httpPickupPointRepository.list(controller.signal), error => error === controller.signal.reason);
}));

test('selected point loads independently by ID and distinguishes 404 from service failure', () => withTransport(async () => {
  global.fetch = async url => {
    assert.equal(url, 'http://example.invalid:3000/api/v1/pickup-points/' + point.id);
    return Response.json(point);
  };
  assert.equal((await httpPickupPointRepository.find(point.id)).id, point.id);
  global.fetch = async () => new Response(null, { status: 404 });
  assert.equal(await httpPickupPointRepository.find('missing'), undefined);
  global.fetch = async () => new Response(null, { status: 503 });
  await assert.rejects(httpPickupPointRepository.find(point.id), error => error.status === 503);
}));
