import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { readAuthConfig } from '../../config/auth-environment.js';
import { AuthService } from './application/auth-service.js';
import { AuthController } from './controllers/auth.controller.js';
import { PrismaAuthStore } from './infrastructure/prisma-auth-store.js';
import { NodeAuthCrypto } from './infrastructure/node-auth-crypto.js';
import { createAuthStoreProvider } from './infrastructure/auth-store-provider.js';
@Module({ imports: [DatabaseModule], controllers: [AuthController], providers: [createAuthStoreProvider(), {
  provide: AuthService, inject: [PrismaAuthStore], useFactory: (store: PrismaAuthStore) => {
    const config = readAuthConfig(process.env);
    return new AuthService(store, new NodeAuthCrypto(config.rateSecret), config.devEnabled);
  },
}], exports: [AuthService] })
export class IdentityModule {}
