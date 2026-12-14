import type { ReactNode } from 'react';
import type { CatalogRepository } from '../api/catalog-repository';
import { CatalogRepositoryContext } from './catalog-context';

export function CatalogProvider({ children, repository }: { children: ReactNode; repository: CatalogRepository }) {
  return <CatalogRepositoryContext.Provider value={repository}>{children}</CatalogRepositoryContext.Provider>;
}
