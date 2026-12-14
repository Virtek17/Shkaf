import { apiRequest, ApiError } from '../../../shared/api/client';
import type { SessionController } from '../../../entities/session';
export interface TestPayment {
  attemptId: string; rentalId: string; status: 'pending' | 'unresolved' | 'succeeded' | 'rejected';
  applicationState: 'none' | 'applied' | 'late' | 'conflict'; needsReview: boolean;
  amountMinor: number; currency: 'RUB'; createdAt: string; acceptedAt: string | null; testMode: true;
}
export interface PaymentIntent { rentalId: string; key: string; attemptId?: string; }
export interface PaymentStorage { read(): Promise<PaymentIntent | null>; write(value: PaymentIntent): Promise<void>; }
export interface PaymentApi { start(rentalId: string, key: string): Promise<TestPayment>; read(rentalId: string, id: string): Promise<TestPayment>; }
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export function paymentIntent(value: unknown, rentalId: string): PaymentIntent {
  const p = value as PaymentIntent;
  if (!p || p.rentalId !== rentalId || !uuid(p.rentalId) || !uuid(p.key) || (p.attemptId !== undefined && !uuid(p.attemptId))) throw new Error('Invalid saved payment intent');
  return { rentalId: p.rentalId, key: p.key, ...(p.attemptId ? { attemptId: p.attemptId } : {}) };
}
export function testPayment(value: unknown, rentalId: string, attemptId?: string): TestPayment {
  const p = value as TestPayment;
  if (!p || !uuid(p.attemptId) || !uuid(p.rentalId) || p.rentalId !== rentalId || (attemptId && p.attemptId !== attemptId) ||
    !['pending','unresolved','succeeded','rejected'].includes(p.status) || !['none','applied','late','conflict'].includes(p.applicationState) ||
    typeof p.needsReview !== 'boolean' || p.testMode !== true || !Number.isSafeInteger(p.amountMinor) || p.amountMinor < 0 || p.currency !== 'RUB' ||
    typeof p.createdAt !== 'string' || !Number.isFinite(Date.parse(p.createdAt)) || (p.acceptedAt !== null && (typeof p.acceptedAt !== 'string' || !Number.isFinite(Date.parse(p.acceptedAt))))) throw new Error('Invalid test payment response');
  if ((['pending','unresolved'].includes(p.status) && (p.acceptedAt !== null || p.applicationState !== 'none')) || (['succeeded','rejected'].includes(p.status) && (p.acceptedAt === null || p.applicationState === 'none')) || (['late','conflict'].includes(p.applicationState) && !p.needsReview)) throw new Error('Inconsistent test payment response');
  return { attemptId:p.attemptId,rentalId:p.rentalId,status:p.status,applicationState:p.applicationState,needsReview:p.needsReview,amountMinor:p.amountMinor,currency:p.currency,createdAt:p.createdAt,acceptedAt:p.acceptedAt,testMode:true };
}
export function paymentApi(controller: SessionController): PaymentApi {
  const call = (path: `/${string}`, key?: string) => controller.authorized(async token => {
    const abort = new AbortController(); const timer = setTimeout(() => abort.abort(),15000);
    try { return await apiRequest(path,{signal:abort.signal,headers:{Authorization:`Bearer ${token}`,...(key?{'Idempotency-Key':key,'Content-Type':'application/json'}:{})},...(key?{method:'POST',body:'{}'}:{})}); }
    finally { clearTimeout(timer); }
  });
  return {
    async start(id,key) { paymentIntent({rentalId:id,key},id); return testPayment(await call(`/api/v1/rentals/${id}/test-payment-attempts`,key),id); },
    async read(id,attempt) { if(!uuid(id)||!uuid(attempt))throw new Error('Invalid payment id');return testPayment(await call(`/api/v1/test-payment-attempts/${attempt}`),id,attempt); },
  };
}
export function paymentMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'TEST_PAYMENTS_DISABLED') return 'Тестовая оплата отключена на сервере.';
    if (error.code === 'PAYMENT_PENDING') return 'Уже есть незавершённая попытка или требуется проверка. Новую оплату не запускаем.';
    if (['RESERVATION_EXPIRED','INVALID_RENTAL_STATE'].includes(error.code ?? '')) return 'Оплата этой брони сейчас недоступна. Обновите состояние аренды.';
    if (error.status === 401) return 'Войдите в аккаунт снова.';
    if (error.status === 404) return 'Попытка не найдена или недоступна этому аккаунту.';
  }
  return 'Не удалось проверить попытку. Проверьте сеть и доступность хранилища. Повторяем только сохранённый запрос.';
}
