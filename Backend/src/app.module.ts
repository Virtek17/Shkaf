import { PaymentsModule } from './modules/payments/index.js';
import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller.js';
import { LocationsModule } from './modules/locations/locations.module.js';

import { CatalogModule } from "./modules/catalog/catalog.module.js";
import { IdentityModule } from './modules/identity/identity.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { RentalsModule } from './modules/rentals/rentals.module.js';

@Module({ imports: [LocationsModule, CatalogModule, IdentityModule, UsersModule, RentalsModule, PaymentsModule], controllers: [HealthController] })
export class AppModule {}
