const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHttpProfileRepository } = require('./http-profile-repository.ts');
test('profile HTTP maps A07 DTO and sends only allowed PATCH fields; no theme/userId', async () => {
  const previous = global.fetch; const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://example.invalid';
  const calls = [];
  const repo = createHttpProfileRepository(work => work('secret-access'));
  try {
    global.fetch = async (url, options) => {
      calls.push({ url, options });
      assert.equal(options.headers.get('Authorization'), 'Bearer secret-access');
      assert.equal(url.includes('secret-access'), false);
      return Response.json({ id: 'a', displayName: 'Alice', email: null, preferences: { rentalReminders: false } });
    };
    assert.deepEqual(await repo.load(), { id: 'a', name: 'Alice', email: '', reminders: false });
    await repo.save({ name: ' Alice ', email: ' ' });
    assert.equal(calls[1].url, 'https://example.invalid/api/v1/me');
    assert.equal(calls[1].options.method, 'PATCH');
    assert.deepEqual(JSON.parse(calls[1].options.body), { displayName: 'Alice', email: null });
    await repo.saveReminders(false);
    assert.equal(calls[2].url, 'https://example.invalid/api/v1/me/preferences');
    assert.deepEqual(JSON.parse(calls[2].options.body), { rentalReminders: false });
    global.fetch = async () => Response.json({ id: 'a', displayName: 'Alice', email: null, preferences: { rentalReminders: 'false' } });
    await assert.rejects(repo.load());
    global.fetch = async () => Response.json({ code: 'AUTH_REQUIRED' }, { status: 401 });
    await assert.rejects(repo.load(), error => error.status === 401);
  } finally {
    global.fetch = previous;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});
