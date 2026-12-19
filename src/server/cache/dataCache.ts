import 'server-only';

import { revalidateTag, unstable_cache } from 'next/cache';

export const CACHE_TAGS = {
  ANCHOR_ZONES: 'anchor-zones',
  COMPANIES_DIRECTORY: 'companies-directory',
} as const;

export function createCachedLoader<Args extends unknown[], Result>(
  loader: (...args: Args) => Promise<Result>,
  keyParts: string[],
  options: { tags: string[]; revalidate: number }
): (...args: Args) => Promise<Result> {
  if (process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)) {
    return loader;
  }

  const cached = unstable_cache(loader, keyParts, options);
  return async (...args: Args): Promise<Result> => {
    try {
      return await cached(...args);
    } catch {
      return loader(...args);
    }
  };
}

export function invalidateCacheTag(tag: string): void {
  try {
    revalidateTag(tag, 'max');
  } catch {
    // Ignore when invoked outside Next.js server request context (e.g., unit tests)
  }
}
