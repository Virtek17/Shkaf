import type { CatalogItem, CatalogProduct } from '@/entities/product';
import type { BundledImage } from './catalog-illustrations';

type ImageFields = Pick<CatalogItem, 'productId' | 'photoUrl'> & Partial<Pick<CatalogProduct, 'photoUrls'>>;
type Artwork = Readonly<Record<string, readonly BundledImage[]>>;

export type ProductImage = BundledImage | string;

/** An actual photo always takes precedence over demo art. Never mix them in a gallery. */
export function productImages(product: ImageFields, illustrations: Artwork): readonly ProductImage[] {
  if (product.photoUrls?.length) return product.photoUrls;
  if (product.photoUrl) return [product.photoUrl];
  return illustrations[product.productId] ?? [];
}
