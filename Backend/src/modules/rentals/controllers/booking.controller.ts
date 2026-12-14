import { Body, Controller, Headers, Inject, Post, Query, Req, Res } from '@nestjs/common';
import { bearer } from '../../identity/index.js';
import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import { BookingService } from '../application/booking-service.js';
interface BookingHttpResponse { setHeader(name: string, value: string): void; status(code: number): BookingHttpResponse; json(value: unknown): void; }
@Controller('api/v1/rentals')
export class BookingController {
  constructor(@Inject(BookingService) private readonly bookings: BookingService) {}
  @Post()
  async create(@Headers('authorization') authorization: unknown, @Headers('idempotency-key') key: unknown, @Body() body: unknown,
    @Query() query: object, @Req() request: { headers: Record<string, unknown> }, @Res() response: BookingHttpResponse) {
    const token = bearer(authorization); const type = request.headers['content-type'];
    if (Object.keys(query).length || typeof type !== 'string' || type.split(';')[0].trim().toLowerCase() !== 'application/json') throw new InvalidInputError();
    const result = await this.bookings.create(token, key, body);
    response.setHeader('Cache-Control', 'no-store'); response.status(result.httpStatus).json(result.body);
  }
}
