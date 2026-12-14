import { createContext } from 'react';
import type { CatalogRepository } from '../api/catalog-repository';
export const CatalogRepositoryContext = createContext<CatalogRepository | null>(null);
