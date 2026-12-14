import { AppError } from '../../../shared/diagnostics/app-error';
import type { CatalogItem, CatalogProduct, CatalogTariff } from '../model/catalog-product';

export function invalidCatalogResponse(): never {
  throw new AppError('Не удалось прочитать каталог. Попробуйте ещё раз.', 'http');
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function text(value: unknown): value is string { return typeof value === 'string'; }
function count(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function photo(value: unknown): value is string {
  if (!text(value)) return false;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
}
function parseTariff(value: unknown): CatalogTariff {
  if (!record(value) || !['hour', 'three-hours', 'day'].includes(String(value.periodCode)) ||
      !count(value.durationMinutes) || !value.durationMinutes || !count(value.amountMinor) || value.currency !== 'RUB') return invalidCatalogResponse();
  return { periodCode: value.periodCode as CatalogTariff['periodCode'], durationMinutes: value.durationMinutes, amountMinor: value.amountMinor, currency: 'RUB' };
}
export function parseCatalogItem(value: unknown): CatalogItem {
  if (!record(value) || !text(value.id) || !value.id || !text(value.productId) || !text(value.displayCode) ||
      !text(value.name) || (value.category !== 'technology' && value.category !== 'leisure') ||
      (value.photoUrl !== null && !photo(value.photoUrl)) || !record(value.pickupPoint) ||
      !text(value.pickupPoint.id) || !text(value.pickupPoint.name) || !text(value.pickupPoint.address) ||
      !record(value.availability)) return invalidCatalogResponse();
  const { status, reason } = value.availability;
  if ((status !== 'available' && status !== 'unavailable') || (reason !== null && !text(reason))) return invalidCatalogResponse();
  if ((status === 'available' && reason !== null) || (status === 'unavailable' && reason === null)) return invalidCatalogResponse();
  return {
    id: value.id, productId: value.productId, displayCode: value.displayCode, name: value.name, category: value.category,
    photoUrl: value.photoUrl, pickupPoint: { id: value.pickupPoint.id, name: value.pickupPoint.name, address: value.pickupPoint.address },
    availability: { status, reason }, startingPrice: value.startingPrice === null ? null : parseTariff(value.startingPrice),
  };
}
export function parseCatalogList(value: unknown): CatalogItem[] {
  if (!record(value) || !Array.isArray(value.items)) return invalidCatalogResponse();
  const items = value.items.map(parseCatalogItem);
  if (new Set(items.map(item => item.id)).size !== items.length) return invalidCatalogResponse();
  return items;
}
export function parseCatalogProduct(value: unknown): CatalogProduct {
  const item = parseCatalogItem(value);
  if (!record(value) || !Array.isArray(value.photoUrls) || !value.photoUrls.every(photo) ||
      (value.photoUrls[0] ?? null) !== item.photoUrl || !text(value.description) || !record(value.condition) ||
      !text(value.condition.label) || (value.condition.details !== null && !text(value.condition.details)) ||
      !Array.isArray(value.kit) || !Array.isArray(value.tariffs)) return invalidCatalogResponse();
  const kit = value.kit.map(row => {
    if (!record(row) || !text(row.id) || !text(row.name) || !count(row.quantity) || !row.quantity) return invalidCatalogResponse();
    return { id: row.id, name: row.name, quantity: row.quantity };
  });
  const tariffs = value.tariffs.map(parseTariff);
  if (new Set(kit.map(row => row.id)).size !== kit.length ||
      new Set(tariffs.map(tariff => tariff.periodCode)).size !== tariffs.length ||
      tariffs.some((tariff, index) => index > 0 && tariff.durationMinutes < tariffs[index - 1].durationMinutes) ||
      JSON.stringify(item.startingPrice) !== JSON.stringify(tariffs[0] ?? null)) return invalidCatalogResponse();
  return { ...item, photoUrls: value.photoUrls, description: value.description,
    condition: { label: value.condition.label, details: value.condition.details }, kit, tariffs };
}
