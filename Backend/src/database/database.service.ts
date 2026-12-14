import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export class DatabaseUnavailableError extends Error {}

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private client?: PrismaClient;

  getClient(): PrismaClient {
    if (this.client) return this.client;

    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new DatabaseUnavailableError();

    const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: 3000 });
    this.client = new PrismaClient({ adapter });
    return this.client;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.$disconnect();
  }
}
