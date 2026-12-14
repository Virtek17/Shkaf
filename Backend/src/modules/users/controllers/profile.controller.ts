import { Body, Controller, Get, Header, Headers, Inject, Patch, Query, Req } from '@nestjs/common';
import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import { bearer } from '../../identity/index.js';
import { ProfileService } from '../application/profile-service.js';
@Controller('api/v1/me')
export class ProfileController {
  constructor(@Inject(ProfileService) private readonly profiles: ProfileService) {}
  private access(authorization: unknown, query: object) {
    const token = bearer(authorization);
    if (Object.keys(query).length) throw new InvalidInputError();
    return token;
  }
  private json(request: { headers: Record<string, string | string[] | undefined> }) {
    const contentType = request.headers['content-type'];
    if (typeof contentType !== 'string' || contentType.split(';')[0].trim().toLowerCase() !== 'application/json') throw new InvalidInputError();
  }
  @Get() @Header('Cache-Control', 'no-store')
  get(@Headers('authorization') authorization: unknown, @Query() query: object) {
    return this.profiles.get(this.access(authorization, query));
  }
  @Patch() @Header('Cache-Control', 'no-store')
  update(@Headers('authorization') authorization: unknown, @Query() query: object, @Body() body: unknown, @Req() request: { headers: Record<string, string | string[] | undefined> }) {
    const token = this.access(authorization, query); this.json(request);
    return this.profiles.update(token, body, false);
  }
  @Patch('preferences') @Header('Cache-Control', 'no-store')
  preferences(@Headers('authorization') authorization: unknown, @Query() query: object, @Body() body: unknown, @Req() request: { headers: Record<string, string | string[] | undefined> }) {
    const token = this.access(authorization, query); this.json(request);
    return this.profiles.update(token, body, true);
  }
}
