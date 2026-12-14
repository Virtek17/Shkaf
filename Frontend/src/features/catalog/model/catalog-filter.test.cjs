const { test } = require('node:test');
const assert = require('node:assert/strict');
const { productRows } = require('./catalog-filter.ts');

test('two-column rows preserve server order, including an odd final item and an empty result', () => {
  const products = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(productRows(products), [[products[0], products[1]], [products[2]]]);
  assert.deepEqual(productRows([]), []);
  assert.equal(products.length, 3);
});
