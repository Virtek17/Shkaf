import { Controller, Get, Header, Headers, Inject, Param, Query } from '@nestjs/common';
import { bearer } from '../../identity/index.js';
import { OwnRentalsService } from '../application/own-rentals-service.js';
@Controller('api/v1/rentals')
export class OwnRentalsController {
  constructor(@Inject(OwnRentalsService) private readonly rentals: OwnRentalsService) {}
  @Get() @Header('Cache-Control', 'no-store')
  list(@Headers('authorization') auth: unknown, @Query() query: Record<string, unknown>) { return this.rentals.list(bearer(auth), query); }
  @Get(':id') @Header('Cache-Control', 'no-store')
  detail(@Headers('authorization') auth: unknown, @Param('id') id: string, @Query() query: Record<string, unknown>) { return this.rentals.detail(bearer(auth), id, query); }
}
