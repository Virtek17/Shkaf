const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { readRentalSnapshot } = require('../dist/modules/rentals/infrastructure/rental-snapshot.js');

function rental() {
  const termsText = 'Условия аренды\nВерсия на дату бронирования.';
  const row = {
    snapshotVersion: 1, inventoryItemId: randomUUID(), productId: randomUUID(),
    pickupPointId: randomUUID(), cellId: randomUUID(), periodCode: 'three_hours',
    durationMinutes: 180, amountMinor: 12500, currency: 'RUB',
    termsVersion: 'archived-v1', termsHash: createHash('sha256').update(termsText).digest('hex'),
  };
  row.snapshot = {
    version: 1,
    inventoryItem: {
      id: row.inventoryItemId, productId: row.productId, displayCode: 'A-1', name: 'Дрель',
      description: '', conditionLabel: 'Исправна', conditionDetails: null,
    },
    kit: [{ name: 'Кейс', position: 0, quantity: 1 }, { name: 'Сверло', position: 3, quantity: 2 }],
    pickupPoint: { id: row.pickupPointId, name: 'Холл', address: 'Дом 1' },
    cell: { id: row.cellId, number: '03' },
    tariff: { id: randomUUID(), revision: 3, periodCode: 'three-hours', durationMinutes: 180, amountMinor: 12500, currency: 'RUB' },
    terms: { version: row.termsVersion, hash: row.termsHash, text: termsText },
  };
  return row;
}

function rejects(cases) {
  for (const [label, change] of Object.entries(cases)) {
    const row = rental();
    change(row.snapshot, row);
    assert.throws(() => readRentalSnapshot(row), { message: 'RENTAL_SNAPSHOT_INTEGRITY' }, label);
  }
}

test('FIX-07 preserves historical data, valid periods, nullable fields and zero prices', () => {
  for (const [period, minutes] of [['hour', 60], ['three-hours', 180], ['day', 1440]]) {
    const row = rental();
    row.periodCode = period === 'three-hours' ? 'three_hours' : period;
    row.durationMinutes = minutes;
    Object.assign(row.snapshot.tariff, { periodCode: period, durationMinutes: minutes });
    if (period === 'day') {
      row.snapshot.inventoryItem.name = '🚲'.repeat(500);
      row.snapshot.inventoryItem.conditionDetails = 'Небольшая царапина';
      row.snapshot.kit = [];
      row.amountMinor = row.snapshot.tariff.amountMinor = 0;
    }
    const expected = structuredClone(row.snapshot);
    assert.deepEqual(readRentalSnapshot(row), expected);
    assert.deepEqual(row.snapshot, expected);
  }
});

test('FIX-07 rejects unsupported versions, missing, unexpected and mistyped fields', () => {
  rejects({
    null: (_, r) => { r.snapshot = null; },
    array: (_, r) => { r.snapshot = []; },
    version: (s, r) => { s.version = r.snapshotVersion = 2; },
    snapshotVersion: s => { s.version = '1'; },
    rowVersion: (_, r) => { r.snapshotVersion = 2; },
    extra: s => { s.userId = randomUUID(); },
    extraNested: s => { s.cell.internal = true; },
    missing: s => { delete s.inventoryItem.conditionDetails; },
    point: s => { s.pickupPoint = null; },
    address: s => { s.pickupPoint.address = {}; },
    cell: s => { s.cell.number = 3; },
    name: s => { s.inventoryItem.name = ''; },
    longName: s => { s.inventoryItem.name = '🚲'.repeat(501); },
    condition: s => { s.inventoryItem.conditionDetails = false; },
    description: s => { s.inventoryItem.description = []; },
  });
});

test('FIX-07 validates the complete kit and its unique nonnegative positions', () => {
  rejects({
    object: s => { s.kit = {}; },
    tooMany: s => { s.kit = Array.from({ length: 1001 }, (_, position) => ({ name: 'А', quantity: 1, position })); },
    element: s => { s.kit[1] = null; },
    extra: s => { s.kit[0].id = randomUUID(); },
    name: s => { s.kit[1].name = ''; },
    duplicate: s => { s.kit[1].position = 0; },
    negative: s => { s.kit[0].position = -1; },
    fractional: s => { s.kit[1].quantity = 1.5; },
    zero: s => { s.kit[0].quantity = 0; },
    overflow: s => { s.kit[0].quantity = 2147483648; },
    string: s => { s.kit[0].position = '0'; },
  });
});

test('FIX-07 checks identity, tariff and amount against the rental row', () => {
  rejects({
    item: s => { s.inventoryItem.id = randomUUID(); },
    product: s => { s.inventoryItem.productId = randomUUID(); },
    point: s => { s.pickupPoint.id = randomUUID(); },
    cell: s => { s.cell.id = randomUUID(); },
    tariff: s => { s.tariff.id = 'invalid'; },
    revision: s => { s.tariff.revision = 0; },
    amount: s => { s.tariff.amountMinor += 1; },
    negative: (s, r) => { s.tariff.amountMinor = r.amountMinor = -1; },
    currency: (s, r) => { s.tariff.currency = r.currency = 'USD'; },
    duration: (s, r) => { s.tariff.durationMinutes = r.durationMinutes = 60; },
    period: s => { s.tariff.periodCode = 'three_hours'; },
    unknown: (s, r) => { s.tariff.periodCode = r.periodCode = 'week'; },
  });
});

test('FIX-07 verifies the accepted terms version and SHA-256 of the exact archived text', () => {
  rejects({
    version: s => { s.terms.version = 'another-version'; },
    hash: s => { s.terms.hash = 'f'.repeat(64); },
    mismatchedText: s => { s.terms.text += ' '; },
    incorrectHashes: (s, r) => { s.terms.hash = r.termsHash = '0'.repeat(64); },
    oversized: (s, r) => {
      s.terms.text = 'а'.repeat(100001);
      s.terms.hash = r.termsHash = createHash('sha256').update(s.terms.text).digest('hex');
    },
  });
});
