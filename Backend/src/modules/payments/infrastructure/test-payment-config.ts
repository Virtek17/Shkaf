import type { TestPaymentConfig, TestOutcome } from '../domain/test-payment.js';
export function readTestPaymentConfig(env: NodeJS.ProcessEnv): TestPaymentConfig {
  if (env.TEST_PAYMENTS_ENABLED !== undefined && !['true','false'].includes(env.TEST_PAYMENTS_ENABLED)) throw new Error('TEST_PAYMENTS_ENABLED must be boolean');
  const enabled = env.TEST_PAYMENTS_ENABLED === 'true';
  if (enabled && !['development','test'].includes(env.NODE_ENV ?? 'development')) throw new Error('Test payments are forbidden in production');
  const scenario = env.TEST_PAYMENT_SCENARIO ?? 'unknown';
  if (!['success','rejected','unknown'].includes(scenario)) throw new Error('Invalid test payment scenario');
  return { enabled, scenario: scenario as TestOutcome };
}
