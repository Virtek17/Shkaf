import type { ImageSource } from 'expo-image';

// Metro registers native resources by number and web resources by URI.
export type BundledImage = number | ImageSource;

// Sample artwork keyed by the stable C04 product UUID, never by display name.
export const illustrations: Readonly<Record<string, readonly BundledImage[]>> = {
  '8939edc7-cda9-64c1-bd42-83d4b9637727': [
    require('@/assets/images/products/generated-white/spatula/01.png'),
  ],
  'e3d44428-73ec-414e-422b-0d678747261f': [
    require('@/assets/images/products/generated-white/pry-bar/01.png'),
  ],
  '1736b389-e7de-850c-e90b-779582ee14eb': [
    require('@/assets/images/products/generated-white/clamp/01.png'),
  ],
  '7d9606d5-69f1-196e-71ee-cc306bdb8ab7': [
    require('@/assets/images/products/generated-white/bike-pump/01.png'),
    require('@/assets/images/products/generated-white/bike-pump/02.png'),
  ],
  '7e56599b-5892-13fe-bf0f-bf1bf1843310': [
    require('@/assets/images/products/generated-white/badminton/01.png'),
    require('@/assets/images/products/generated-white/badminton/02.png'),
  ],
  'cd3e0efa-d741-fbe3-94ed-44eea693d7b3': [
    require('@/assets/images/products/generated-white/bike-repair/01.png'),
    require('@/assets/images/products/generated-white/bike-repair/02.png'),
  ],
  '7a9c8840-d45a-769b-8dad-883917fc01b2': [
    require('@/assets/images/products/generated-white/sewing-machine/01.png'),
    require('@/assets/images/products/generated-white/sewing-machine/02.png'),
    require('@/assets/images/products/generated-white/sewing-machine/03.png'),
  ],
  'a83f453d-60b6-c154-6d30-e218f43a2c1f': [
    require('@/assets/images/products/generated-white/action-camera/01.png'),
    require('@/assets/images/products/generated-white/action-camera/02.png'),
    require('@/assets/images/products/generated-white/action-camera/03.png'),
  ],
};
