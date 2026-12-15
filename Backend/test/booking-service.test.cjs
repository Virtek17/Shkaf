const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

const key = randomUUID();
const input = {
  quoteId: '10000000-1111-4111-8111-abcdef123456', acceptedTerms: true, acceptedTermsVersion: 'pilot-test-v1',
};
const quote = {
  expiresAt: new Date('2026-12-15T10:02:00.000Z'), termsVersion: input.acceptedTermsVersion, termsHash: 'terms',
  tariffId: 'hour', tariffRevision: 7, catalogFingerprint: 'catalog',
};
const current = {
  tariff: { id: 'hour', revision: 7 }, terms: { version: input.acceptedTermsVersion, hash: 'terms' }, hash: 'catalog',
};

test('booking policy preserves refusal precedence, deadline equality and the five-minute reservation', async () => {
  const { checkBookingConsent, reservationWindow } = await import('../dist/modules/rentals/domain/booking.js');
  const last = new Date(+quote.expiresAt - 1);
  assert.throws(() => checkBookingConsent(quote, true, 'old', quote.expiresAt), { code: 'QUOTE_CONSUMED' });
  assert.throws(() => checkBookingConsent(quote, false, 'old', quote.expiresAt), { code: 'QUOTE_EXPIRED' });
  assert.throws(() => checkBookingConsent(quote, false, 'old', last), { code: 'TERMS_MISMATCH' });
  assert.throws(() => reservationWindow(quote, quote.expiresAt), { code: 'QUOTE_EXPIRED' });
  assert.deepEqual(reservationWindow(quote, last), {
    reservedAt: last, reservationExpiresAt: new Date('2026-12-15T10:06:59.999Z'),
  });
});

test('a change to any part of the quoted tariff, catalog or terms invalidates consent', async () => {
  const { checkQuoteSource } = await import('../dist/modules/rentals/domain/quote.js');
  checkQuoteSource(quote, current);
  for (const change of [
    { tariff: { ...current.tariff, id: 'replacement' } },
    { tariff: { ...current.tariff, revision: 8 } },
    { hash: 'updated' },
    { terms: { ...current.terms, version: 'v2' } },
    { terms: { ...current.terms, hash: 'updated' } },
  ]) {
    assert.throws(() => checkQuoteSource(quote, { ...current, ...change }), { code: 'QUOTE_STALE' });
  }
});

test('an R05 key created before FIX-04 replays its original body without reformatting or checking the quote', async () => {
  const { BookingService } = await import('../dist/modules/rentals/application/booking-service.js');
  const reply = { httpStatus: 410, body: { code: 'QUOTE_EXPIRED', message: 'Original message', requestId: randomUUID() } };
  // Frozen hash produced by the pre-refactor canonical create_rental input.
  const hash = '632d177c6bac25ead17577ce22779abb15bb443dc1f4f6caa5af78bb5ccb739b';
  const store = {
    async reconcile() {},
    transaction: (_, work) => work({
      previous: async value => {
        assert.equal(value, key);
        return { hash, reply };
      },
    }),
  };
  const service = new BookingService(store, { created: assert.fail, rejected: assert.fail });
  const reordered = { acceptedTerms: true, acceptedTermsVersion: input.acceptedTermsVersion, quoteId: input.quoteId.toUpperCase() };
  assert.deepEqual(await service.create('caller', key.toUpperCase(), reordered), reply);
  await assert.rejects(service.create('caller', key, { ...input, acceptedTermsVersion: 'other' }), { code: 'IDEMPOTENCY_CONFLICT' });
});

test('only final business refusals complete the request, while transient and write failures propagate', async () => {
  const { BookingService } = await import('../dist/modules/rentals/application/booking-service.js');
  const { OperationError } = await import('../dist/common/errors/operation-error.js');
  const completed = [];
  const locked = { quote, consumed: false, currentSource: async () => current, reserve: assert.fail };
  const tx = {
    previous: async () => null, begin: async () => 'request', lockQuote: async () => locked,
    now: async () => new Date(+quote.expiresAt - 1000),
    complete: async (...args) => completed.push(args),
  };
  const service = new BookingService(
    { reconcile: async () => {}, transaction: (_, work) => work(tx) },
    { created: assert.fail, rejected: code => ({ httpStatus: 409, body: { code } }) },
  );
  const book = () => service.create('caller', key, input);
  locked.currentSource = async () => { throw new OperationError('SERVICE_UNAVAILABLE'); };
  await assert.rejects(book(), { code: 'SERVICE_UNAVAILABLE' });
  locked.currentSource = async () => current;
  locked.reserve = async () => { throw new OperationError('ITEM_UNAVAILABLE'); };
  await assert.rejects(book(), { code: 'ITEM_UNAVAILABLE' });
  assert.deepEqual(completed, []);
  locked.currentSource = async () => { throw new OperationError('TARIFF_UNAVAILABLE'); };
  const reply = await book();
  assert.equal(reply.body.code, 'QUOTE_STALE');
  assert.deepEqual(completed, [['request', reply, null]]);
});

test('transaction retries start from authorization and stop after three attempts', async () => {
  const { PrismaBookingStore } = await import('../dist/modules/rentals/infrastructure/prisma-booking-store.js');
  let authorizations = 0;
  const store = new PrismaBookingStore(
    { getClient: () => ({ $transaction: work => work({}) }) },
    { authorize: async () => { authorizations++; return { userId: 'user' }; } },
    null,
  );
  const transient = Object.assign(new Error('retry'), { code: 'P2034' });
  await assert.rejects(store.transaction('caller', async () => { throw transient; }), transient);
  assert.equal(authorizations, 3);
  await assert.rejects(store.transaction('caller', async () => { throw new Error('permanent'); }), /permanent/);
  assert.equal(authorizations, 4);
});
