const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ts = require('typescript');

test('FIX-06 all payment entry points expose the exact typed result', () => {
  const root = path.resolve(__dirname, '..');
  const configPath = path.join(root, 'tsconfig.json');
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  assert.equal(config.error, undefined);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  assert.deepEqual(parsed.errors, []);
  const program = ts.createProgram([path.join(__dirname, 'payment-attempt-types.ts')], {
    ...parsed.options, rootDir: root, noEmit: true,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(diagnostics.length, 0, ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: filename => filename,
    getCurrentDirectory: () => root,
    getNewLine: () => '\n',
  }));
});

test('FIX-06 projects only public fields and preserves dates for all supported attempt states', async () => {
  const { paymentAttemptDto } = await import('../dist/modules/payments/infrastructure/payment-attempt-dto.js');
  const createdAt = new Date('2026-12-17T10:00:00.123Z');
  const acceptedAt = new Date('2026-12-17T10:00:01.456Z');
  const row = {
    id: 'attempt-id', rentalId: 'rental-id', userId: 'owner-id', requestHash: 'internal-hash',
    idempotencyKey: 'internal-key', adapter: 'test', version: 3, amountMinor: 12345,
    currency: 'RUB', createdAt, updatedAt: acceptedAt,
  };
  const states = [
    { status: 'pending', applicationState: 'none', needsReview: false, acceptedAt: null },
    { status: 'unresolved', applicationState: 'none', needsReview: true, acceptedAt: null },
    { status: 'succeeded', applicationState: 'applied', needsReview: false, acceptedAt },
    { status: 'rejected', applicationState: 'applied', needsReview: true, acceptedAt },
    { status: 'succeeded', applicationState: 'late', needsReview: true, acceptedAt },
    { status: 'rejected', applicationState: 'conflict', needsReview: true, acceptedAt },
  ];
  for (const state of states) {
    const result = paymentAttemptDto({ ...row, ...state });
    const expected = {
      attemptId: row.id, rentalId: row.rentalId, amountMinor: 12345, currency: 'RUB',
      createdAt, testMode: true, ...state,
    };
    assert.deepEqual(result, expected);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), {
      ...expected, createdAt: createdAt.toISOString(), acceptedAt: state.acceptedAt?.toISOString() ?? null,
    });
  }
});

test('FIX-06 mapper rejects inconsistent stored attempt states and unsupported currency', async () => {
  const { paymentAttemptDto } = await import('../dist/modules/payments/infrastructure/payment-attempt-dto.js');
  const pending = {
    id: 'attempt-id', rentalId: 'rental-id', amountMinor: 500, currency: 'RUB',
    createdAt: new Date('2026-12-17T10:00:00.000Z'),
    status: 'pending', applicationState: 'none', needsReview: false, acceptedAt: null,
  };
  const date = new Date('2026-12-17T10:01:00.000Z');
  for (const inconsistent of [
    { ...pending, acceptedAt: date },
    { ...pending, applicationState: 'applied' },
    { ...pending, status: 'succeeded' },
    { ...pending, status: 'rejected', applicationState: 'none', acceptedAt: date },
    { ...pending, status: 'succeeded', applicationState: 'late', acceptedAt: date },
    { ...pending, status: 'rejected', applicationState: 'conflict', acceptedAt: date },
  ]) {
    assert.throws(() => paymentAttemptDto(inconsistent), { message: 'PAYMENT_ATTEMPT_STATE_MISMATCH' });
  }
  assert.throws(() => paymentAttemptDto({ ...pending, currency: 'USD' }), {
    message: 'PAYMENT_ATTEMPT_CURRENCY_MISMATCH',
  });
});
