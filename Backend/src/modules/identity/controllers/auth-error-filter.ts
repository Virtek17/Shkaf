import { Catch, HttpException, Logger, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { AuthError } from '../domain/auth.js';
import { isDatabaseUnavailable } from '../../../common/http/catalog-errors.js';
import { InvalidInputError } from '../../../common/errors/invalid-input.js';
import { OperationError } from '../../../common/errors/operation-error.js';
const messages = {
  INVALID_REQUEST: 'Проверьте данные запроса.', INVALID_CREDENTIALS: 'Неверный логин или пароль.', AUTH_REQUIRED: 'Войдите в аккаунт.',
  LOGIN_UNAVAILABLE: 'Логин недоступен.', SESSION_LIMIT_REACHED: 'Достигнут лимит сессий.', RATE_LIMITED: 'Слишком много запросов. Повторите позже.', DEV_AUTH_DISABLED: 'Вход по паролю отключён.',
};
@Catch()
export class AuthErrorFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(AuthErrorFilter.name);
  constructor(private readonly host: HttpAdapterHost) { super(host.httpAdapter); }
  catch(error: unknown, context: ArgumentsHost) {
    const request = context.switchToHttp().getRequest<{ url: string }>();
    const path = request.url.split('?')[0];
    if (!path.startsWith('/api/v1/auth/') && path !== '/api/v1/me' && !path.startsWith('/api/v1/me/') && path !== '/api/v1/rental-quotes' && !path.startsWith('/api/v1/rental-quotes/') && path !== '/api/v1/rentals' && !path.startsWith('/api/v1/rentals/') && !path.startsWith('/api/v1/test-payment-attempts/')) return super.catch(error, context);
    const response = context.switchToHttp().getResponse();
    const adapter = this.host.httpAdapter;
    adapter.setHeader(response, 'Cache-Control', 'no-store');
    const requestId = randomUUID();
    let code: string; let status: number; let message: string;
    if (error instanceof OperationError) {
      code = error.code;
      status = ['PRODUCT_NOT_FOUND', 'QUOTE_NOT_FOUND', 'RENTAL_NOT_FOUND','PAYMENT_NOT_FOUND','TEST_PAYMENTS_DISABLED'].includes(code) ? 404 : ['QUOTE_EXPIRED','RESERVATION_EXPIRED'].includes(code) ? 410 : code === 'SERVICE_UNAVAILABLE' ? 503 : 409;
      const descriptions: Record<string, string> = { TEST_PAYMENTS_DISABLED:'Тестовая оплата отключена.', PAYMENT_NOT_FOUND:'Попытка не найдена.', PAYMENT_PENDING:'Предыдущая попытка ещё не завершена или требует проверки.', RESERVATION_EXPIRED:'Срок брони истёк.', INVALID_RENTAL_STATE:'Оплата в этом состоянии недоступна.', RENTAL_NOT_FOUND: 'Аренда не найдена.', IDEMPOTENCY_CONFLICT: 'Ключ уже использован с другими данными.', TERMS_MISMATCH: 'Подтвердите версию условий предложения.', PRODUCT_NOT_FOUND: 'Вещь не найдена.', QUOTE_NOT_FOUND: 'Предложение не найдено.', ITEM_UNAVAILABLE: 'Вещь сейчас недоступна.', TARIFF_UNAVAILABLE: 'Тариф этого периода недоступен.', QUOTE_EXPIRED: 'Предложение истекло. Запросите новое.', QUOTE_STALE: 'Условия изменились. Запросите новое предложение.', QUOTE_CONSUMED: 'По предложению уже создана аренда.', SERVICE_UNAVAILABLE: 'Оформление временно недоступно.' };
      message = descriptions[code];
    } else if (error instanceof AuthError) {
      code = error.code; message = messages[error.code];
      status = code === 'INVALID_REQUEST' ? 400 : code === 'RATE_LIMITED' ? 429 : code === 'DEV_AUTH_DISABLED' ? 404 : ['LOGIN_UNAVAILABLE', 'SESSION_LIMIT_REACHED'].includes(code) ? 409 : 401;
      if (error.retryAfterSeconds) adapter.setHeader(response, 'Retry-After', String(error.retryAfterSeconds));
    } else if (error instanceof InvalidInputError || (error instanceof HttpException && [400, 413, 415].includes(error.getStatus()))) {
      code = 'INVALID_REQUEST'; status = error instanceof HttpException ? error.getStatus() : 400; message = messages.INVALID_REQUEST;
    } else if (error instanceof HttpException && error.getStatus() === 404) {
      code = 'NOT_FOUND'; status = 404; message = 'Ресурс не найден.';
    } else {
      const unavailable = isDatabaseUnavailable(error);
      code = unavailable ? 'SERVICE_UNAVAILABLE' : 'INTERNAL_ERROR'; status = unavailable ? 503 : 500;
      message = 'Не удалось обработать запрос.';
      this.logger.error(`${code} requestId=${requestId}`);
    }
    adapter.reply(response, { code, message, requestId, ...(error instanceof AuthError && error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}) }, status);
  }
}
