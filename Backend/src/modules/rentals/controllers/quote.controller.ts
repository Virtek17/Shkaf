import { Body, Controller, Get, Header, Headers, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { bearer } from '../../identity/index.js';
import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import { QuoteService } from '../application/quote-service.js';
@Controller('api/v1/rental-quotes')
export class QuoteController {
  constructor(@Inject(QuoteService) private readonly quotes: QuoteService) {}
  private access(authorization: unknown, query: object) {
    const token = bearer(authorization);
    if (Object.keys(query).length) throw new InvalidInputError();
    return token;
  }
  @Post() @Header('Cache-Control', 'no-store')
  create(@Headers('authorization') authorization: unknown, @Query() query: object, @Body() body: unknown, @Req() request: { headers: Record<string, unknown> }) {
    const token = this.access(authorization, query); const type = request.headers['content-type'];
    if (typeof type !== 'string' || type.split(';')[0].trim().toLowerCase() !== 'application/json') throw new InvalidInputError();
    return this.quotes.create(token, body);
  }
  @Get(':id') @Header('Cache-Control', 'no-store')
  read(@Headers('authorization') authorization: unknown, @Query() query: object, @Param('id') id: string) { return this.quotes.read(this.access(authorization, query), id); }
  @Get(':id/terms') @Header('Cache-Control', 'no-store')
  terms(@Headers('authorization') authorization: unknown, @Query() query: object, @Param('id') id: string) { return this.quotes.terms(this.access(authorization, query), id); }
}
