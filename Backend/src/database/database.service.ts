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

    const adapter = new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 3000,
      // PrismaPg reads the wall time of timestamptz as UTC. Set each session
      // before the pool lends it to a query, including newly opened connections.
      async onConnect(client) {
        await client.query("SET TIME ZONE 'UTC'");
      },
    });
    this.client = new PrismaClient({ adapter });
    return this.client;
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.$disconnect();
  }
}
