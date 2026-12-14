import type { CatalogFilters, CatalogItem, CatalogProduct } from '../model/catalog-product';

export interface CatalogRepository {
  list(filters: CatalogFilters, signal?: AbortSignal): Promise<CatalogItem[]>;
  find(id: string, signal?: AbortSignal): Promise<CatalogProduct | undefined>;
}
