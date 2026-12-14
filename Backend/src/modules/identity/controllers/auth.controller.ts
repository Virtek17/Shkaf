import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { AuthService } from '../application/auth-service.js';
import { bearer, bodyObject, credentials, token } from './auth-validation.js';
interface Request { socket: { remoteAddress?: string }; }
@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @Post('dev/register')
  @Header('Cache-Control', 'no-store')
  register(@Body() body: unknown, @Req() request: Request) {
    const value = credentials(body);
    return this.auth.signIn(value.login, value.password, true, request.socket.remoteAddress ?? 'unknown');
  }
  @Post('dev/login') @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(@Body() body: unknown, @Req() request: Request) {
    const value = credentials(body);
    return this.auth.signIn(value.login, value.password, false, request.socket.remoteAddress ?? 'unknown');
  }
  @Post('sessions/refresh') @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  refresh(@Body() body: unknown, @Req() request: Request) {
    return this.auth.refresh(token(bodyObject(body, ['refreshToken']).refreshToken), request.socket.remoteAddress ?? 'unknown');
  }
  @Get('sessions/current')
  @Header('Cache-Control', 'no-store')
  current(@Headers('authorization') authorization: unknown) { return this.auth.current(bearer(authorization)); }
  @Post('sessions/logout') @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  logout(@Headers('authorization') authorization: unknown, @Body() body: unknown) {
    const value = bodyObject(body ?? {}, ['refreshToken']);
    return authorization ? this.auth.logout(bearer(authorization), false) : this.auth.logout(token(value.refreshToken), false, true);
  }
  @Post('sessions/logout-all') @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  logoutAll(@Headers('authorization') authorization: unknown, @Body() body: unknown) {
    bodyObject(body ?? {}, []);
    return this.auth.logout(bearer(authorization), true);
  }
}
