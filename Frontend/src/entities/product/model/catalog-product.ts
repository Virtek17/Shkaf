/** Public read models from S03; money remains in kopecks. Demo rental snapshots use Product. */
export type CatalogTariff = {
  periodCode: 'hour' | 'three-hours' | 'day';
  durationMinutes: number;
  amountMinor: number;
  currency: 'RUB';
};
export type CatalogItem = {
  id: string;
  productId: string;
  displayCode: string;
  name: string;
  category: 'technology' | 'leisure';
  photoUrl: string | null;
  pickupPoint: { id: string; name: string; address: string };
  availability: { status: 'available' | 'unavailable'; reason: string | null };
  startingPrice: CatalogTariff | null;
};
export type CatalogProduct = CatalogItem & {
  photoUrls: string[];
  description: string;
  condition: { label: string; details: string | null };
  kit: { id: string; name: string; quantity: number }[];
  tariffs: CatalogTariff[];
};
export type CatalogFilters = { q?: string; category?: CatalogItem['category']; pickupPointId?: string };

export function formatCatalogMoney(amountMinor: number): string {
  return `${(amountMinor / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₽`;
}
export function tariffPeriodLabel(tariff: CatalogTariff): string {
  return tariff.durationMinutes === 60 ? '1 час' : tariff.durationMinutes === 180 ? '3 часа' : tariff.durationMinutes === 1440 ? 'Сутки' : `${tariff.durationMinutes} мин`;
}
export function formatCatalogPrice(tariff: CatalogTariff | null): string {
  return tariff ? `${formatCatalogMoney(tariff.amountMinor)} / ${tariffPeriodLabel(tariff).toLocaleLowerCase('ru-RU')}` : 'Нет тарифа';
}
export function availabilityMessage(item: CatalogItem): string {
  if (item.availability.status === 'available') return 'Доступно';
  if (item.availability.reason === 'MAINTENANCE') return 'На обслуживании';
  if (item.availability.reason === 'NO_ACTIVE_TARIFF') return 'Тариф недоступен';
  return 'Недоступно';
}
