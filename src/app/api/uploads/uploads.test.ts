import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  mockGetUser,
  mockCreateSignedUploadTarget,
  mockCreateSignedCvDownloadUrl,
  mockAssertOwnedStoragePath,
  mockLimit,
  mockSelect,
} = vi.hoisted(() => {
  const getUser = vi.fn();
  const createSignedUploadTarget = vi.fn();
  const createSignedCvDownloadUrl = vi.fn();
  const assertOwnedStoragePath = vi.fn();
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  return {
    mockGetUser: getUser,
    mockCreateSignedUploadTarget: createSignedUploadTarget,
    mockCreateSignedCvDownloadUrl: createSignedCvDownloadUrl,
    mockAssertOwnedStoragePath: assertOwnedStoragePath,
    mockLimit: limit,
    mockSelect: select,
  };
});

vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/server/supabase/storage', () => ({
  STORAGE_BUCKETS: {
    evidenceImages: 'evidence-images',
    applicationCvs: 'application-cvs',
  },
  createSignedUploadTarget: mockCreateSignedUploadTarget,
  createSignedCvDownloadUrl: mockCreateSignedCvDownloadUrl,
  assertOwnedStoragePath: mockAssertOwnedStoragePath,
}));

vi.mock('@/server/db', () => ({
  getDb: vi.fn(() => ({
    select: mockSelect,
  })),
}));

import { GET as getCvUrl } from './cv-url/route';
import { POST as signUpload } from './sign/route';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const APPLICATION_ID = '33333333-3333-4333-8333-333333333333';

describe('Upload Route Handlers (/api/uploads/*)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/uploads/sign', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

      const request = new NextRequest('http://localhost:3000/api/uploads/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'evidence-images',
          fileName: 'photo.png',
          contentType: 'image/png',
          sizeBytes: 1024,
        }),
      });

      const response = await signUpload(request);
      expect(response.status).toBe(401);
    });

    it('returns 400 for invalid MIME type', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });

      const request = new NextRequest('http://localhost:3000/api/uploads/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'evidence-images',
          fileName: 'malware.exe',
          contentType: 'application/x-msdownload',
          sizeBytes: 1024,
        }),
      });

      const response = await signUpload(request);
      expect(response.status).toBe(400);
    });

    it('returns 400 for evidence image larger than 5MB', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });

      const request = new NextRequest('http://localhost:3000/api/uploads/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'evidence-images',
          fileName: 'huge.png',
          contentType: 'image/png',
          sizeBytes: 5 * 1024 * 1024 + 1,
        }),
      });

      const response = await signUpload(request);
      expect(response.status).toBe(400);
    });

    it('returns 400 for CV file larger than 10MB', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });

      const request = new NextRequest('http://localhost:3000/api/uploads/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'application-cvs',
          fileName: 'huge-cv.pdf',
          contentType: 'application/pdf',
          sizeBytes: 10 * 1024 * 1024 + 1,
        }),
      });

      const response = await signUpload(request);
      expect(response.status).toBe(400);
    });

    it('returns 200 with { path, signedUrl, token, publicUrl } for valid evidence image', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });
      mockCreateSignedUploadTarget.mockResolvedValue({
        path: `${OWNER_ID}/abcd.png`,
        signedUrl: 'https://example.supabase.co/signed-upload',
        token: 'tok-img',
        publicUrl: `https://example.supabase.co/public/evidence-images/${OWNER_ID}/abcd.png`,
      });

      const request = new NextRequest('http://localhost:3000/api/uploads/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'evidence-images',
          fileName: 'receipt.png',
          contentType: 'image/png',
          sizeBytes: 2048,
        }),
      });

      const response = await signUpload(request);
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        path: `${OWNER_ID}/abcd.png`,
        signedUrl: 'https://example.supabase.co/signed-upload',
        token: 'tok-img',
        publicUrl: `https://example.supabase.co/public/evidence-images/${OWNER_ID}/abcd.png`,
      });
    });

    it('returns 200 without publicUrl for private CV upload', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });
      mockCreateSignedUploadTarget.mockResolvedValue({
        path: `${OWNER_ID}/cv-123.pdf`,
        signedUrl: 'https://example.supabase.co/signed-cv-upload',
        token: 'tok-cv',
      });

      const request = new NextRequest('http://localhost:3000/api/uploads/sign', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bucket: 'application-cvs',
          fileName: 'my-cv.pdf',
          contentType: 'application/pdf',
          sizeBytes: 4096,
        }),
      });

      const response = await signUpload(request);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toEqual({
        path: `${OWNER_ID}/cv-123.pdf`,
        signedUrl: 'https://example.supabase.co/signed-cv-upload',
        token: 'tok-cv',
      });
      expect(body.publicUrl).toBeUndefined();
    });
  });

  describe('GET /api/uploads/cv-url', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

      const request = new NextRequest(
        `http://localhost:3000/api/uploads/cv-url?applicationId=${APPLICATION_ID}`
      );
      const response = await getCvUrl(request);

      expect(response.status).toBe(401);
    });

    it('returns 400 when applicationId is malformed', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });

      const request = new NextRequest(
        'http://localhost:3000/api/uploads/cv-url?applicationId=not-a-uuid'
      );
      const response = await getCvUrl(request);

      expect(response.status).toBe(400);
    });

    it('returns 403 when applicantId does not match authenticated user', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OTHER_USER_ID } }, error: null });
      mockLimit.mockResolvedValue([
        {
          id: APPLICATION_ID,
          applicantId: OWNER_ID,
          attachmentPath: `${OWNER_ID}/cv.pdf`,
          attachmentName: 'cv.pdf',
        },
      ]);

      const request = new NextRequest(
        `http://localhost:3000/api/uploads/cv-url?applicationId=${APPLICATION_ID}`
      );
      const response = await getCvUrl(request);

      expect(response.status).toBe(403);
      expect(mockCreateSignedCvDownloadUrl).not.toHaveBeenCalled();
    });

    it('returns 200 with signedUrl and fileName when owner matches', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });
      mockLimit.mockResolvedValue([
        {
          id: APPLICATION_ID,
          applicantId: OWNER_ID,
          attachmentPath: `${OWNER_ID}/cv.pdf`,
          attachmentName: 'MinhAnh_CV.pdf',
        },
      ]);
      mockCreateSignedCvDownloadUrl.mockResolvedValue(
        'https://example.supabase.co/storage/v1/object/sign/application-cvs/signed'
      );

      const request = new NextRequest(
        `http://localhost:3000/api/uploads/cv-url?applicationId=${APPLICATION_ID}`
      );
      const response = await getCvUrl(request);

      expect(response.status).toBe(200);
      expect(mockAssertOwnedStoragePath).toHaveBeenCalledWith(OWNER_ID, `${OWNER_ID}/cv.pdf`);
      expect(mockCreateSignedCvDownloadUrl).toHaveBeenCalledWith(`${OWNER_ID}/cv.pdf`, 60);
      await expect(response.json()).resolves.toEqual({
        signedUrl: 'https://example.supabase.co/storage/v1/object/sign/application-cvs/signed',
        fileName: 'MinhAnh_CV.pdf',
      });
    });
  });
});
