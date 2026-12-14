const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateTestDatabase } = require('../scripts/check-test-database.cjs');

test('CI fails rather than silently skipping PostgreSQL contract tests', () => {
  if (process.env.CI === 'true') validateTestDatabase(process.env);
});
test('test database guard rejects missing, mismatched and non-test databases', () => {
  const valid = 'postgresql://test:test@localhost:5432/beri_c06_test_ci';
  assert.doesNotThrow(() => validateTestDatabase({ DATABASE_URL: valid, TEST_DATABASE_URL: valid }));
  for (const env of [{}, { DATABASE_URL: valid }, { DATABASE_URL: valid, TEST_DATABASE_URL: valid + 'x' },
    { DATABASE_URL: 'postgresql://localhost/beri', TEST_DATABASE_URL: 'postgresql://localhost/beri' }]) {
    assert.throws(() => validateTestDatabase(env));
  }
});
