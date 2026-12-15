import type { OperationCode } from '../errors/operation-error.js';

// Both immediate failures and persisted booking refusals use the same public contract.
export const operationErrors = {
  TEST_PAYMENTS_DISABLED: { status: 404, message: 'Тестовая оплата отключена.' },
  PAYMENT_NOT_FOUND: { status: 404, message: 'Попытка не найдена.' },
  PAYMENT_PENDING: { status: 409, message: 'Предыдущая попытка ещё не завершена или требует проверки.' },
  RESERVATION_EXPIRED: { status: 410, message: 'Срок брони истёк.' },
  INVALID_RENTAL_STATE: { status: 409, message: 'Оплата в этом состоянии недоступна.' },
  RENTAL_NOT_FOUND: { status: 404, message: 'Аренда не найдена.' },
  IDEMPOTENCY_CONFLICT: { status: 409, message: 'Ключ уже использован с другими данными.' },
  TERMS_MISMATCH: { status: 409, message: 'Подтвердите версию условий предложения.' },
  PRODUCT_NOT_FOUND: { status: 404, message: 'Вещь не найдена.' },
  QUOTE_NOT_FOUND: { status: 404, message: 'Предложение не найдено.' },
  ITEM_UNAVAILABLE: { status: 409, message: 'Вещь сейчас недоступна.' },
  TARIFF_UNAVAILABLE: { status: 409, message: 'Тариф этого периода недоступен.' },
  QUOTE_EXPIRED: { status: 410, message: 'Предложение истекло. Запросите новое.' },
  QUOTE_STALE: { status: 409, message: 'Условия изменились. Запросите новое предложение.' },
  QUOTE_CONSUMED: { status: 409, message: 'По предложению уже создана аренда.' },
  SERVICE_UNAVAILABLE: { status: 503, message: 'Оформление временно недоступно.' },
} as const satisfies Record<OperationCode, { status: number; message: string }>;
