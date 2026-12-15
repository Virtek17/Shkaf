import type { CatalogItem } from '@/entities/product';

export const catalogCategories = [
  { value: "all", label: "Все" },
  { value: "technology", label: "Техника" },
  { value: "leisure", label: "Отдых" },
] as const;
export type CatalogCategory = (typeof catalogCategories)[number]["value"];

export function productRows<T>(products: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < products.length; index += 2)
    rows.push(products.slice(index, index + 2));
  return rows;
}

export function filterAvailability<T extends Pick<CatalogItem, 'availability'>>(items: T[], onlyAvailable: boolean): T[] {
  return onlyAvailable ? items.filter(item => item.availability.status === 'available') : items;
}
