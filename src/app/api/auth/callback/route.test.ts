import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HUST_UNIVERSITY_NAME } from '@/domain/constants';

vi.mock('server-only', () => ({}));

const mockExchangeCodeForSession = vi.fn();
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
    },
  })),
}));

const mockGetOrCreateProfile = vi.fn();
vi.mock('@/server/dal/auth', () => ({
  getOrCreateProfile: (...args: unknown[]) => mockGetOrCreateProfile(...args),
}));

import { GET } from './route';

describe('GET /api/auth/callback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects to /login?error=auth_callback_failed when code is missing', async () => {
    const request = new NextRequest('http://localhost:3000/api/auth/callback');
    const response = await GET(request);

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/login?error=auth_callback_failed'
    );
  });

  it('delegates profile creation to getOrCreateProfile and redirects to /schedule/setup when incomplete', async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      data: {
        user: {
          id: '11111111-1111-4111-8111-111111111111',
          email: 'minhanh@hust.edu.vn',
          email_confirmed_at: '2026-04-15T10:00:00Z',
          user_metadata: {
            full_name: 'Nguyễn Minh Anh',
            major: 'Khoa học máy tính',
            year_label: 'Năm 3',
            phone: '0912345678',
          },
        },
      },
      error: null,
    });
    mockGetOrCreateProfile.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      fullName: 'Nguyễn Minh Anh',
      university: HUST_UNIVERSITY_NAME,
      major: 'Khoa học máy tính',
      yearLabel: 'Năm 3',
      phone: '0912345678',
      email: 'minhanh@hust.edu.vn',
      skills: [],
      bio: '',
      reputationPoints: 0,
      verifiedStudent: true,
      anchorZoneId: 'zone-bach-khoa-hn',
      scheduleSetupCompleted: false,
    });

    const request = new NextRequest(
      'http://localhost:3000/api/auth/callback?code=valid-code&next=%2Fcommunity'
    );
    const response = await GET(request);

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/schedule/setup');
    expect(mockGetOrCreateProfile).toHaveBeenCalledWith({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'minhanh@hust.edu.vn',
      emailConfirmedAt: '2026-04-15T10:00:00Z',
      userMetadata: {
        full_name: 'Nguyễn Minh Anh',
        major: 'Khoa học máy tính',
        year_label: 'Năm 3',
        phone: '0912345678',
      },
    });
  });

  it('redirects to safe next path when scheduleSetupCompleted is true and blocks open redirects', async () => {
    mockExchangeCodeForSession.mockResolvedValue({
      data: {
        user: {
          id: '11111111-1111-4111-8111-111111111111',
          email: 'student@gmail.com',
          email_confirmed_at: '2026-04-15T10:00:00Z',
          user_metadata: {},
        },
      },
      error: null,
    });
    mockGetOrCreateProfile.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      fullName: 'Student',
      university: HUST_UNIVERSITY_NAME,
      major: 'CNTT',
      yearLabel: 'Năm 2',
      phone: '',
      email: 'student@gmail.com',
      skills: [],
      bio: '',
      reputationPoints: 0,
      verifiedStudent: false,
      anchorZoneId: 'zone-bach-khoa-hn',
      scheduleSetupCompleted: true,
    });

    const safeReq = new NextRequest(
      'http://localhost:3000/api/auth/callback?code=valid-code&next=%2Fcommunity%3Ftab%3Dreview'
    );
    const safeRes = await GET(safeReq);
    expect(safeRes.headers.get('location')).toBe('http://localhost:3000/community?tab=review');

    const evilReq = new NextRequest(
      'http://localhost:3000/api/auth/callback?code=valid-code&next=//evil.com/phish'
    );
    const evilRes = await GET(evilReq);
    expect(evilRes.headers.get('location')).toBe('http://localhost:3000/');
  });
});
