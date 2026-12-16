const { test } = require('node:test');
const assert = require('node:assert/strict');
const { productRows, filterCatalogItems, categoryFilters, catalogCategories } = require('./catalog-filter.ts');
const { catalogProductIds: products } = require('./catalog-product-ids.ts');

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
  assert.deepEqual(filterCatalogItems(items, 'all', true), [items[0], items[2]]);
  assert.equal(filterCatalogItems(items, 'all', false), items);
  assert.deepEqual(filterCatalogItems([items[1]], 'all', true), []);
  assert.equal(items.length, 3);
});

test('only API categories go into the server request; collections use the full search result', () => {
  const serverFilters = catalogCategories.map(({ value }) => categoryFilters[value].serverCategory).filter(Boolean);
  assert.deepEqual(serverFilters.sort(), ['leisure', 'technology']);
  const items = [{ productId: 'new-product', availability: { status: 'available' } }];
  for (const category of ['all', 'technology', 'leisure']) {
    assert.equal(filterCatalogItems(items, category, false), items);
  }
});

test('collections use product identity across points and keep only matching available copies', () => {
  const items = [
    { id: 'a', productId: products.bikeRepair, name: 'Комплект', availability: { status: 'unavailable' } },
    { id: 'b', productId: products.badminton, name: 'Комплект', availability: { status: 'available' } },
    { id: 'c', productId: products.bikeRepair, name: 'Комплект', availability: { status: 'available' } },
    { id: 'd', productId: products.clamp, availability: { status: 'available' } },
    { id: 'e', productId: products.sewingMachine, availability: { status: 'available' } },
    { id: 'f', productId: products.actionCamera, availability: { status: 'unavailable' } },
  ];
  const ids = (category, available = false) => filterCatalogItems(items, category, available).map(item => item.id);
  assert.deepEqual(ids('repair'), ['a', 'c', 'd']);
  assert.deepEqual(ids('sport'), ['a', 'b', 'c']);
  assert.deepEqual(ids('sport', true), ['b', 'c']);
  assert.deepEqual(ids('hobby'), ['e', 'f']);
  assert.deepEqual(ids('hobby', true), ['e']);
  assert.deepEqual(filterCatalogItems(items.slice(0, 3), 'hobby', false), []);
});
