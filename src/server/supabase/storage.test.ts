import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mockCreateSignedUploadUrl = vi.fn();
const mockGetPublicUrl = vi.fn();
const mockCreateSignedUrl = vi.fn();
const mockFrom = vi.fn(() => ({
  createSignedUploadUrl: mockCreateSignedUploadUrl,
  getPublicUrl: mockGetPublicUrl,
  createSignedUrl: mockCreateSignedUrl,
}));

vi.mock('./admin', () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    storage: {
      from: mockFrom,
    },
  })),
}));

import {
  STORAGE_BUCKETS,
  assertOwnedStoragePath,
  buildUserStoragePath,
  createSignedCvDownloadUrl,
  createSignedUploadTarget,
  resolvePublicEvidenceUrl,
} from './storage';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const FILE_UUID = '22222222-2222-4222-8222-222222222222';
const UUID_SEGMENT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[a-z0-9]+$/;

describe('src/server/supabase/storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('assertOwnedStoragePath', () => {
    it('passes for a valid owned path <uid>/<uuid>.png', () => {
      expect(() => assertOwnedStoragePath(USER_ID, `${USER_ID}/${FILE_UUID}.png`)).not.toThrow();
    });

    it('rejects parent traversal ../other/a.png', () => {
      expect(() => assertOwnedStoragePath(USER_ID, '../other/a.png')).toThrow();
    });

    it('rejects another user prefix other/a.png', () => {
      expect(() => assertOwnedStoragePath(USER_ID, 'other/a.png')).toThrow();
    });

    it('rejects nested traversal <uid>/../other/a.png', () => {
      expect(() => assertOwnedStoragePath(USER_ID, `${USER_ID}/../other/a.png`)).toThrow();
    });

    it('rejects empty string', () => {
      expect(() => assertOwnedStoragePath(USER_ID, '')).toThrow();
    });

    it('rejects leading slash', () => {
      expect(() => assertOwnedStoragePath(USER_ID, `/${USER_ID}/${FILE_UUID}.png`)).toThrow();
    });

    it('rejects Windows backslash path separators', () => {
      expect(() => assertOwnedStoragePath(USER_ID, `${USER_ID}\\${FILE_UUID}.png`)).toThrow();
      expect(() => assertOwnedStoragePath(USER_ID, `${USER_ID}/..\\other\\a.png`)).toThrow();
    });

    it('rejects nested subdirectories under owned user prefix', () => {
      expect(() => assertOwnedStoragePath(USER_ID, `${USER_ID}/nested/${FILE_UUID}.png`)).toThrow();
    });
  });

  describe('buildUserStoragePath', () => {
    it('outputs <uid>/<uuid>.<ext> matching MIME type when called with (userId, mimeType)', () => {
      const pngPath = buildUserStoragePath(USER_ID, 'image/png');
      const pdfPath = buildUserStoragePath(USER_ID, 'application/pdf');
      const docxPath = buildUserStoragePath(
        USER_ID,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );

      expect(pngPath.startsWith(`${USER_ID}/`)).toBe(true);
      expect(pngPath.slice(USER_ID.length + 1)).toMatch(UUID_SEGMENT_RE);
      expect(pngPath.endsWith('.png')).toBe(true);

      expect(pdfPath.startsWith(`${USER_ID}/`)).toBe(true);
      expect(pdfPath.endsWith('.pdf')).toBe(true);

      expect(docxPath.startsWith(`${USER_ID}/`)).toBe(true);
      expect(docxPath.endsWith('.docx')).toBe(true);
    });

    it('ignores raw filename traversal payloads and derives extension strictly from MIME type', () => {
      const path = buildUserStoragePath(USER_ID, '../../etc/passwd\\..\\evil.exe', 'image/webp');

      expect(path.startsWith(`${USER_ID}/`)).toBe(true);
      expect(path).not.toContain('..');
      expect(path).not.toContain('\\');
      expect(path).not.toContain('passwd');
      expect(path).not.toContain('.exe');
      expect(path.endsWith('.webp')).toBe(true);
      expect(() => assertOwnedStoragePath(USER_ID, path)).not.toThrow();
    });

    it('throws for unsupported MIME types', () => {
      expect(() => buildUserStoragePath(USER_ID, 'application/x-msdownload')).toThrow();
    });
  });

  describe('createSignedUploadTarget', () => {
    it('returns signed upload target with publicUrl for evidence-images', async () => {
      mockCreateSignedUploadUrl.mockImplementation(async (path: string) => ({
        data: {
          path,
          signedUrl: `https://example.supabase.co/storage/v1/upload/sign/evidence-images/${path}`,
          token: 'upload-token-123',
        },
        error: null,
      }));
      mockGetPublicUrl.mockImplementation((path: string) => ({
        data: {
          publicUrl: `https://example.supabase.co/storage/v1/object/public/evidence-images/${path}`,
        },
      }));

      const target = await createSignedUploadTarget({
        userId: USER_ID,
        bucket: STORAGE_BUCKETS.evidenceImages,
        mimeType: 'image/png',
        sizeBytes: 1024,
        fileName: '../../../hack.png',
      });

      expect(mockFrom).toHaveBeenCalledWith('evidence-images');
      expect(target.path.startsWith(`${USER_ID}/`)).toBe(true);
      expect(target.path.endsWith('.png')).toBe(true);
      expect(target.token).toBe('upload-token-123');
      expect(target.signedUrl).toContain(target.path);
      expect(target.publicUrl).toContain(target.path);
    });

    it('omits publicUrl for private application-cvs bucket', async () => {
      mockCreateSignedUploadUrl.mockImplementation(async (path: string) => ({
        data: {
          path,
          signedUrl: `https://example.supabase.co/storage/v1/upload/sign/application-cvs/${path}`,
          token: 'cv-token-456',
        },
        error: null,
      }));

      const target = await createSignedUploadTarget({
        userId: USER_ID,
        bucket: STORAGE_BUCKETS.applicationCvs,
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        fileName: 'resume.pdf',
      });

      expect(mockFrom).toHaveBeenCalledWith('application-cvs');
      expect(target.path.startsWith(`${USER_ID}/`)).toBe(true);
      expect(target.path.endsWith('.pdf')).toBe(true);
      expect(target.publicUrl).toBeUndefined();
      expect(mockGetPublicUrl).not.toHaveBeenCalled();
    });
  });

  describe('createSignedCvDownloadUrl', () => {
    it('creates a short-lived signed URL for a valid CV path', async () => {
      const storagePath = `${USER_ID}/${FILE_UUID}.pdf`;
      mockCreateSignedUrl.mockResolvedValue({
        data: { signedUrl: 'https://example.supabase.co/signed-cv-download' },
        error: null,
      });

      const signedUrl = await createSignedCvDownloadUrl(storagePath, 60);

      expect(mockFrom).toHaveBeenCalledWith('application-cvs');
      expect(mockCreateSignedUrl).toHaveBeenCalledWith(storagePath, 60);
      expect(signedUrl).toBe('https://example.supabase.co/signed-cv-download');
    });

    it('rejects path traversal in storagePath', async () => {
      await expect(createSignedCvDownloadUrl('../secret/cv.pdf', 60)).rejects.toThrow();
    });
  });

  describe('resolvePublicEvidenceUrl', () => {
    it('resolves public URL for a valid evidence storage path', () => {
      const storagePath = `${USER_ID}/${FILE_UUID}.png`;
      mockGetPublicUrl.mockReturnValue({
        data: {
          publicUrl: `https://example.supabase.co/storage/v1/object/public/evidence-images/${storagePath}`,
        },
      });

      const url = resolvePublicEvidenceUrl(storagePath);

      expect(mockFrom).toHaveBeenCalledWith('evidence-images');
      expect(mockGetPublicUrl).toHaveBeenCalledWith(storagePath);
      expect(url).toBe(
        `https://example.supabase.co/storage/v1/object/public/evidence-images/${storagePath}`
      );
    });

    it('rejects traversal paths in resolvePublicEvidenceUrl', () => {
      expect(() => resolvePublicEvidenceUrl('../other/a.png')).toThrow();
      expect(() => resolvePublicEvidenceUrl(`${USER_ID}/nested/a.png`)).toThrow();
    });
  });
});
