const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rentalApi, pending, bookingKey, rental } = require('./rental-api.ts');
test('R08 lost booking response retries the exact accepted body/key and rejects malformed local attempts', async () => {
  const id = '12345678-1234-4234-8234-123456789abc';
  const p = { key: bookingKey(), quoteId: id, acceptedTermsVersion: 'pilot-test-v1', acceptedTerms: true };
  assert.deepEqual(pending(JSON.parse(JSON.stringify(p))), p);
  for (const value of [null, {}, { ...p, acceptedTerms: false }, { ...p, key: 'bad' }]) assert.throws(() => pending(value));
  const oldFetch = global.fetch; const oldUrl = process.env.EXPO_PUBLIC_API_URL; process.env.EXPO_PUBLIC_API_URL = 'https://example.invalid';
  const calls = []; const api = rentalApi({ authorized: work => work('access') });
  try {
    global.fetch = async (url, options) => { calls.push({ url, key: options.headers.get('Idempotency-Key'), body: JSON.parse(options.body) }); if (calls.length === 1) throw new Error('response lost'); return Response.json({ rentalId: id }); };
    await assert.rejects(api.book(p)); assert.equal(await api.book(p), id);
    assert.deepEqual(calls[0], calls[1]); assert.equal(calls[0].key, p.key); assert.deepEqual(calls[0].body, { quoteId: id, acceptedTermsVersion: p.acceptedTermsVersion, acceptedTerms: true });
    assert.equal('amountMinor' in calls[0].body, false);
    assert.throws(() => rental({ rentalId: id, amountMinor: -1 }));
  } finally { global.fetch = oldFetch; if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl; }
});
test('R08 exact server period price and original terms; mismatched version is rejected', async () => {
  const id = '12345678-1234-4234-8234-123456789abc'; const old = global.fetch; const oldUrl = process.env.EXPO_PUBLIC_API_URL; process.env.EXPO_PUBLIC_API_URL = 'https://example.invalid';
  let version = 'v1'; const api = rentalApi({ authorized: work => work('access') });
  try {
    global.fetch = async url => Response.json(url.endsWith('/terms') ? { version, text: 'Original test terms' } : { quoteId: id, inventoryItemId: id, amountMinor: 42123, currency: 'RUB', durationMinutes: 180, termsVersion: 'v1', expiresAt: new Date().toISOString(), serverTime: new Date().toISOString() });
    const q = await api.quote(id, 'three-hours'); assert.equal(q.amountMinor, 42123); assert.equal(q.terms, 'Original test terms');
    version = 'v2'; await assert.rejects(api.quote(id, 'three-hours'));
  } finally { global.fetch = old; if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl; }
});
