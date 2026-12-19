import 'server-only';

import { HANOI_BOUNDS } from '@/domain/constants';

export interface GeocodeSearchResult {
  label: string;
  displayName: string;
  lat: number;
  lng: number;
}

export interface GeocodeReverseResult {
  label: string;
  displayName: string;
}

export class GeocodeUpstreamError extends Error {
  readonly status: 502 | 503;

  constructor(message: string, status: 502 | 503) {
    super(message);
    this.name = 'GeocodeUpstreamError';
    this.status = status;
  }
}

interface NominatimAddress {
  amenity?: string;
  building?: string;
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  quarter?: string;
  suburb?: string;
  city_district?: string;
  county?: string;
  city?: string;
  town?: string;
}

interface NominatimItem {
  name?: string;
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddress;
  error?: string;
}

const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmap.org';
const NOMINATIM_USER_AGENT = 'ParttimeJobsSV/1.0 (+https://parttime-jobs-sv.local)';
const FETCH_TIMEOUT_MS = 4_000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<GeocodeSearchResult[]>>();
const reverseCache = new Map<string, CacheEntry<GeocodeReverseResult | null>>();

export function clearGeocodeCacheForTests(): void {
  searchCache.clear();
  reverseCache.clear();
}

function getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCached<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value,
  });
}

function formatShortLabel(item: NominatimItem): string {
  const addr = item.address;
  const primaryCandidate =
    item.name?.trim() ||
    addr?.amenity?.trim() ||
    addr?.building?.trim() ||
    [addr?.house_number?.trim(), addr?.road?.trim()].filter(Boolean).join(' ').trim();

  const areaCandidate =
    addr?.suburb?.trim() ||
    addr?.quarter?.trim() ||
    addr?.neighbourhood?.trim() ||
    addr?.city_district?.trim() ||
    addr?.county?.trim() ||
    addr?.city?.trim() ||
    addr?.town?.trim();

  if (primaryCandidate && areaCandidate && primaryCandidate !== areaCandidate) {
    return `${primaryCandidate}, ${areaCandidate}`.slice(0, 160);
  }
  if (primaryCandidate) {
    return primaryCandidate.slice(0, 160);
  }
  if (areaCandidate) {
    return areaCandidate.slice(0, 160);
  }

  const displayParts = (item.display_name ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  return displayParts.slice(0, 2).join(', ').slice(0, 160);
}

async function fetchNominatimJson(url: string, externalSignal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'vi,en;q=0.8',
        'User-Agent': NOMINATIM_USER_AGENT,
      },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (response.status === 429 || response.status === 503 || response.status === 504) {
      throw new GeocodeUpstreamError(
        'Dịch vụ tìm địa chỉ đang quá tải. Bạn vẫn có thể chấm trực tiếp trên bản đồ.',
        503
      );
    }

    if (!response.ok) {
      throw new GeocodeUpstreamError(
        'Không thể tra cứu địa chỉ lúc này. Bạn vẫn có thể chấm trực tiếp trên bản đồ.',
        502
      );
    }

    try {
      return await response.json();
    } catch {
      throw new GeocodeUpstreamError(
        'Dữ liệu địa chỉ trả về không hợp lệ. Bạn vẫn có thể chấm trực tiếp trên bản đồ.',
        502
      );
    }
  } catch (error) {
    if (error instanceof GeocodeUpstreamError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new GeocodeUpstreamError(
        'Tra cứu địa chỉ quá thời gian chờ. Bạn vẫn có thể chấm trực tiếp trên bản đồ.',
        503
      );
    }
    throw new GeocodeUpstreamError(
      'Không thể kết nối dịch vụ tìm địa chỉ. Bạn vẫn có thể chấm trực tiếp trên bản đồ.',
      503
    );
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function searchNominatim(
  rawQuery: string,
  signal?: AbortSignal
): Promise<GeocodeSearchResult[]> {
  const query = rawQuery.trim();
  const cacheKey = query.toLowerCase();
  const cached = getCached(searchCache, cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    countrycodes: 'vn',
    limit: '5',
    addressdetails: '1',
    'accept-language': 'vi',
    viewbox: `${HANOI_BOUNDS.minLng},${HANOI_BOUNDS.maxLat},${HANOI_BOUNDS.maxLng},${HANOI_BOUNDS.minLat}`,
  });

  const payload = await fetchNominatimJson(
    `${NOMINATIM_BASE_URL}/search?${params.toString()}`,
    signal
  );
  if (!Array.isArray(payload)) {
    throw new GeocodeUpstreamError(
      'Dữ liệu tìm kiếm địa chỉ không hợp lệ. Bạn vẫn có thể chấm trực tiếp trên bản đồ.',
      502
    );
  }

  const results: GeocodeSearchResult[] = [];
  for (const rawItem of payload as NominatimItem[]) {
    const lat = Number(rawItem.lat);
    const lng = Number(rawItem.lon);
    if (
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180
    ) {
      continue;
    }
    const displayName = (rawItem.display_name ?? '').trim();
    const label = formatShortLabel(rawItem) || displayName.slice(0, 160);
    if (!label) {
      continue;
    }
    results.push({
      label,
      displayName: displayName || label,
      lat,
      lng,
    });
  }

  setCached(searchCache, cacheKey, results);
  return results;
}

export async function reverseNominatim(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<GeocodeReverseResult | null> {
  const roundedLat = Number(lat.toFixed(5));
  const roundedLng = Number(lng.toFixed(5));
  const cacheKey = `${roundedLat},${roundedLng}`;
  const cached = getCached(reverseCache, cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(roundedLat),
    lon: String(roundedLng),
    addressdetails: '1',
    'accept-language': 'vi',
  });

  const payload = await fetchNominatimJson(
    `${NOMINATIM_BASE_URL}/reverse?${params.toString()}`,
    signal
  );

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new GeocodeUpstreamError('Dữ liệu tra cứu địa chỉ không hợp lệ.', 502);
  }

  const item = payload as NominatimItem;
  if (item.error) {
    setCached(reverseCache, cacheKey, null);
    return null;
  }

  const displayName = (item.display_name ?? '').trim();
  const label = formatShortLabel(item) || displayName.slice(0, 160);
  const result = label ? { label, displayName: displayName || label } : null;

  setCached(reverseCache, cacheKey, result);
  return result;
}
