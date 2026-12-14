const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ProfileController } = require('./profile-controller.ts');
const { ApiError } = require('../../../shared/api/client.ts');
const profile = (id = 'a') => ({ id, name: 'Name ' + id, email: '', reminders: true });
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const repo = { async load() { return profile(); }, async save(value) { return { ...profile(), ...value }; }, async saveReminders(enabled) { return { ...profile(), reminders: enabled }; } };
  return { repo, controller: new ProfileController(repo) };
}
test('profile loads only for an authenticated owner; guest has no demo data', async () => {
  const f = fixture(); assert.equal(f.controller.getSnapshot().profile, null);
  f.controller.bind('a:s1'); await tick();
  assert.deepEqual(f.controller.getSnapshot().profile, profile());
  f.controller.bind(null);
  assert.equal(f.controller.getSnapshot().status, 'guest'); assert.equal(f.controller.getSnapshot().profile, null);
});
test('failed save keeps confirmed profile/reminder value and allows retry', async () => {
  const f = fixture(); f.controller.bind('a:s1'); await tick();
  f.repo.saveReminders = async () => { throw new ApiError(503); };
  await assert.rejects(f.controller.saveReminders(false));
  assert.equal(f.controller.getSnapshot().profile.reminders, true);
  assert.equal(f.controller.getSnapshot().saving, false);
  assert.ok(f.controller.getSnapshot().error);
  f.repo.saveReminders = async () => ({ ...profile(), reminders: false });
  await f.controller.saveReminders(false);
  assert.equal(f.controller.getSnapshot().profile.reminders, false);
});
test('late load from previous account cannot replace the new account', async () => {
  const f = fixture(); const pending = Promise.withResolvers();
  f.repo.load = () => pending.promise;
  f.controller.bind('a:s1');
  f.repo.load = async () => profile('b'); f.controller.bind('b:s2'); await tick();
  pending.resolve(profile('a')); await tick();
  assert.equal(f.controller.getSnapshot().profile.id, 'b');
});
test('late save after logout or account switch cannot publish old personal data', async () => {
  const f = fixture(); f.controller.bind('a:s1'); await tick();
  const pending = Promise.withResolvers(); f.repo.save = () => pending.promise;
  const saving = f.controller.saveProfile({ name: 'Old private name', email: '' });
  assert.equal(f.controller.getSnapshot().saving, true);
  await assert.rejects(f.controller.saveReminders(false));
  f.repo.load = async () => profile('b'); f.controller.bind('b:s2'); await tick();
  pending.resolve({ ...profile('a'), name: 'Old private name' }); await assert.rejects(saving);
  assert.equal(f.controller.getSnapshot().profile.id, 'b');
  assert.equal(f.controller.getSnapshot().saving, false);
});
test('malformed/wrong-owner profile is rejected instead of becoming another user profile', async () => {
  const f = fixture(); f.repo.load = async () => profile('other');
  f.controller.bind('a:s1'); await tick();
  assert.equal(f.controller.getSnapshot().status, 'error'); assert.equal(f.controller.getSnapshot().profile, null);
});
