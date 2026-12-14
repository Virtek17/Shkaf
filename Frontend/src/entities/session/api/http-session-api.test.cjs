const { test } = require('node:test');
const assert = require('node:assert/strict');
const { httpSessionApi } = require('./http-session-api.ts');
test('auth HTTP adapter validates DTO, sends Bearer only in headers and handles safe error codes', async () => {
  const oldFetch = global.fetch; const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = 'https://example.invalid';
  try {
    global.fetch = async (url, options) => {
      assert.equal(url, 'https://example.invalid/api/v1/auth/dev/register');
      assert.deepEqual(JSON.parse(options.body), { login: 'tester', password: 'long password' });
      assert.equal(options.headers.get('Content-Type'), 'application/json');
      assert.ok(options.signal);
      return Response.json({ accessToken: 'bad' });
    };
    await assert.rejects(httpSessionApi.signIn('tester', 'long password', true));
    global.fetch = async (url, options) => {
      assert.equal(url.includes('secret'), false);
      assert.equal(options.headers.get('Authorization'), 'Bearer secret');
      return Response.json({ userId: 'user', sessionId: 'session', roles: ['renter'] });
    };
    assert.equal((await httpSessionApi.current('secret')).userId, 'user');
    global.fetch = async () => Response.json({ code: 'RATE_LIMITED', message: 'untrusted', retryAfterSeconds: 60 }, { status: 429 });
    await assert.rejects(httpSessionApi.refresh('secret'), error => error.code === 'RATE_LIMITED' && error.retryAfterSeconds === 60 && !error.message.includes('untrusted'));
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});
