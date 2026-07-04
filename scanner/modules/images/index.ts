import type { AssetsResult } from '@/lib/types';
import type { PageSnapshot } from '../../types';

export function analyzeImages(snapshots: PageSnapshot[]): AssetsResult {
  const images = snapshots.flatMap((snapshot) => snapshot.images);
  return {
    imagesChecked: images.length,
    missingImages: images.filter((image) => image.missing),
    images,
  };
}

