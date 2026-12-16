import type { CatalogItem } from '@/entities/product';
import { catalogProductIds as products } from './catalog-product-ids';

export const catalogCategories = [
  { value: 'all', label: 'Все' },
  { value: 'technology', label: 'Техника' },
  { value: 'leisure', label: 'Отдых' },
  { value: 'repair', label: 'Ремонт' },
  { value: 'sport', label: 'Спорт' },
  { value: 'hobby', label: 'Хобби' },
] as const;
export type CatalogCategory = (typeof catalogCategories)[number]['value'];

// S03 returns every matching copy. Curated collections can span both API categories.
type CategoryFilter = { serverCategory?: CatalogItem['category']; productIds?: ReadonlySet<string> };
export const categoryFilters: Record<CatalogCategory, CategoryFilter> = {
  all: {},
  technology: { serverCategory: 'technology' },
  leisure: { serverCategory: 'leisure' },
  repair: { productIds: new Set([products.spatula, products.pryBar, products.clamp, products.bikeRepair]) },
  sport: { productIds: new Set([products.badminton, products.bikePump, products.bikeRepair]) },
  hobby: { productIds: new Set([products.sewingMachine, products.actionCamera]) },
};

export function productRows<T>(products: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < products.length; index += 2)
    rows.push(products.slice(index, index + 2));
  return rows;
}

export function filterCatalogItems<T extends Pick<CatalogItem, 'productId' | 'availability'>>(
  items: T[], category: CatalogCategory, onlyAvailable: boolean,
): T[] {
  const { productIds } = categoryFilters[category];
  if (!productIds && !onlyAvailable) return items;
  return items.filter(item =>
    (!productIds || productIds.has(item.productId)) &&
    (!onlyAvailable || item.availability.status === 'available'),
  );
}
