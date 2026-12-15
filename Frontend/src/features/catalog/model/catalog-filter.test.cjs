const { test } = require('node:test');
const assert = require('node:assert/strict');
const { productRows, filterAvailability } = require('./catalog-filter.ts');

test('two-column rows preserve server order, including an odd final item and an empty result', () => {
  const products = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(productRows(products), [[products[0], products[1]], [products[2]]]);
  assert.deepEqual(productRows([]), []);
  assert.equal(products.length, 3);
});

test('availability filter preserves server order and keeps individual copies distinct', () => {
  const items = ['available', 'unavailable', 'available'].map((status, id) => ({
    id, productId: 'same', availability: { status },
  }));
  assert.deepEqual(filterAvailability(items, true), [items[0], items[2]]);
  assert.equal(filterAvailability(items, false), items);
  assert.deepEqual(filterAvailability([items[1]], true), []);
  assert.equal(items.length, 3);
});
