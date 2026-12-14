import { apiRequest } from '../../../shared/api/client';
import type { SessionController } from '../../../entities/session';
export interface Quote { quoteId: string; inventoryItemId: string; amountMinor: number; currency: string; durationMinutes: number; termsVersion: string; expiresAt: string; serverTime: string; }
export interface Rental { rentalId: string; status: string; paymentState?: string; pickupExpiresAt?: string | null; amountMinor: number; currency: string; reservationExpiresAt: string; closedAt: string | null; product: { name: string }; snapshot?: { inventoryItem: { description: string }; kit: { name: string; quantity: number }[]; terms: { text: string } }; }
export interface Pending { key: string; quoteId: string; acceptedTermsVersion: string; acceptedTerms: true; }
export function pending(value: unknown): Pending {
  const p = value as Pending;
  if (!p || !uuid(p.key) || !uuid(p.quoteId) || typeof p.acceptedTermsVersion !== 'string' || p.acceptedTerms !== true) throw new Error('Invalid saved booking');
  return { key: p.key, quoteId: p.quoteId, acceptedTermsVersion: p.acceptedTermsVersion, acceptedTerms: true };
}
const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function rental(value: unknown): Rental {
  const r = value as Rental;
  if (!r || !uuid(r.rentalId) || typeof r.status !== 'string' || !Number.isSafeInteger(r.amountMinor) || r.amountMinor < 0 || r.currency !== 'RUB' || typeof r.product?.name !== 'string' || !Number.isFinite(Date.parse(r.reservationExpiresAt))) throw new Error('Invalid rental response');
  if (r.snapshot && (typeof r.snapshot.inventoryItem?.description !== 'string' || typeof r.snapshot.terms?.text !== 'string' || !Array.isArray(r.snapshot.kit) || r.snapshot.kit.some(k => typeof k.name !== 'string' || !Number.isSafeInteger(k.quantity) || k.quantity < 1))) throw new Error('Invalid rental snapshot');
  return r;
}
export function rentalApi(controller: SessionController) {
  const call = <T>(path: `/${string}`, body?: object, key?: string) => controller.authorized(async token => {
    const abort = new AbortController(); const timer = setTimeout(() => abort.abort(), 15000);
    try { return await apiRequest<T>(path, { signal: abort.signal, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) }); }
    finally { clearTimeout(timer); }
  });
  return {
    async quote(id: string, period: string) {
      const q = await call<Quote>('/api/v1/rental-quotes', { inventoryItemId: id, periodCode: period });
      if (!uuid(q.quoteId) || q.inventoryItemId !== id || !Number.isSafeInteger(q.amountMinor) || q.amountMinor < 0 || q.currency !== 'RUB' || !Number.isFinite(Date.parse(q.expiresAt)) || !Number.isFinite(Date.parse(q.serverTime)) || typeof q.termsVersion !== 'string') throw new Error('Invalid quote response');
      const terms = await call<{ version: string; text: string }>(`/api/v1/rental-quotes/${q.quoteId}/terms`);
      if (terms.version !== q.termsVersion || typeof terms.text !== 'string') throw new Error('Invalid terms response');
      return { ...q, terms: terms.text };
    },
    async book(p: Pending) { const { key, ...body } = pending(p); const r = await call<{ rentalId: string }>('/api/v1/rentals', body, key); if (!uuid(r.rentalId)) throw new Error('Invalid booking response'); return r.rentalId; },
    async detail(id: string) { if (!uuid(id)) throw new Error('Invalid rental id'); return rental(await call(`/api/v1/rentals/${id}`)); },
    async list(filter: string, cursor?: string) {
      const page = await call<{ items: unknown[]; nextCursor: string | null }> (`/api/v1/rentals?filter=${filter}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      if (!Array.isArray(page.items) || (page.nextCursor !== null && typeof page.nextCursor !== 'string')) throw new Error('Invalid rental list');
      return { items: page.items.map(rental), nextCursor: page.nextCursor };
    },
  };
}
export function bookingKey() { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.floor(Math.random() * 16); return (c === 'x' ? r : (r & 3) | 8).toString(16); }); }
