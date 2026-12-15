const { test } = require('node:test');
const assert = require('node:assert/strict');
const { productImages } = require('./product-images.ts');

const samples = { demo: [1, 2] };
const product = { productId: 'demo', photoUrl: null };

test('catalog and detail share demo illustrations only for known products without photos', () => {
  assert.deepEqual(productImages(product, samples), [1, 2]);
  assert.deepEqual(productImages({ ...product, photoUrls: [] }, samples), [1, 2]);
  assert.deepEqual(productImages({ ...product, productId: 'other' }, samples), []);
});

test('server gallery and cover replace all demo illustrations', () => {
  const withCover = { ...product, photoUrl: 'cover' };
  assert.deepEqual(productImages(withCover, samples), ['cover']);
  assert.deepEqual(productImages({ ...withCover, photoUrls: ['front', 'back'] }, samples), ['front', 'back']);
});
