import { useCallback, useContext } from 'react';
import { useApiResource } from '../../../shared/hooks/use-api-resource';
import { CatalogRepositoryContext } from '../model/catalog-context';
import type { CatalogFilters } from '../model/catalog-product';

function useCatalogRepository() {
  const repository = useContext(CatalogRepositoryContext);
  if (!repository) throw new Error('CatalogProvider is required');
  return repository;
}
export function useCatalog({ q = '', category, pickupPointId }: CatalogFilters) {
  const repository = useCatalogRepository();
  const load = useCallback((signal: AbortSignal) => repository.list({ q, category, pickupPointId }, signal), [repository, q, category, pickupPointId]);
  return useApiResource(JSON.stringify([q, category, pickupPointId]), load);
}
export function useCatalogProduct(id: string) {
  const repository = useCatalogRepository();
  const load = useCallback((signal: AbortSignal) => id ? repository.find(id, signal) : Promise.resolve(undefined), [repository, id]);
  return useApiResource(id, load);
}
