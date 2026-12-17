import 'server-only';

import { randomUUID } from 'node:crypto';
import {
  ALLOWED_CV_MIMES,
  ALLOWED_IMAGE_MIMES,
  MAX_CV_BYTES,
  MAX_IMAGE_BYTES,
} from '@/domain/constants';
import { createSupabaseAdminClient } from './admin';

export const STORAGE_BUCKETS = {
  evidenceImages: 'evidence-images',
  applicationCvs: 'application-cvs',
} as const;

export type StorageBucket = (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

export interface CreateSignedUploadTargetParams {
  userId: string;
  bucket: StorageBucket;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

export interface SignedUploadTarget {
  path: string;
  signedUrl: string;
  token: string;
  publicUrl?: string;
}

const SAFE_USER_ID_RE = /^[a-zA-Z0-9_-]+$/;
const SAFE_FILENAME_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;

const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
};

const ALLOWED_IMAGE_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIMES);
const ALLOWED_CV_MIME_SET = new Set<string>(ALLOWED_CV_MIMES);

export function buildUserStoragePath(userId: string, mimeType: string): string;
export function buildUserStoragePath(
  userId: string,
  originalFileName: string,
  mimeType: string
): string;
export function buildUserStoragePath(
  userId: string,
  mimeTypeOrOriginalFileName: string,
  maybeMimeType?: string
): string {
  if (!SAFE_USER_ID_RE.test(userId)) {
    throw new Error('Invalid userId for storage path.');
  }

  const mimeType = maybeMimeType ?? mimeTypeOrOriginalFileName;
  const extension = MIME_TO_EXTENSION[mimeType];
  if (!extension) {
    throw new Error(`Unsupported MIME type for storage upload: ${mimeType}`);
  }

  return `${userId}/${randomUUID()}.${extension}`;
}

export function assertOwnedStoragePath(userId: string, storagePath: string): void {
  if (!SAFE_USER_ID_RE.test(userId)) {
    throw new Error('Invalid userId for storage ownership assertion.');
  }

  if (
    !storagePath ||
    storagePath.startsWith('/') ||
    storagePath.includes('..') ||
    storagePath.includes('\\')
  ) {
    throw new Error('Invalid storage path.');
  }

  const expectedPrefix = `${userId}/`;
  if (!storagePath.startsWith(expectedPrefix)) {
    throw new Error('Storage path does not belong to the authenticated user.');
  }

  const segment = storagePath.slice(expectedPrefix.length);
  if (!segment || segment === '.' || !SAFE_FILENAME_SEGMENT_RE.test(segment)) {
    throw new Error('Invalid storage path filename segment.');
  }
}

function validateBucketUploadConstraints(
  bucket: StorageBucket,
  mimeType: string,
  sizeBytes: number
): void {
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) {
    throw new Error('File size must be a positive integer.');
  }

  if (bucket === STORAGE_BUCKETS.evidenceImages) {
    if (!ALLOWED_IMAGE_MIME_SET.has(mimeType)) {
      throw new Error(`Unsupported image MIME type: ${mimeType}`);
    }
    if (sizeBytes > MAX_IMAGE_BYTES) {
      throw new Error(`Image size exceeds maximum allowed (${MAX_IMAGE_BYTES} bytes).`);
    }
    return;
  }

  if (bucket === STORAGE_BUCKETS.applicationCvs) {
    if (!ALLOWED_CV_MIME_SET.has(mimeType)) {
      throw new Error(`Unsupported CV MIME type: ${mimeType}`);
    }
    if (sizeBytes > MAX_CV_BYTES) {
      throw new Error(`CV size exceeds maximum allowed (${MAX_CV_BYTES} bytes).`);
    }
    return;
  }

  throw new Error(`Unsupported storage bucket: ${String(bucket)}`);
}

export async function createSignedUploadTarget(
  params: CreateSignedUploadTargetParams
): Promise<SignedUploadTarget> {
  validateBucketUploadConstraints(params.bucket, params.mimeType, params.sizeBytes);

  const objectPath = buildUserStoragePath(params.userId, params.fileName, params.mimeType);
  assertOwnedStoragePath(params.userId, objectPath);

  const admin = createSupabaseAdminClient();
  const storageBucket = admin.storage.from(params.bucket);
  const { data, error } = await storageBucket.createSignedUploadUrl(objectPath);

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create signed upload URL.');
  }

  const finalPath = data.path || objectPath;
  const result: SignedUploadTarget = {
    path: finalPath,
    signedUrl: data.signedUrl,
    token: data.token,
  };

  if (params.bucket === STORAGE_BUCKETS.evidenceImages) {
    const { data: publicData } = storageBucket.getPublicUrl(finalPath);
    result.publicUrl = publicData.publicUrl;
  }

  return result;
}

export function resolvePublicEvidenceUrl(storagePath: string): string {
  if (
    !storagePath ||
    storagePath.startsWith('/') ||
    storagePath.includes('..') ||
    storagePath.includes('\\')
  ) {
    throw new Error('Invalid evidence image storage path.');
  }

  const slashIndex = storagePath.indexOf('/');
  if (slashIndex <= 0 || slashIndex !== storagePath.lastIndexOf('/')) {
    throw new Error('Invalid evidence image storage path structure.');
  }

  const ownerSegment = storagePath.slice(0, slashIndex);
  assertOwnedStoragePath(ownerSegment, storagePath);

  const admin = createSupabaseAdminClient();
  const { data } = admin.storage.from(STORAGE_BUCKETS.evidenceImages).getPublicUrl(storagePath);

  return data.publicUrl;
}

export async function createSignedCvDownloadUrl(
  storagePath: string,
  expiresInSeconds = 60
): Promise<string> {
  if (
    !storagePath ||
    storagePath.startsWith('/') ||
    storagePath.includes('..') ||
    storagePath.includes('\\')
  ) {
    throw new Error('Invalid CV storage path.');
  }

  const slashIndex = storagePath.indexOf('/');
  if (slashIndex <= 0 || slashIndex !== storagePath.lastIndexOf('/')) {
    throw new Error('Invalid CV storage path structure.');
  }

  const ownerSegment = storagePath.slice(0, slashIndex);
  assertOwnedStoragePath(ownerSegment, storagePath);

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage
    .from(STORAGE_BUCKETS.applicationCvs)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Failed to create signed CV download URL.');
  }

  return data.signedUrl;
}
