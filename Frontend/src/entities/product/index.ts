export type { ProductRepository } from "./api/product-repository";
export { useProduct, useProducts } from "./hooks/use-products";
export {
    demoProductRepository,
    getInitialProducts
} from "./mocks/product-repository";
export type { Product } from "./model/product";
export { ProductProvider } from "./model/product-provider";


export type { CatalogItem, CatalogProduct, CatalogTariff, CatalogFilters } from './model/catalog-product';
export { formatCatalogMoney, formatCatalogPrice, tariffPeriodLabel, availabilityMessage } from './model/catalog-product';
export type { CatalogRepository } from './api/catalog-repository';
export { httpCatalogRepository } from './api/http-catalog-repository';
export { CatalogProvider } from './model/catalog-provider';
export { useCatalog, useCatalogProduct } from './hooks/use-catalog';
