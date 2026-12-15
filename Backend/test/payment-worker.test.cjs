const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { exercisePaymentQueue } = require('./support/payment-queue-contract.cjs');

const payment = () => ({ attemptId: randomUUID(), scenario: 'unknown', amountMinor: 12345, currency: 'RUB' });

class MemoryPaymentQueue {
  id = randomUUID();
  delivery = payment();
  token = 0;
  owner = null;
  status = 'pending';

  async claim(owner) {
    if (this.status !== 'pending') return null;
    this.status = 'running';
    this.owner = owner;
    return { id: this.id, owner, token: ++this.token };
  }

  async load(lease) {
    return this.status === 'running' && lease.id === this.id &&
      lease.owner === this.owner && lease.token === this.token ? this.delivery : null;
  }

  async complete(lease, result) {
    if (await this.load(lease)) this.status = result === 'delivered' ? 'succeeded' : 'failed';
  }

  expire() { this.status = 'pending'; }
}

test('FIX-05 memory queue reclaims the same delivery and drains it on stop', async () => {
  const queue = new MemoryPaymentQueue();
  const accepted = [];
  await exercisePaymentQueue({
    queue,
    expected: queue.delivery,
    expire: () => queue.expire(),
    snapshot: () => ({ status: queue.status, owner: queue.owner, token: queue.token }),
    accept: async message => { accepted.push(message); },
  });
  assert.equal(queue.status, 'succeeded');
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].attemptId, queue.delivery.attemptId);
  assert.equal(accepted[0].outcome, 'unknown');
});

test('FIX-05 disabled or immediately stopped worker never polls', async () => {
  const { PaymentWorker } = await import('../dist/modules/payments/infrastructure/payment-worker.js');
  let calls = 0;
  const runner = { async tick() { calls++; } };
  const disabled = new PaymentWorker(runner, false);
  const stopped = new PaymentWorker(runner, true);
  disabled.start();
  stopped.start();
  await stopped.stop();
  await new Promise(resolve => setTimeout(resolve, 10));
  await disabled.stop();
  assert.equal(calls, 0);
});

test('FIX-05 loss of ownership before loading skips dispatch and completion', async () => {
  const { PaymentRunner } = await import('../dist/modules/payments/application/payment-runner.js');
  const queue = new MemoryPaymentQueue();
  queue.load = async () => null;
  const runner = new PaymentRunner(
    { claim: owner => queue.claim(owner), load: queue.load, complete: assert.fail },
    { execute: assert.fail }, assert.fail, assert.fail,
  );
  await runner.tick(randomUUID());
  assert.equal(queue.token, 1);
});

test('FIX-05 a failed result write is retryable, a failed acknowledgement is never sent twice', async () => {
  const { PaymentRunner } = await import('../dist/modules/payments/application/payment-runner.js');
  const { SimulatedPaymentAdapter } = await import('../dist/modules/payments/infrastructure/test-adapter.js');
  const queue = new MemoryPaymentQueue();
  const calls = [];
  queue.complete = async (_lease, status) => {
    calls.push(status);
    if (status === 'delivered') throw new Error('ack unavailable');
  };
  const runner = new PaymentRunner(queue, new SimulatedPaymentAdapter(), async () => {
    calls.push('accept');
    if (queue.token === 1) throw new Error('receipt unavailable');
  }, code => calls.push(code));
  await runner.tick(randomUUID());
  assert.deepEqual(calls, ['accept', 'PAYMENT_DISPATCH_FAILED', 'failed']);
  queue.expire();
  calls.length = 0;
  await assert.rejects(runner.tick(randomUUID()), /ack unavailable/);
  assert.deepEqual(calls, ['accept', 'delivered']);
});

test('FIX-05 one tick processes at most ten deliveries even with a full queue', async () => {
  const { PaymentRunner } = await import('../dist/modules/payments/application/payment-runner.js');
  const { SimulatedPaymentAdapter } = await import('../dist/modules/payments/infrastructure/test-adapter.js');
  const pending = Array.from({ length: 11 }, payment);
  const completed = [];
  const queue = {
    async claim(owner) {
      const next = pending.shift();
      return next && { id: next.attemptId, owner, token: 1 };
    },
    async load(lease) { return { ...payment(), attemptId: lease.id }; },
    async complete(lease, status) { completed.push([lease.id, status]); },
  };
  const runner = new PaymentRunner(queue, new SimulatedPaymentAdapter(), async () => {}, assert.fail);
  const expected = pending.slice(0, 10).map(p => [p.attemptId, 'delivered']);
  await runner.tick(randomUUID());
  assert.deepEqual(completed, expected);
  assert.equal(pending.length, 1);
});
