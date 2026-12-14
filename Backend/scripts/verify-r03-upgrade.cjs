const assert = require('node:assert/strict');
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

(async () => {
  assert.ok(process.env.TEST_DATABASE_URL && process.env.DATABASE_URL === process.env.TEST_DATABASE_URL);
  assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/beri_c06_test_[a-f0-9]{12}$/);
  const mode = process.argv[2]; assert.ok(['before', 'after'].includes(mode));
  const snapshotPath = resolve(__dirname, '../.r03-upgrade-snapshot.json');
  await import('reflect-metadata');
  const { DatabaseService } = await import('../dist/database/database.service.js');
  const database = new DatabaseService(); const c = database.getClient();
  // Fixed identifiers only; snapshot excludes the newly added revision column.
  const tables = ['pickup_points', 'locker_devices', 'locker_cells', 'products', 'product_photos', 'kit_items', 'tariffs', 'inventory_items',
    'users', 'auth_identities', 'password_credentials', 'user_role_grants', 'auth_sessions', 'session_tokens', 'auth_attempts', 'external_auth_event_receipts', 'identity_audit_events', 'auth_rate_limit_buckets'];
  const snapshot = async () => {
    const result = {};
    for (const name of tables) {
      const expression = name === 'tariffs' ? "to_jsonb(t)-'revision'" : 'to_jsonb(t)';
      result[name] = (await c.$queryRawUnsafe(`SELECT ${expression} AS row FROM "${name}" t ORDER BY (${expression})::text`)).map(row => row.row);
    }
    return result;
  };
  try {
    if (mode === 'before') {
      const { NodeAuthCrypto } = await import('../dist/modules/identity/infrastructure/node-auth-crypto.js');
      const crypto = new NodeAuthCrypto('r03-upgrade-fixture'); const passwordHash = await crypto.hashPassword('R03 fixture password 123');
      await c.$transaction(async tx => {
        for (const status of ['active', 'blocked', 'archived']) {
          const now = new Date();
          const user = await tx.user.create({ data: { status, displayName: 'R03 upgrade ' + status, rentalReminders: false,
            blockedAt: status === 'blocked' ? now : null, archivedAt: status === 'archived' ? now : null } });
          const identity = await tx.authIdentity.create({ data: { userId: user.id, provider: 'dev_password', subject: 'r03_' + status, passwordCredential: { create: { passwordHash, hashVersion: 1 } } } });
          await tx.userRoleGrant.create({ data: { userId: user.id, role: 'renter', source: 'registration' } });
          const tokens = crypto.tokens(now, new Date(+now + 90 * 86400_000));
          const session = await tx.authSession.create({ data: { userId: user.id, identityId: identity.id, createdAt: now, lastRefreshedAt: now, absoluteExpiresAt: new Date(+now + 90 * 86400_000), idleExpiresAt: tokens.refreshExpiresAt } });
          await tx.sessionToken.createMany({ data: [
            { sessionId: session.id, kind: 'access', tokenHash: tokens.accessHash, issuedAt: now, expiresAt: tokens.accessExpiresAt },
            { sessionId: session.id, kind: 'refresh', tokenHash: tokens.refreshHash, issuedAt: now, expiresAt: tokens.refreshExpiresAt },
          ] });
          await tx.identityAuditEvent.create({ data: { action: 'r03_upgrade_fixture', outcome: 'success', actorKind: 'system', targetUserId: user.id } });
        }
      });
      writeFileSync(snapshotPath, JSON.stringify(await snapshot()));
      console.log('R03 pre-migration fixture created in dedicated database.');
    } else {
      assert.deepEqual(await snapshot(), JSON.parse(readFileSync(snapshotPath, 'utf8')));
      const revisions = await c.$queryRaw`SELECT revision FROM tariffs`;
      assert.ok(revisions.length && revisions.every(row => row.revision === 1));
      for (const model of ['rentalQuote', 'rental', 'inventoryClaim', 'rentalRequest', 'rentalJob', 'rentalEvent']) assert.equal(await c[model].count(), 0);
      console.log('R03 upgrade verified: all 18 old tables preserved; revisions=1; all six new tables empty.');
    }
  } finally { await database.onModuleDestroy(); }
})().catch(error => { console.error('R03 upgrade check failed:', error?.name ?? 'Error'); process.exitCode = 1; });
