import { type NextRequest, NextResponse } from 'next/server';
import { geocodeQuerySchema } from '@/domain/schemas';
import { requireAuth } from '@/server/dal/auth';
import { UnauthorizedError } from '@/server/dal/errors';
import {
  GeocodeUpstreamError,
  reverseNominatim,
  searchNominatim,
} from '@/server/geocode/nominatim';

function getOptionalSearchParam(searchParams: URLSearchParams, key: string): string | undefined {
  const value = searchParams.get(key);
  if (value === null || value.trim() === '') {
    return undefined;
  }
  return value;
}

export async function GET(request: NextRequest) {
  try {
    await requireAuth({ mode: 'throw', verification: 'claims' });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }

  const searchParams = request.nextUrl.searchParams;
  const parsed = geocodeQuerySchema.safeParse({
    q: getOptionalSearchParam(searchParams, 'q'),
    lat: getOptionalSearchParam(searchParams, 'lat'),
    lng: getOptionalSearchParam(searchParams, 'lng'),
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Tham số tra cứu địa chỉ không hợp lệ.',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  try {
    const headers = {
      'Cache-Control': 'private, max-age=300, stale-while-revalidate=600',
    };
    if (parsed.data.q !== undefined) {
      const results = await searchNominatim(parsed.data.q, request.signal);
      return NextResponse.json({ results }, { status: 200, headers });
    }

    const result = await reverseNominatim(parsed.data.lat!, parsed.data.lng!, request.signal);
    return NextResponse.json({ result }, { status: 200, headers });
  } catch (error) {
    if (error instanceof GeocodeUpstreamError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: 'Không thể tra cứu địa chỉ lúc này. Bạn vẫn có thể chấm trực tiếp trên bản đồ.' },
      { status: 503 }
    );
  }
}
