function validateTestDatabase(env) {
  if (!env.DATABASE_URL || !env.TEST_DATABASE_URL || env.DATABASE_URL !== env.TEST_DATABASE_URL) {
    throw new Error('DATABASE_URL and TEST_DATABASE_URL must identify the same dedicated test database');
  }
  const url = new URL(env.TEST_DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !/^\/beri_c0[56]_test_[a-z0-9_]+$/.test(url.pathname)) {
    throw new Error('Expected a dedicated beri_c05_test_* or beri_c06_test_* database');
  }
}
if (require.main === module) {
  try { validateTestDatabase(process.env); console.log('Dedicated test database configuration verified'); }
  catch { console.error('Invalid CI test database configuration; no database commands were started'); process.exitCode = 1; }
}
module.exports = { validateTestDatabase };
