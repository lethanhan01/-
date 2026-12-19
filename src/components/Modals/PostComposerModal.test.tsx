import { fireEvent, render, screen, userEvent, waitFor } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Notifications } from '@mantine/notifications';
import type { Company, StudentAnchorZone } from '@/domain/types';

const mockRouter = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
}));

const mockCreatePostAction = vi.hoisted(() => vi.fn());
const mockShareTrustedJobAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

vi.mock('@/server/actions/community', () => ({
  createPostAction: mockCreatePostAction,
}));

vi.mock('@/server/actions/jobs', () => ({
  shareTrustedJobAction: mockShareTrustedJobAction,
}));

import { PostComposerModal, type ComposerMode } from './PostComposerModal';

const COMPANY_1_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_2_ID = '22222222-2222-4222-8222-222222222222';

const SAMPLE_COMPANIES: Company[] = [
  {
    id: COMPANY_1_ID,
    name: 'Highlands Coffee Tạ Quang Bửu',
    category: 'F&B - Cà phê',
    address: '15 Tạ Quang Bửu, Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0049,
    lng: 105.8467,
    trustScore: 4.7,
    reviewCount: 18,
    mapVerified: true,
    businessLicenseCode: '0101234567',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    id: COMPANY_2_ID,
    name: 'Circle K Giải Phóng',
    category: 'Cửa hàng tiện lợi',
    address: '89 Giải Phóng, Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0021,
    lng: 105.8412,
    trustScore: 4.4,
    reviewCount: 12,
    mapVerified: true,
    businessLicenseCode: '0109876543',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
];

const SAMPLE_ANCHOR_ZONES: StudentAnchorZone[] = [
  { id: 'zone-bach-khoa-hn', label: 'Đại học Bách khoa Hà Nội', lat: 21.0056, lng: 105.8431 },
  { id: 'zone-cau-giay-hn', label: 'Xuân Thủy - Cầu Giấy', lat: 21.0368, lng: 105.7825 },
];

function renderModal(props?: {
  initialMode?: ComposerMode;
  prefillCompanyId?: string;
  anchorZones?: StudentAnchorZone[];
  onClose?: () => void;
  onCreated?: () => void;
}) {
  const onClose = props?.onClose ?? vi.fn();
  const onCreated = props?.onCreated ?? vi.fn();

  const view = render(
    <>
      <Notifications />
      <PostComposerModal
        opened
        onClose={onClose}
        companies={SAMPLE_COMPANIES}
        anchorZones={props?.anchorZones ?? SAMPLE_ANCHOR_ZONES}
        prefillCompanyId={props?.prefillCompanyId}
        initialMode={props?.initialMode}
        onCreated={onCreated}
      />
    </>
  );

  return { ...view, onClose, onCreated };
}

describe('PostComposerModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreatePostAction.mockResolvedValue({ ok: true, data: { postId: 'post-123' } });
    mockShareTrustedJobAction.mockResolvedValue({
      ok: true,
      data: { jobId: 'job-123', companyId: COMPANY_1_ID },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders all 3 modes in SegmentedControl and switches between forms', async () => {
    const user = userEvent.setup();
    renderModal();

    expect(screen.getByText('Đánh giá công ty')).toBeInTheDocument();
    expect(screen.getByText('Hỏi đáp / Cảnh báo')).toBeInTheDocument();
    expect(screen.getByText('Chia sẻ tin uy tín')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đăng đánh giá' })).toBeInTheDocument();

    await user.click(screen.getByText('Hỏi đáp / Cảnh báo'));
    expect(screen.getByRole('button', { name: 'Đăng lên bảng tin' })).toBeInTheDocument();

    await user.click(screen.getByText('Chia sẻ tin uy tín'));
    expect(screen.getByRole('button', { name: /Chia sẻ lên Bản đồ/i })).toBeInTheDocument();
  });

  it('validates all 5 required star ratings and uploads evidence via 2-step signed URL on Review submit', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/uploads/sign') {
        return new Response(
          JSON.stringify({
            path: 'user-1/evidence-001.png',
            signedUrl: 'https://storage.supabase.co/upload/signed/evidence-001.png',
            token: 'tok-1',
            publicUrl: 'https://storage.supabase.co/public/evidence-images/user-1/evidence-001.png',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://storage.supabase.co/upload/signed/evidence-001.png') {
        return new Response(null, { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { onClose, onCreated } = renderModal({ prefillCompanyId: COMPANY_1_ID });

    fireEvent.change(screen.getByLabelText(/Tiêu đề/i), {
      target: { value: 'Trải nghiệm 3 tháng làm ca tối rất minh bạch' },
    });
    fireEvent.change(screen.getByLabelText(/Nội dung đánh giá/i), {
      target: {
        value: 'Quản lý hỗ trợ đổi ca mùa thi, lương trả đúng ngày mùng 5 hàng tháng.',
      },
    });

    // Submitting without 5 star ratings must fail client-side validation
    await user.click(screen.getByRole('button', { name: 'Đăng đánh giá' }));
    expect(mockCreatePostAction).not.toHaveBeenCalled();
    expect(screen.getAllByText('Vui lòng chọn từ 1 đến 5 sao').length).toBeGreaterThanOrEqual(1);

    // Upload 1 evidence image via Dropzone input
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();
    const file = new File(['fake-png-bytes'], 'bang-luong.png', { type: 'image/png' });
    await user.upload(fileInput!, file);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/uploads/sign',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            bucket: 'evidence-images',
            fileName: 'bang-luong.png',
            contentType: 'image/png',
            sizeBytes: file.size,
          }),
        })
      );
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        'https://storage.supabase.co/upload/signed/evidence-001.png',
        expect.objectContaining({
          method: 'PUT',
          headers: { 'Content-Type': 'image/png' },
          body: file,
        })
      );
    });

    expect(await screen.findByText('1/3 ảnh')).toBeInTheDocument();

    // Select all 5 star criteria ratings via Mantine Rating's label elements
    const dialog = screen.getByRole('dialog');
    const selectStar = async (label: string, star: number) => {
      const radio = screen.getByRole('radio', { name: `${label}: ${star} sao` });
      const starLabel = dialog.querySelector(`label[for="${radio.id}"]`);
      if (!starLabel) {
        throw new Error(`Missing label for ${label}: ${star}`);
      }
      await user.click(starLabel);
    };

    await selectStar('Minh bạch lương', 5);
    await selectStar('Môi trường', 4);
    await selectStar('Linh hoạt lịch', 5);
    await selectStar('Chế độ & Đãi ngộ', 4);
    await selectStar('Chất lượng công việc', 5);

    await user.click(screen.getByRole('button', { name: 'Đăng đánh giá' }));

    await waitFor(() => {
      expect(mockCreatePostAction).toHaveBeenCalledWith({
        type: 'review',
        companyId: COMPANY_1_ID,
        title: 'Trải nghiệm 3 tháng làm ca tối rất minh bạch',
        content: 'Quản lý hỗ trợ đổi ca mùa thi, lương trả đúng ngày mùng 5 hàng tháng.',
        verifiedWorker: true,
        interviewedOnly: false,
        criteriaRatings: {
          salaryTransparency: 5,
          environment: 4,
          scheduleFlexibility: 5,
          benefits: 4,
          jobQuality: 5,
        },
        evidenceImages: ['user-1/evidence-001.png'],
      });
    });

    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  });

  it('uploads multiple evidence images in parallel and revokes fallback blob URLs on remove/unmount', async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:evidence-1')
      .mockReturnValueOnce('blob:evidence-2');
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const signResolvers: Array<(response: Response) => void> = [];
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/uploads/sign') {
        return new Promise<Response>((resolve) => {
          signResolvers.push(resolve);
        });
      }
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = renderModal({ prefillCompanyId: COMPANY_1_ID });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).not.toBeNull();

    const file1 = new File(['png-1'], 'ev-1.png', { type: 'image/png' });
    const file2 = new File(['png-2'], 'ev-2.png', { type: 'image/png' });
    const uploadPromise = user.upload(fileInput!, [file1, file2]);

    // Both sign requests must start concurrently before either resolves
    await waitFor(() => {
      expect(signResolvers).toHaveLength(2);
    });

    signResolvers[0]?.(
      new Response(
        JSON.stringify({
          path: 'user-1/ev-1.png',
          signedUrl: 'https://storage.supabase.co/upload/signed/ev-1.png',
          token: 'tok-1',
          publicUrl: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    signResolvers[1]?.(
      new Response(
        JSON.stringify({
          path: 'user-1/ev-2.png',
          signedUrl: 'https://storage.supabase.co/upload/signed/ev-2.png',
          token: 'tok-2',
          publicUrl: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await uploadPromise;
    expect(await screen.findByText('2/3 ảnh')).toBeInTheDocument();
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: 'Xóa ảnh minh chứng 1' }));
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:evidence-1');

    unmount();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:evidence-2');

    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it('submits Q&A post via createPostAction with type question', async () => {
    const user = userEvent.setup();
    const { onClose, onCreated } = renderModal({ initialMode: 'qa' });

    await user.type(
      screen.getByLabelText(/Tiêu đề/i),
      'Làm ca tối quanh khu Bách Khoa có an toàn không?'
    );
    await user.type(
      screen.getByLabelText(/Nội dung chi tiết/i),
      'Mình muốn hỏi kinh nghiệm các bạn làm ca tối tới 22h quanh Tạ Quang Bửu.'
    );

    await user.click(screen.getByRole('button', { name: 'Đăng lên bảng tin' }));

    await waitFor(() => {
      expect(mockCreatePostAction).toHaveBeenCalledWith({
        type: 'question',
        companyId: undefined,
        title: 'Làm ca tối quanh khu Bách Khoa có an toàn không?',
        content: 'Mình muốn hỏi kinh nghiệm các bạn làm ca tối tới 22h quanh Tạ Quang Bửu.',
        evidenceImages: [],
      });
    });

    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  });

  it('submits Share Trusted Job form via shareTrustedJobAction without hardcoded pre-fills or coordinate offsets', async () => {
    const user = userEvent.setup();
    const { onClose, onCreated } = renderModal({
      initialMode: 'share',
      prefillCompanyId: COMPANY_1_ID,
    });

    const wageInput = screen.getByLabelText(/Mức lương \/ giờ/i) as HTMLInputElement;
    expect(wageInput.value).toBe('');

    await user.type(screen.getByLabelText(/Vị trí tuyển dụng/i), 'Phục vụ ca tối cuối tuần');
    await user.type(wageInput, '32000');
    await user.click(screen.getByRole('combobox', { name: /Khung ca làm tuyển dụng/i }));
    await user.click(screen.getByRole('option', { name: /Ca Tối/i }));
    await user.type(
      screen.getByLabelText(/Mô tả công việc & điều kiện minh bạch/i),
      'Không thu phí cọc, không giữ CCCD, lương chuyển khoản đúng hẹn.'
    );

    await user.click(screen.getByRole('button', { name: /Chia sẻ lên Bản đồ/i }));

    await waitFor(() => {
      expect(mockShareTrustedJobAction).toHaveBeenCalledWith(
        expect.objectContaining({
          companyId: COMPANY_1_ID,
          address: SAMPLE_COMPANIES[0].address,
          district: SAMPLE_COMPANIES[0].district,
          lat: SAMPLE_COMPANIES[0].lat,
          lng: SAMPLE_COMPANIES[0].lng,
          title: 'Phục vụ ca tối cuối tuần',
          hourlyWageVnd: 32000,
          shiftPeriods: ['evening'],
          description: 'Không thu phí cọc, không giữ CCCD, lương chuyển khoản đúng hẹn.',
        })
      );
    });

    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  });

  it('uses exact DB anchor zone coordinates for new company and warns when DB anchorZones is empty', async () => {
    const user = userEvent.setup();
    const { unmount } = renderModal({
      initialMode: 'share',
      anchorZones: SAMPLE_ANCHOR_ZONES,
    });

    await user.type(screen.getByLabelText(/Tên cơ sở mới/i), 'Quán Cà Phê Mới');
    await user.type(screen.getByLabelText(/Địa chỉ cụ thể/i), '18 Tạ Quang Bửu');
    await user.type(screen.getByLabelText(/Vị trí tuyển dụng/i), 'Barista bán thời gian');
    await user.type(screen.getByLabelText(/Mức lương \/ giờ/i), '30000');
    await user.click(screen.getByRole('combobox', { name: /Khung ca làm tuyển dụng/i }));
    await user.click(screen.getByRole('option', { name: /Ca Sáng/i }));
    await user.type(
      screen.getByLabelText(/Mô tả công việc & điều kiện minh bạch/i),
      'Không thu phí đặt cọc, trả lương chuyển khoản đúng hạn.'
    );

    await user.click(screen.getByRole('button', { name: /Chia sẻ lên Bản đồ/i }));

    await waitFor(() => {
      expect(mockShareTrustedJobAction).toHaveBeenCalledWith(
        expect.objectContaining({
          newCompanyName: 'Quán Cà Phê Mới',
          zoneId: SAMPLE_ANCHOR_ZONES[0].id,
          lat: SAMPLE_ANCHOR_ZONES[0].lat,
          lng: SAMPLE_ANCHOR_ZONES[0].lng,
        })
      );
    });

    unmount();

    renderModal({
      initialMode: 'share',
      anchorZones: [],
    });

    expect(
      screen.getByText(/Chưa có dữ liệu Khu vực bản đồ trong cơ sở dữ liệu/i)
    ).toBeInTheDocument();
  });
});
