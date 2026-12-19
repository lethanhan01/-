import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { mockRequireAuth } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
}));

vi.mock('@/server/dal/auth', () => ({
  requireAuth: mockRequireAuth,
}));

import { UnauthorizedError } from '@/server/dal/errors';
import { clearGeocodeCacheForTests } from '@/server/geocode/nominatim';
import { GET } from './route';

const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('GET /api/geocode', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    clearGeocodeCacheForTests();
    mockRequireAuth.mockResolvedValue({ id: USER_ID });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns 401 when unauthenticated', async () => {
    mockRequireAuth.mockRejectedValue(new UnauthorizedError());

    const response = await GET(new NextRequest('http://localhost:3000/api/geocode?q=Bach+Khoa'));

    expect(response.status).toBe(401);
    expect(mockRequireAuth).toHaveBeenCalledWith({ mode: 'throw', verification: 'claims' });
  });

  it('returns 400 when query parameters are missing, malformed, or conflicting', async () => {
    const emptyRes = await GET(new NextRequest('http://localhost:3000/api/geocode'));
    expect(emptyRes.status).toBe(400);

    const shortRes = await GET(new NextRequest('http://localhost:3000/api/geocode?q=a'));
    expect(shortRes.status).toBe(400);

    const partialCoordRes = await GET(
      new NextRequest('http://localhost:3000/api/geocode?lat=21.0056')
    );
    expect(partialCoordRes.status).toBe(400);

    const bothRes = await GET(
      new NextRequest('http://localhost:3000/api/geocode?q=HUST&lat=21.0056&lng=105.8431')
    );
    expect(bothRes.status).toBe(400);
  });

  it('performs forward search via Nominatim, normalizes results, and caches repeat queries', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            name: 'Đại học Kinh tế Quốc dân',
            display_name:
              'Đại học Kinh tế Quốc dân, 207 Giải Phóng, Hai Bà Trưng, Hà Nội, Việt Nam',
            lat: '21.00012',
            lon: '105.84251',
            address: {
              amenity: 'Đại học Kinh tế Quốc dân',
              road: 'Giải Phóng',
              city_district: 'Hai Bà Trưng',
            },
          },
          {
            display_name: 'Invalid coord item',
            lat: 'not-a-number',
            lon: '105.84',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    global.fetch = mockFetch as unknown as typeof fetch;

    const first = await GET(
      new NextRequest('http://localhost:3000/api/geocode?q=Kinh+te+Quoc+dan')
    );
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toBe(
      'private, max-age=300, stale-while-revalidate=600'
    );
    await expect(first.json()).resolves.toEqual({
      results: [
        {
          label: 'Đại học Kinh tế Quốc dân, Hai Bà Trưng',
          displayName: 'Đại học Kinh tế Quốc dân, 207 Giải Phóng, Hai Bà Trưng, Hà Nội, Việt Nam',
          lat: 21.00012,
          lng: 105.84251,
        },
      ],
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('nominatim.openstreetmap.org/search');
    expect(calledUrl).toContain('countrycodes=vn');
    expect(calledUrl).toContain('viewbox=');
    expect((calledInit.headers as Record<string, string>)['User-Agent']).toMatch(/ParttimeJobsSV/i);

    const second = await GET(
      new NextRequest('http://localhost:3000/api/geocode?q=Kinh+te+Quoc+dan')
    );
    expect(second.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('performs reverse lookup and returns concise Vietnamese label with display_name fallback', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          display_name: '18 Tạ Quang Bửu, Bách Khoa, Hai Bà Trưng, Hà Nội, Việt Nam',
          address: {
            house_number: '18',
            road: 'Tạ Quang Bửu',
            suburb: 'Bách Khoa',
            city_district: 'Hai Bà Trưng',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    global.fetch = mockFetch as unknown as typeof fetch;

    const response = await GET(
      new NextRequest('http://localhost:3000/api/geocode?lat=21.0056&lng=105.8431')
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'private, max-age=300, stale-while-revalidate=600'
    );
    await expect(response.json()).resolves.toEqual({
      result: {
        label: '18 Tạ Quang Bửu, Bách Khoa',
        displayName: '18 Tạ Quang Bửu, Bách Khoa, Hai Bà Trưng, Hà Nội, Việt Nam',
      },
    });
  });

  it('returns clean 503/502 JSON error when Nominatim times out, rate-limits (429), or returns malformed payload', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('Too Many Requests', { status: 429 })
      ) as unknown as typeof fetch;
    const rateLimited = await GET(new NextRequest('http://localhost:3000/api/geocode?q=Cau+Giay'));
    expect(rateLimited.status).toBe(503);
    const rateLimitedBody = (await rateLimited.json()) as { error?: string };
    expect(rateLimitedBody.error).toBeTruthy();

    clearGeocodeCacheForTests();
    global.fetch = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Timeout', 'AbortError')) as unknown as typeof fetch;
    const timedOut = await GET(new NextRequest('http://localhost:3000/api/geocode?q=Hoan+Kiem'));
    expect(timedOut.status).toBe(503);

    clearGeocodeCacheForTests();
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('<html>bad gateway</html>', { status: 200 })
      ) as unknown as typeof fetch;
    const malformed = await GET(
      new NextRequest('http://localhost:3000/api/geocode?lat=21.01&lng=105.85')
    );
    expect(malformed.status).toBe(502);
  });
});
