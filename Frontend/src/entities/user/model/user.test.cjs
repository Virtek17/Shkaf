const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateProfile } = require('./user.ts');
test('profile requires a bounded name and allows an empty optional email', () => {
 assert.equal(validateProfile({name:' Александр ',email:''}), null);
 assert.ok(validateProfile({name:'   ',email:''}));
 assert.ok(validateProfile({name:'а'.repeat(51),email:''}));
 assert.equal(validateProfile({name:'Анна',email:' anna@example.com '}), null);
 for (const email of ['invalid', 'a@', 'a b@example.com']) assert.ok(validateProfile({name:'Анна',email}));
});
