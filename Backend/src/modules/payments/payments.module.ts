import { paymentProviders } from './infrastructure/payment-providers.js';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { IdentityModule } from '../identity/index.js';
import { PaymentController } from './controllers/payment.controller.js';
import { PaymentWorker } from './infrastructure/payment-worker.js';

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [PaymentController],
  providers: paymentProviders,
  exports: [PaymentWorker],
})
export class PaymentsModule {}
