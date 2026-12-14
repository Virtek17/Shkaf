import 'reflect-metadata';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { readCorsOrigins } from './config/environment.js';
import { AppModule } from './app.module.js';
import { readAuthConfig } from './config/auth-environment.js';
import { AuthErrorFilter } from './modules/identity/index.js';
import { readRentalTerms } from './modules/policies/index.js';

export async function createApp() {
  const origins = readCorsOrigins(process.env);
  readAuthConfig(process.env);
  readRentalTerms(process.env);
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.useGlobalFilters(new AuthErrorFilter(app.get(HttpAdapterHost)));
  app.enableCors({ origin: origins, methods: ['GET', 'POST', 'PATCH'], allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'], credentials: false });
  return app;
}
