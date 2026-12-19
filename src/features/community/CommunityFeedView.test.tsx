import { render, screen, userEvent, waitFor, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Notifications, notifications } from '@mantine/notifications';
import type { CommunityPost, Company, StudentAnchorZone, StudentProfile } from '@/domain/types';

const TEST_UNIVERSITY = 'Đại học Bách khoa Hà Nội';
const SAMPLE_ANCHOR_ZONES: StudentAnchorZone[] = [
  { id: 'zone-bach-khoa-hn', label: 'Đại học Bách khoa Hà Nội', lat: 21.0056, lng: 105.8431 },
];

const mockRouter = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
}));

const mockToggleHelpfulAction = vi.hoisted(() => vi.fn());
const mockAddCommentAction = vi.hoisted(() => vi.fn());
const mockCreatePostAction = vi.hoisted(() => vi.fn());
const mockOpenOrCreateThreadAction = vi.hoisted(() => vi.fn());
const mockShareTrustedJobAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

vi.mock('@/server/actions/community', () => ({
  toggleHelpfulAction: mockToggleHelpfulAction,
  addCommentAction: mockAddCommentAction,
  createPostAction: mockCreatePostAction,
}));

vi.mock('@/server/actions/messages', () => ({
  openOrCreateThreadAction: mockOpenOrCreateThreadAction,
}));

vi.mock('@/server/actions/jobs', () => ({
  shareTrustedJobAction: mockShareTrustedJobAction,
}));

import { CommunityFeedView } from './CommunityFeedView';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const PEER_1_ID = '22222222-2222-4222-8222-222222222221';
const PEER_2_ID = '22222222-2222-4222-8222-222222222222';
const COMPANY_1_ID = '33333333-3333-4333-8333-333333333331';
const COMPANY_2_ID = '33333333-3333-4333-8333-333333333332';
const JOB_1_ID = '44444444-4444-4444-8444-444444444441';
const POST_REVIEW_ID = '55555555-5555-4555-8555-555555555551';
const POST_QUESTION_ID = '55555555-5555-4555-8555-555555555552';
const POST_WARNING_ID = '55555555-5555-4555-8555-555555555553';
const THREAD_NEW_ID = '66666666-6666-4666-8666-666666666661';

const SAMPLE_PROFILE: StudentProfile = {
  id: USER_ID,
  fullName: 'Nguyễn Minh Anh',
  university: TEST_UNIVERSITY,
  major: 'Khoa học Máy tính',
  yearLabel: 'Năm 3',
  phone: '0912345678',
  email: 'minhanh@sis.hust.edu.vn',
  skills: ['Giao tiếp tốt'],
  bio: 'Sinh viên năm 3',
  reputationPoints: 60,
  verifiedStudent: true,
  anchorPoint: {
    label: 'Đại học Bách khoa Hà Nội',
    lat: 21.0056,
    lng: 105.8431,
  },
  scheduleSetupCompleted: true,
};

const SAMPLE_COMPANIES: Company[] = [
  {
    id: COMPANY_1_ID,
    name: 'Highlands Coffee Tạ Quang Bửu',
    category: 'F&B - Cà phê',
    address: '15 Tạ Quang Bửu, Hai Bà Trưng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.0049,
    lng: 105.8467,
    trustScore: 4.6,
    reviewCount: 4,
    mapVerified: true,
    businessLicenseCode: '0101234567',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
  {
    id: COMPANY_2_ID,
    name: 'Trung tâm Ánh Dương',
    category: 'Bán hàng',
    address: '102 Giải Phóng, Hà Nội',
    district: 'Hai Bà Trưng',
    lat: 21.002,
    lng: 105.841,
    trustScore: 1.5,
    reviewCount: 2,
    mapVerified: false,
    businessLicenseCode: null,
    businessLicenseVerified: false,
    warningFlag: 'Bị phản ánh thu phí đồng phục trước khi nhận việc',
    photos: [],
  },
];

const SAMPLE_POSTS: CommunityPost[] = [
  {
    id: POST_REVIEW_ID,
    type: 'review',
    companyId: COMPANY_1_ID,
    authorId: PEER_1_ID,
    authorName: 'Trần Gia Bảo',
    authorUniversity: TEST_UNIVERSITY,
    authorReputationPoints: 185,
    verifiedWorker: true,
    interviewedOnly: false,
    title: 'Review 3 tháng pha chế tại Highlands Tạ Quang Bửu',
    content: 'Lương chuyển khoản đúng ngày 5, quản lý hỗ trợ đổi ca mùa thi.',
    criteriaRatings: {
      salaryTransparency: 5,
      environment: 5,
      scheduleFlexibility: 4,
      benefits: 4,
      jobQuality: 5,
    },
    evidenceImages: ['https://example.com/ev-1.jpg'],
    helpfulCount: 12,
    helpfulByMe: false,
    createdAt: '2026-04-06T08:00:00.000Z',
    comments: [],
  },
  {
    id: POST_QUESTION_ID,
    type: 'question',
    companyId: COMPANY_1_ID,
    authorId: USER_ID,
    authorName: SAMPLE_PROFILE.fullName,
    authorUniversity: SAMPLE_PROFILE.university,
    authorReputationPoints: SAMPLE_PROFILE.reputationPoints,
    verifiedWorker: false,
    interviewedOnly: false,
    title: 'Hỏi kinh nghiệm đi làm ca tối quanh khu Bách Khoa',
    content: 'Ca tối 18h-22h có kịp về ký túc xá trước giờ đóng cổng không mọi người?',
    evidenceImages: [],
    helpfulCount: 3,
    helpfulByMe: false,
    createdAt: '2026-04-07T09:00:00.000Z',
    comments: [],
  },
  {
    id: POST_WARNING_ID,
    type: 'warning',
    companyId: COMPANY_2_ID,
    authorId: PEER_2_ID,
    authorName: 'Lê Thu Hà',
    authorUniversity: TEST_UNIVERSITY,
    authorReputationPoints: 90,
    verifiedWorker: false,
    interviewedOnly: true,
    title: 'Cảnh báo thu phí đặt cọc tại Ánh Dương',
    content: 'Đến phỏng vấn bị yêu cầu đóng 400k phí đồng phục trước khi ký hợp đồng.',
    evidenceImages: [],
    helpfulCount: 25,
    helpfulByMe: true,
    createdAt: '2026-04-05T10:00:00.000Z',
    comments: [],
  },
];

describe('CommunityFeedView (MH-04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifications.clean();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders review, question, and warning posts and filters by questions, warnings, and search', async () => {
    const user = userEvent.setup();

    render(
      <>
        <Notifications />
        <CommunityFeedView
          profile={SAMPLE_PROFILE}
          initialPosts={SAMPLE_POSTS}
          companies={SAMPLE_COMPANIES}
          anchorZones={SAMPLE_ANCHOR_ZONES}
          jobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
        />
      </>
    );

    // All 3 post types are visible by default (question is RESTORED!)
    expect(
      screen.getByText('Review 3 tháng pha chế tại Highlands Tạ Quang Bửu')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Hỏi kinh nghiệm đi làm ca tối quanh khu Bách Khoa')
    ).toBeInTheDocument();
    expect(screen.getByText('Cảnh báo thu phí đặt cọc tại Ánh Dương')).toBeInTheDocument();
    expect(screen.getByText('Hỏi đáp kinh nghiệm')).toBeInTheDocument();
    expect(screen.getByText('Cảnh báo lừa đảo')).toBeInTheDocument();
    expect(screen.getByText('Đánh giá xác thực')).toBeInTheDocument();

    // Filter by Hỏi đáp (questions)
    const filterSelect = screen.getByRole('combobox', { name: /Lọc và sắp xếp/i });
    await user.click(filterSelect);
    await user.click(screen.getByRole('option', { name: /Hỏi đáp/i }));

    expect(
      screen.getByText('Hỏi kinh nghiệm đi làm ca tối quanh khu Bách Khoa')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Review 3 tháng pha chế tại Highlands Tạ Quang Bửu')
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Cảnh báo thu phí đặt cọc tại Ánh Dương')).not.toBeInTheDocument();

    // Filter by warnings
    await user.click(filterSelect);
    await user.click(screen.getByRole('option', { name: /Chỉ hiện cảnh báo \/ phốt/i }));

    expect(screen.getByText('Cảnh báo thu phí đặt cọc tại Ánh Dương')).toBeInTheDocument();
    expect(
      screen.queryByText('Hỏi kinh nghiệm đi làm ca tối quanh khu Bách Khoa')
    ).not.toBeInTheDocument();

    // Reset to newest + search
    await user.click(filterSelect);
    await user.click(screen.getByRole('option', { name: /Mới nhất/i }));

    const searchInput = screen.getByPlaceholderText(/Tìm theo nội dung, tên công ty/i);
    await user.type(searchInput, 'Ánh Dương');

    await waitFor(() => {
      expect(screen.getByText('Cảnh báo thu phí đặt cọc tại Ánh Dương')).toBeInTheDocument();
      expect(
        screen.queryByText('Review 3 tháng pha chế tại Highlands Tạ Quang Bửu')
      ).not.toBeInTheDocument();
    });
  }, 15000);

  it('opens 3-mode PostComposerModal, toggles helpful, adds comment, and messages author', async () => {
    const user = userEvent.setup();
    mockToggleHelpfulAction.mockResolvedValue({
      ok: true,
      data: { helpfulByMe: true, helpfulCount: 4 },
    });
    mockAddCommentAction.mockResolvedValue({
      ok: true,
      data: { commentId: '77777777-7777-4777-8777-777777777777' },
    });
    mockOpenOrCreateThreadAction.mockResolvedValue({
      ok: true,
      data: { threadId: THREAD_NEW_ID },
    });

    render(
      <>
        <Notifications />
        <CommunityFeedView
          profile={SAMPLE_PROFILE}
          initialPosts={SAMPLE_POSTS}
          companies={SAMPLE_COMPANIES}
          anchorZones={SAMPLE_ANCHOR_ZONES}
          jobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
        />
      </>
    );

    // Open 3-mode PostComposerModal
    await user.click(screen.getByRole('button', { name: /Đăng bài/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Đánh giá công ty')).toBeInTheDocument();
    expect(within(dialog).getByText('Hỏi đáp / Cảnh báo')).toBeInTheDocument();
    expect(within(dialog).getByText('Chia sẻ tin uy tín')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /^Đóng$/i }));

    // Toggle helpful on first post (sorted newest -> POST_QUESTION_ID is first)
    const helpfulButtons = screen.getAllByRole('button', { name: /Hữu ích/i });
    await user.click(helpfulButtons[0]);

    await waitFor(() => {
      expect(mockToggleHelpfulAction).toHaveBeenCalledWith(POST_QUESTION_ID);
    });
    expect(helpfulButtons[0]).toHaveTextContent('Hữu ích (4)');

    // Add comment on first post
    const commentInputs = screen.getAllByPlaceholderText(/Viết bình luận hoặc câu hỏi của bạn/i);
    await user.type(commentInputs[0], 'Ký túc xá đóng cửa 23h nên kịp nhé!');
    const sendButtons = screen.getAllByRole('button', { name: /^Gửi$/i });
    await user.click(sendButtons[0]);

    await waitFor(() => {
      expect(mockAddCommentAction).toHaveBeenCalledWith({
        postId: POST_QUESTION_ID,
        content: 'Ký túc xá đóng cửa 23h nên kịp nhé!',
      });
    });
    expect(await screen.findByText('Ký túc xá đóng cửa 23h nên kịp nhé!')).toBeInTheDocument();
    expect(mockRouter.refresh).not.toHaveBeenCalled();

    // Only non-self posts have Nhắn tin button (2 out of 3 posts)
    const messageButtons = screen.getAllByRole('button', { name: /^Nhắn tin$/i });
    expect(messageButtons).toHaveLength(2);

    await user.click(messageButtons[0]);

    await waitFor(() => {
      expect(mockOpenOrCreateThreadAction).toHaveBeenCalledWith({
        peerId: PEER_1_ID,
        contextPostId: POST_REVIEW_ID,
        contextCompanyId: COMPANY_1_ID,
      });
    });
    expect(mockRouter.push).toHaveBeenCalledWith(`/messages?threadId=${THREAD_NEW_ID}`);
  }, 15000);

  it('loads more posts via GET /api/community when initialHasMore is true and refetches on sort change', async () => {
    const user = userEvent.setup();
    const extraPost: CommunityPost = {
      ...SAMPLE_POSTS[0],
      id: '55555555-5555-4555-8555-555555555599',
      title: 'Bài viết trang 2 từ server',
      createdAt: '2026-04-01T08:00:00.000Z',
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            posts: [extraPost, SAMPLE_POSTS[0]],
            hasMore: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            posts: [SAMPLE_POSTS[1]],
            hasMore: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <>
        <Notifications />
        <CommunityFeedView
          profile={SAMPLE_PROFILE}
          initialPosts={SAMPLE_POSTS}
          initialHasMore
          companies={SAMPLE_COMPANIES}
          anchorZones={SAMPLE_ANCHOR_ZONES}
          jobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
        />
      </>
    );

    const loadMoreBtn = screen.getByRole('button', { name: /Tải thêm bài viết/i });
    await user.click(loadMoreBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/community?'),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('offset=3');
    expect(await screen.findByText('Bài viết trang 2 từ server')).toBeInTheDocument();
    // Deduplicated: SAMPLE_POSTS[0] still renders only once
    expect(screen.getAllByText('Review 3 tháng pha chế tại Highlands Tạ Quang Bửu')).toHaveLength(
      1
    );
    expect(screen.queryByRole('button', { name: /Tải thêm bài viết/i })).not.toBeInTheDocument();

    // Changing sort when dataset was paginated fetches from server at offset=0
    const filterSelect = screen.getByRole('combobox', { name: /Lọc và sắp xếp/i });
    await user.click(filterSelect);
    await user.click(screen.getByRole('option', { name: /Hỏi đáp/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('sort=questions');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('offset=0');
  });
});
