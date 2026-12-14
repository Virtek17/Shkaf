import { ApiError, apiRequest } from '../../../shared/api/client';
import { parseCatalogList, parseCatalogProduct } from './catalog-response';
import type { CatalogRepository } from './catalog-repository';

export const httpCatalogRepository: CatalogRepository = {
  async list(filters, signal) {
    const params = new URLSearchParams();
    if (filters.q?.trim()) params.set('q', filters.q.trim());
    if (filters.category) params.set('category', filters.category);
    if (filters.pickupPointId) params.set('pickupPointId', filters.pickupPointId);
    const query = params.toString();
    return parseCatalogList(await apiRequest<unknown>(`/api/v1/products${query ? `?${query}` : ''}`, { signal }));
  },
  async find(id, signal) {
    try { return parseCatalogProduct(await apiRequest<unknown>(`/api/v1/products/${encodeURIComponent(id)}`, { signal })); }
    catch (error) {
      if (error instanceof ApiError && error.status === 404) return undefined;
      throw error;
    }
  },
};
