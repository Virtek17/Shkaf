const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

// The harness controls time and observes calls. Lease validation and completion
// always run against the actual queue implementation under test.
async function exercisePaymentQueue({ queue, expire, snapshot, expected, accept }) {
  const { PaymentRunner } = await import('../../dist/modules/payments/application/payment-runner.js');
  const { PaymentWorker } = await import('../../dist/modules/payments/infrastructure/payment-worker.js');
  const { SimulatedPaymentAdapter } = await import('../../dist/modules/payments/infrastructure/test-adapter.js');
  const first = await queue.claim(randomUUID());
  assert.deepEqual(await queue.load(first), expected);
  assert.equal(await queue.claim(randomUUID()), null);
  await expire(first);
  assert.equal(await queue.load(first), null);
  const expired = await snapshot();
  await queue.complete(first, 'failed');
  assert.deepEqual(await snapshot(), expired, 'an expired lease cannot schedule a retry');

  const claims = [];
  const failures = [];
  const observed = {
    async claim(owner) {
      const lease = await queue.claim(owner);
      claims.push(lease);
      return lease;
    },
    load: lease => queue.load(lease),
    complete: (lease, status) => queue.complete(lease, status),
  };
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const adapter = {
    async execute(input) {
      started.resolve(input);
      await release.promise;
      return new SimulatedPaymentAdapter().execute(input);
    },
  };
  const runner = new PaymentRunner(observed, adapter, accept, code => failures.push(code));
  const worker = new PaymentWorker(runner, true);
  const timeout = setTimeout(() => started.reject(new Error('Delivery was not reclaimed')), 5000);
  try {
    worker.start();
    worker.start();
    assert.deepEqual(await started.promise, expected);
    const [second] = claims;
    assert.equal(second.id, first.id);
    assert.notEqual(second.owner, first.owner);
    assert.equal(second.token, first.token + 1);

    let stopped = false;
    const stopping = worker.stop().then(() => { stopped = true; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stopped, false, 'stop must wait for the in-flight delivery');
    for (const stale of [first, { ...second, token: first.token }, { ...second, owner: first.owner }]) {
      assert.equal(await queue.load(stale), null);
      await queue.complete(stale, 'failed');
      assert.deepEqual(await queue.load(second), expected);
    }
    release.resolve();
    await stopping;
    assert.equal(claims.length, 1, 'no more polling after stop');
    assert.deepEqual(failures, []);
    assert.equal(await queue.load(second), null);
    assert.equal(await queue.claim(randomUUID()), null);
  } finally {
    clearTimeout(timeout);
    release.resolve();
    await worker.stop();
  }
}

module.exports = { exercisePaymentQueue };
