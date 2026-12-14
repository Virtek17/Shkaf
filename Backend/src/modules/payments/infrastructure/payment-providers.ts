import { DatabaseService } from '../../../database/database.service.js';
import { AuthService } from '../../identity/index.js';
import { PaymentService } from '../application/payment-service.js';
import { PrismaTestPayments } from './prisma-test-payments.js';
import { readTestPaymentConfig } from './test-payment-config.js';
import { SimulatedPaymentAdapter } from './test-adapter.js';
import { PaymentWorker } from './payment-worker.js';
export const paymentProviders=[
 {provide:PrismaTestPayments,inject:[DatabaseService,AuthService],useFactory:(db:DatabaseService,auth:AuthService)=>new PrismaTestPayments(db,auth,readTestPaymentConfig(process.env),new SimulatedPaymentAdapter())},
 {provide:PaymentService,inject:[PrismaTestPayments],useFactory:(store:PrismaTestPayments)=>new PaymentService(store)},
 {provide:PaymentWorker,inject:[PrismaTestPayments],useFactory:(store:PrismaTestPayments)=>new PaymentWorker(store,readTestPaymentConfig(process.env).enabled)},
];
