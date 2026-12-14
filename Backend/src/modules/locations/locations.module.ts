import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { PickupPointsController } from './pickup-points.controller.js';
import { PickupPointsQuery } from './pickup-points.query.js';

@Module({
  imports: [DatabaseModule],
  controllers: [PickupPointsController],
  providers: [PickupPointsQuery],
})
export class LocationsModule {}
