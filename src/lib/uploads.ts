export type UploadBucket = 'evidence-images' | 'application-cvs';

export interface SignedUploadResult {
  path: string;
  publicUrl?: string;
}

interface SignUploadResponse {
  path?: string;
  signedUrl?: string;
  token?: string;
  publicUrl?: string;
  error?: string;
}

export async function uploadFileViaSignedUrl(
  file: File,
  bucket: UploadBucket
): Promise<SignedUploadResult> {
  const signRes = await fetch('/api/uploads/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      bucket,
      fileName: file.name,
      contentType: file.type,
      sizeBytes: file.size,
    }),
  });

  let payload: SignUploadResponse | null = null;
  try {
    payload = (await signRes.json()) as SignUploadResponse;
  } catch {
    payload = null;
  }

  if (!signRes.ok) {
    throw new Error(
      payload?.error ||
        'Không thể khởi tạo đường dẫn tải tệp lên. Vui lòng kiểm tra định dạng và dung lượng tệp.'
    );
  }

  if (!payload?.path || !payload?.signedUrl) {
    throw new Error('Phản hồi máy chủ khi tạo liên kết tải tệp không hợp lệ.');
  }

  const putRes = await fetch(payload.signedUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error('Không thể tải tệp lên kho lưu trữ. Vui lòng thử lại.');
  }

  return payload.publicUrl
    ? { path: payload.path, publicUrl: payload.publicUrl }
    : { path: payload.path };
}
