import { Logger } from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service.js';
import { AuthService } from '../../identity/index.js';
import type { PaymentQueue } from '../application/payment-queue.js';
import { PaymentRunner } from '../application/payment-runner.js';
import { PaymentService, type PaymentStore } from '../application/payment-service.js';
import type { TestPaymentConfig } from '../domain/test-payment.js';
import { PaymentWorker } from './payment-worker.js';
import { PrismaPaymentQueue } from './prisma-payment-queue.js';
import { PrismaPaymentResults } from './prisma-payment-results.js';
import { PrismaTestPayments } from './prisma-test-payments.js';
import { SimulatedPaymentAdapter } from './test-adapter.js';
import { readTestPaymentConfig } from './test-payment-config.js';

const paymentConfig = Symbol('TestPaymentConfig');

export const paymentProviders = [
  { provide: paymentConfig, useFactory: () => readTestPaymentConfig(process.env) },
  {
    provide: PrismaTestPayments,
    inject: [DatabaseService, AuthService, paymentConfig],
    useFactory: (db: DatabaseService, auth: AuthService, config: TestPaymentConfig) =>
      new PrismaTestPayments(db, auth, config),
  },
  {
    provide: PaymentService,
    inject: [PrismaTestPayments],
    useFactory: (store: PaymentStore) => new PaymentService(store),
  },
  {
    provide: PrismaPaymentResults,
    inject: [DatabaseService, paymentConfig],
    useFactory: (db: DatabaseService, config: TestPaymentConfig) => new PrismaPaymentResults(db, config.enabled),
  },
  {
    provide: PrismaPaymentQueue,
    inject: [DatabaseService, paymentConfig],
    useFactory: (db: DatabaseService, config: TestPaymentConfig) => new PrismaPaymentQueue(db, config.enabled),
  },
  {
    provide: PaymentRunner,
    inject: [PrismaPaymentQueue, PrismaPaymentResults],
    useFactory: (queue: PaymentQueue, results: PrismaPaymentResults) => new PaymentRunner(
      queue,
      new SimulatedPaymentAdapter(),
      async message => { await results.accept(message); },
      code => Logger.error(code, PaymentWorker.name),
    ),
  },
  {
    provide: PaymentWorker,
    inject: [PaymentRunner, paymentConfig],
    useFactory: (runner: PaymentRunner, config: TestPaymentConfig) => new PaymentWorker(runner, config.enabled),
  },
];
