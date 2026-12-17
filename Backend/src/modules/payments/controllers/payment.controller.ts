import { Body, Controller, Get, Header, Headers, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { bearer } from '../../identity/index.js';
import type { PaymentAttemptResult } from '../application/payment-attempt-result.js';
import { PaymentService } from '../application/payment-service.js';
import { InvalidInputError } from '../../../common/errors/invalid-input.js';

@Controller('api/v1')
export class PaymentController {
  constructor(@Inject(PaymentService) private readonly service: PaymentService) {}

  @Post('rentals/:id/test-payment-attempts')
  @Header('Cache-Control', 'no-store')
  start(
    @Headers('authorization') auth: unknown,
    @Headers('idempotency-key') key: unknown,
    @Param('id') id: string,
    @Body() body: unknown,
    @Query() query: object,
    @Req() req: { headers: Record<string, unknown> },
  ): Promise<PaymentAttemptResult> {
    const token = bearer(auth);
    const type = req.headers['content-type'];
    if (typeof type !== 'string' || type.split(';')[0].trim().toLowerCase() !== 'application/json') {
      throw new InvalidInputError();
    }
    return this.service.start(token, id, key, body, query);
  }

  @Get('test-payment-attempts/:id')
  @Header('Cache-Control', 'no-store')
  read(
    @Headers('authorization') auth: unknown,
    @Param('id') id: string,
    @Query() query: object,
  ): Promise<PaymentAttemptResult> {
    return this.service.read(bearer(auth), id, query);
  }
}
