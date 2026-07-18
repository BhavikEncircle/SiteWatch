import type { AssetsResult, BrokenImageResult, ImageResult } from '@/lib/types';
import type { PageSnapshot } from '../../types';
import { assertPublicWebUrl, safeFetch } from '../../security';

const CONCURRENCY = 8;

async function checkImage(image: ImageResult, signal?: AbortSignal): Promise<BrokenImageResult | null> {
  try {
    await assertPublicWebUrl(image.url);
    let response = await safeFetch(image.url, { method: 'HEAD' }, { timeoutMs: 15_000, maxRedirects: 5, signal });

    // Some servers (especially dynamic API-served assets, not static files)
    // only implement GET and 404 on HEAD instead of returning 405 — treat any
    // failing HEAD as inconclusive and confirm with a real GET before
    // reporting the image as broken.
    if (response.status >= 400) {
      await response.body?.cancel();
      response = await safeFetch(
        image.url,
        { method: 'GET', headers: { range: 'bytes=0-0' } },
        { timeoutMs: 15_000, maxRedirects: 5, signal },
      );
    }

    const statusCode = response.status;
    const contentType = response.headers.get('content-type');
    await response.body?.cancel();

    if (statusCode >= 400) return { ...image, statusCode };
    if (contentType && !contentType.toLowerCase().startsWith('image/')) return { ...image, statusCode };
    return null;
  } catch (error) {
    return { ...image, statusCode: null, error: error instanceof Error ? error.message : 'Request failed' };
  }
}

export async function checkImages(
  snapshots: PageSnapshot[],
  signal?: AbortSignal,
  onChecked?: (checked: number, total: number) => void,
): Promise<AssetsResult> {
  const images = snapshots.flatMap((snapshot) => snapshot.images);
  const uniqueByUrl = [...new Map(images.map((image) => [image.url, image])).values()];
  const results: (BrokenImageResult | null)[] = new Array(uniqueByUrl.length);
  let cursor = 0;
  let checked = 0;

  async function worker() {
    while (cursor < uniqueByUrl.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await checkImage(uniqueByUrl[index], signal);
      checked += 1;
      onChecked?.(checked, uniqueByUrl.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, uniqueByUrl.length) }, () => worker()));

  return {
    imagesChecked: images.length,
    missingImages: results.filter((result): result is BrokenImageResult => result !== null),
    images,
  };
}
