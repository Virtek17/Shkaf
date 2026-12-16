import type { ImageSource } from 'expo-image';
import { catalogProductIds as products } from './catalog-product-ids';

// Metro registers native resources by number and web resources by URI.
export type BundledImage = number | ImageSource;

// Sample artwork keyed by the stable C04 product UUID, never by display name.
export const illustrations: Readonly<Record<string, readonly BundledImage[]>> = {
  [products.spatula]: [
    require('@/assets/images/products/generated-white/spatula/01.png'),
  ],
  [products.pryBar]: [
    require('@/assets/images/products/generated-white/pry-bar/01.png'),
  ],
  [products.clamp]: [
    require('@/assets/images/products/generated-white/clamp/01.png'),
  ],
  [products.bikePump]: [
    require('@/assets/images/products/generated-white/bike-pump/01.png'),
    require('@/assets/images/products/generated-white/bike-pump/02.png'),
  ],
  [products.badminton]: [
    require('@/assets/images/products/generated-white/badminton/01.png'),
    require('@/assets/images/products/generated-white/badminton/02.png'),
  ],
  [products.bikeRepair]: [
    require('@/assets/images/products/generated-white/bike-repair/01.png'),
    require('@/assets/images/products/generated-white/bike-repair/02.png'),
  ],
  [products.sewingMachine]: [
    require('@/assets/images/products/generated-white/sewing-machine/01.png'),
    require('@/assets/images/products/generated-white/sewing-machine/02.png'),
    require('@/assets/images/products/generated-white/sewing-machine/03.png'),
  ],
  [products.actionCamera]: [
    require('@/assets/images/products/generated-white/action-camera/01.png'),
    require('@/assets/images/products/generated-white/action-camera/02.png'),
    require('@/assets/images/products/generated-white/action-camera/03.png'),
  ],
};
