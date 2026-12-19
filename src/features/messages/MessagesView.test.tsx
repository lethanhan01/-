import { act, fireEvent, render, screen, userEvent, waitFor } from '@test-utils';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MantineProvider } from '@mantine/core';
import { Notifications, notifications } from '@mantine/notifications';
import type {
  ChatMessage,
  ChatThread,
  CommunityPost,
  Company,
  StudentProfile,
} from '@/domain/types';

const TEST_UNIVERSITY = 'Đại học Bách khoa Hà Nội';
import { cssVariablesResolver, theme } from '@/theme';

const mockRouter = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
}));

const mockSendMessageAction = vi.hoisted(() => vi.fn());
const mockMarkThreadReadAction = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

vi.mock('@/server/actions/messages', () => ({
  sendMessageAction: mockSendMessageAction,
  markThreadReadAction: mockMarkThreadReadAction,
}));

import { MessagesView } from './MessagesView';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const PEER_1_ID = '22222222-2222-4222-8222-222222222221';
const PEER_2_ID = '22222222-2222-4222-8222-222222222222';
const THREAD_1_ID = '33333333-3333-4333-8333-333333333331';
const THREAD_2_ID = '33333333-3333-4333-8333-333333333332';
const COMPANY_1_ID = '44444444-4444-4444-8444-444444444441';
const JOB_1_ID = '55555555-5555-4555-8555-555555555551';
const POST_1_ID = '66666666-6666-4666-8666-666666666661';
const MSG_1_ID = '77777777-7777-4777-8777-777777777771';
const MSG_2_ID = '77777777-7777-4777-8777-777777777772';
const MSG_3_ID = '77777777-7777-4777-8777-777777777773';
const MSG_4_ID = '77777777-7777-4777-8777-777777777774';
const MSG_5_ID = '77777777-7777-4777-8777-777777777775';

const SAMPLE_PROFILE: StudentProfile = {
  id: USER_ID,
  fullName: 'Nguyễn Minh Anh',
  university: TEST_UNIVERSITY,
  major: 'Khoa học Máy tính',
  yearLabel: 'Năm 3',
  phone: '0912345678',
  email: 'minhanh@sis.hust.edu.vn',
  skills: ['Giao tiếp tốt', 'Tiếng Anh cơ bản'],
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
    trustScore: 4.7,
    reviewCount: 5,
    mapVerified: true,
    businessLicenseCode: '0101234567',
    businessLicenseVerified: true,
    warningFlag: null,
    photos: [],
  },
];

const SAMPLE_POSTS: CommunityPost[] = [
  {
    id: POST_1_ID,
    type: 'review',
    companyId: COMPANY_1_ID,
    authorId: PEER_1_ID,
    authorName: 'Trần Gia Bảo',
    authorUniversity: TEST_UNIVERSITY,
    verifiedWorker: true,
    interviewedOnly: false,
    title: 'Review 3 tháng tại Highlands Tạ Quang Bửu',
    content: 'Môi trường thân thiện.',
    evidenceImages: [],
    helpfulCount: 10,
    createdAt: '2026-04-06T08:00:00.000Z',
    comments: [],
  },
];

const SAMPLE_THREADS: ChatThread[] = [
  {
    id: THREAD_1_ID,
    peerId: PEER_1_ID,
    peerName: 'Trần Gia Bảo',
    peerRoleLabel: 'Năm 4 • Khoa học Máy tính',
    peerHasReviewed: true,
    contextPostId: POST_1_ID,
    contextCompanyId: COMPANY_1_ID,
    unreadCount: 0,
    messages: [
      {
        id: MSG_1_ID,
        sender: 'peer',
        senderId: PEER_1_ID,
        text: 'Chào bạn, quán làm ca tối ổn lắm nhé.',
        sentAt: '2026-04-07T08:00:00.000Z',
      },
    ],
  },
  {
    id: THREAD_2_ID,
    peerId: PEER_2_ID,
    peerName: 'Nguyễn Ngọc Linh',
    peerRoleLabel: 'Năm 2 • Kỹ thuật Phần mềm',
    peerHasReviewed: false,
    unreadCount: 2,
    messages: [
      {
        id: MSG_2_ID,
        sender: 'peer',
        senderId: PEER_2_ID,
        text: 'Bạn có đi làm ca cuối tuần không?',
        sentAt: '2026-04-07T09:00:00.000Z',
      },
    ],
  },
];

describe('MessagesView (MH-05)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifications.clean();
    mockMarkThreadReadAction.mockResolvedValue({ ok: true, data: undefined });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('switches threads with aria-current, marks unread thread read, and sends text + profile card', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ messages: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    const sentTextMsg: ChatMessage = {
      id: MSG_3_ID,
      sender: 'me',
      senderId: USER_ID,
      text: 'Ca tối có hỗ trợ gửi xe không bạn?',
      sentAt: '2026-04-07T09:05:00.000Z',
    };
    const sentCardMsg: ChatMessage = {
      id: MSG_4_ID,
      sender: 'me',
      senderId: USER_ID,
      text: '',
      sentAt: '2026-04-07T09:06:00.000Z',
      profileCard: {
        fullName: SAMPLE_PROFILE.fullName,
        university: SAMPLE_PROFILE.university,
        major: SAMPLE_PROFILE.major,
        yearLabel: SAMPLE_PROFILE.yearLabel,
        skills: SAMPLE_PROFILE.skills,
        reputationPoints: SAMPLE_PROFILE.reputationPoints,
      },
    };

    mockSendMessageAction
      .mockResolvedValueOnce({ ok: true, data: sentTextMsg })
      .mockResolvedValueOnce({ ok: true, data: sentCardMsg });

    render(
      <>
        <Notifications />
        <MessagesView
          profile={SAMPLE_PROFILE}
          initialThreads={SAMPLE_THREADS}
          companies={SAMPLE_COMPANIES}
          posts={SAMPLE_POSTS}
          contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
        />
      </>
    );

    expect(screen.getByRole('link', { name: /Xem công ty/i })).toHaveAttribute(
      'href',
      `/jobs/${JOB_1_ID}`
    );

    const firstThreadBtn = screen.getByRole('button', { name: /Trần Gia Bảo/i });
    const secondThreadBtn = screen.getByRole('button', { name: /Nguyễn Ngọc Linh/i });

    expect(firstThreadBtn).toHaveAttribute('aria-current', 'true');
    expect(secondThreadBtn).not.toHaveAttribute('aria-current', 'true');
    expect(mockMarkThreadReadAction).not.toHaveBeenCalled();

    // Switch to unread thread 2
    await user.click(secondThreadBtn);

    expect(secondThreadBtn).toHaveAttribute('aria-current', 'true');
    expect(firstThreadBtn).not.toHaveAttribute('aria-current', 'true');
    expect(window.location.pathname + window.location.search).toBe(
      `/messages?threadId=${THREAD_2_ID}`
    );
    expect(mockRouter.replace).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(mockMarkThreadReadAction).toHaveBeenCalledWith(THREAD_2_ID);
    });

    // Send text message
    await user.type(
      screen.getByPlaceholderText(/Nhập tin nhắn\.\.\./i),
      'Ca tối có hỗ trợ gửi xe không bạn?'
    );
    await user.click(screen.getByRole('button', { name: /Gửi tin nhắn/i }));

    await waitFor(() => {
      expect(mockSendMessageAction).toHaveBeenCalledWith({
        threadId: THREAD_2_ID,
        text: 'Ca tối có hỗ trợ gửi xe không bạn?',
        includeProfileCard: false,
      });
    });
    expect(await screen.findAllByText('Ca tối có hỗ trợ gửi xe không bạn?')).toHaveLength(2);

    // Send profile card
    await user.click(screen.getByRole('button', { name: /^Gửi thẻ hồ sơ$/i }));

    await waitFor(() => {
      expect(mockSendMessageAction).toHaveBeenCalledWith({
        threadId: THREAD_2_ID,
        text: '',
        includeProfileCard: true,
      });
    });
    expect(await screen.findByText(/Thẻ hồ sơ: Nguyễn Minh Anh/i)).toBeInTheDocument();
  });

  it('polls GET /api/messages/[threadId]?after=... when visible, deduplicates messages, and pauses when hidden', async () => {
    vi.useFakeTimers();

    const polledMessage: ChatMessage = {
      id: MSG_5_ID,
      sender: 'peer',
      senderId: PEER_1_ID,
      text: 'Quán có trợ cấp gửi xe 100k/tháng nhé!',
      sentAt: '2026-04-07T08:05:00.000Z',
    };

    const fetchMock = vi.fn().mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          // Return both an existing message (duplicate) and a new message
          messages: [SAMPLE_THREADS[0].messages[0], polledMessage],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <>
        <Notifications />
        <MessagesView
          profile={SAMPLE_PROFILE}
          initialThreads={SAMPLE_THREADS}
          companies={SAMPLE_COMPANIES}
          posts={SAMPLE_POSTS}
          contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
          initialThreadId={THREAD_1_ID}
        />
      </>
    );

    // Advance 4000ms while visible -> triggers poll with ?after=
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/messages/${THREAD_1_ID}?after=${encodeURIComponent('2026-04-07T08:00:00.000Z')}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    // New message rendered and duplicate NOT duplicated (appears once in thread list preview + once in bubble = 2 total, original MSG_1_ID only appears once in bubble)
    expect(screen.getAllByText('Quán có trợ cấp gửi xe 100k/tháng nhé!')).toHaveLength(2);
    expect(screen.getAllByText('Chào bạn, quán làm ca tối ổn lắm nhé.')).toHaveLength(1);
    expect(mockMarkThreadReadAction).toHaveBeenCalledTimes(1);
    expect(mockMarkThreadReadAction).toHaveBeenCalledWith(THREAD_1_ID);

    // Second poll returning only already-known duplicate IDs must NOT re-trigger markThreadReadAction or duplicate bubbles
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('Quán có trợ cấp gửi xe 100k/tháng nhé!')).toHaveLength(2);
    expect(mockMarkThreadReadAction).toHaveBeenCalledTimes(1);

    // Pause when tab is hidden
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('backs off idle polling from 4s to 8s after 3 empty polls and polls immediately when tab becomes visible again', async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn().mockImplementation(async () => {
        return new Response(JSON.stringify({ messages: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      render(
        <>
          <Notifications />
          <MessagesView
            profile={SAMPLE_PROFILE}
            initialThreads={SAMPLE_THREADS}
            companies={SAMPLE_COMPANIES}
            posts={SAMPLE_POSTS}
            contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
            initialThreadId={THREAD_1_ID}
          />
        </>
      );

      // 3 empty polls at 4000ms each
      for (let i = 1; i <= 3; i += 1) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(4000);
        });
        expect(fetchMock).toHaveBeenCalledTimes(i);
      }

      // Backed off to 8000ms: after 4000ms no 4th poll yet, after another 4000ms -> 4th poll fires
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(3);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
      expect(fetchMock).toHaveBeenCalledTimes(4);

      // Hide then restore tab visibility -> immediate catch-up poll
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(fetchMock).toHaveBeenCalledTimes(5);
    } finally {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      vi.useRealTimers();
    }
  });

  it('hydrates thread timestamps without mismatch when client clock crosses midnight relative to server initialTodayDateStr', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T23:59:55+07:00'));

    const midnightThreads: ChatThread[] = [
      {
        ...SAMPLE_THREADS[0],
        messages: [
          {
            ...SAMPLE_THREADS[0].messages[0],
            sentAt: '2026-12-17T15:30:00.000Z',
          },
        ],
      },
    ];

    const element = (
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
        <MessagesView
          profile={SAMPLE_PROFILE}
          initialThreads={midnightThreads}
          companies={SAMPLE_COMPANIES}
          posts={SAMPLE_POSTS}
          contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
          initialThreadId={THREAD_1_ID}
          initialTodayDateStr="17/12/2026"
        />
      </MantineProvider>
    );

    const serverHtml = renderToString(element);
    expect(serverHtml).toContain('22:30');

    vi.setSystemTime(new Date('2026-12-18T00:00:05+07:00'));

    const container = document.createElement('div');
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    const onRecoverableError = vi.fn();
    let root: Root | null = null;

    try {
      await act(async () => {
        root = hydrateRoot(container, element, { onRecoverableError });
      });

      expect(onRecoverableError).not.toHaveBeenCalled();
    } finally {
      if (root) {
        await act(async () => {
          root?.unmount();
        });
      }
      container.remove();
      vi.useRealTimers();
    }
  });

  it('formats messages from prior days as DD/MM and today messages as HH:mm using initialTodayDateStr', () => {
    const datedThreads: ChatThread[] = [
      {
        ...SAMPLE_THREADS[0],
        messages: [
          {
            ...SAMPLE_THREADS[0].messages[0],
            sentAt: '2026-12-17T15:30:00.000Z',
          },
        ],
      },
      {
        ...SAMPLE_THREADS[1],
        messages: [
          {
            ...SAMPLE_THREADS[1].messages[0],
            sentAt: '2026-12-16T08:00:00.000Z',
          },
        ],
      },
    ];

    render(
      <MessagesView
        profile={SAMPLE_PROFILE}
        initialThreads={datedThreads}
        companies={SAMPLE_COMPANIES}
        posts={SAMPLE_POSTS}
        contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
        initialTodayDateStr="17/12/2026"
      />
    );

    expect(screen.getAllByText('22:30').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('16/12')).toBeInTheDocument();
  });

  it('displays Chưa có đánh giá in context banner when company has 0 reviews', () => {
    const unreviewedCompany: Company = {
      ...SAMPLE_COMPANIES[0],
      trustScore: 0,
      reviewCount: 0,
    };

    render(
      <MessagesView
        profile={SAMPLE_PROFILE}
        initialThreads={SAMPLE_THREADS}
        companies={[unreviewedCompany]}
        posts={SAMPLE_POSTS}
        contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
        initialTodayDateStr="17/12/2026"
      />
    );

    expect(screen.getByText(`${unreviewedCompany.name} • Chưa có đánh giá`)).toBeInTheDocument();
    expect(screen.queryByText(/0\.0 ★/)).not.toBeInTheDocument();
  });

  it('supports optimistic consecutive sends where the 1st fails and the 2nd succeeds, with retry and remove', async () => {
    const user = userEvent.setup();

    let resolveFirst!: (val: { ok: false; error: string }) => void;
    let resolveSecond!: (val: { ok: true; data: ChatMessage }) => void;

    mockSendMessageAction
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve as typeof resolveFirst;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve as typeof resolveSecond;
          })
      );

    render(
      <>
        <Notifications />
        <MessagesView
          profile={SAMPLE_PROFILE}
          initialThreads={SAMPLE_THREADS}
          companies={SAMPLE_COMPANIES}
          posts={SAMPLE_POSTS}
          contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
          initialThreadId={THREAD_1_ID}
        />
      </>
    );

    const input = screen.getByPlaceholderText(/Nhập tin nhắn\.\.\./i);
    const sendBtn = screen.getByRole('button', { name: /Gửi tin nhắn/i });

    // Send 1st message -> appears immediately with sending state, input remains enabled
    await user.type(input, 'Tin nhắn thứ nhất');
    await user.click(sendBtn);
    expect(input).not.toBeDisabled();
    expect(sendBtn).not.toBeDisabled();
    expect(screen.getAllByText('Tin nhắn thứ nhất')).toHaveLength(2);

    // Send 2nd message immediately while 1st is still in-flight
    await user.type(input, 'Tin nhắn thứ hai');
    await user.click(sendBtn);
    expect(screen.getAllByText('Tin nhắn thứ hai').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Đang gửi...')).toHaveLength(2);

    // 1st fails, 2nd succeeds
    await act(async () => {
      resolveFirst({ ok: false, error: 'Mất kết nối tạm thời' });
      resolveSecond({
        ok: true,
        data: {
          id: MSG_5_ID,
          sender: 'me',
          senderId: SAMPLE_PROFILE.id,
          text: 'Tin nhắn thứ hai',
          sentAt: '2026-04-07T08:10:00.000Z',
        },
      });
    });

    // 1st shows error + Retry + Remove, 2nd is settled, draft is NOT overwritten
    expect(screen.getAllByText('Mất kết nối tạm thời').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
    expect(input).toHaveValue('');

    // Retry 1st message -> succeeds
    mockSendMessageAction.mockResolvedValueOnce({
      ok: true,
      data: {
        id: '66666666-6666-4666-8666-666666666666',
        sender: 'me',
        senderId: SAMPLE_PROFILE.id,
        text: 'Tin nhắn thứ nhất',
        sentAt: '2026-04-07T08:11:00.000Z',
      },
    });
    await user.click(screen.getByRole('button', { name: /Thử lại/i }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Thử lại/i })).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('Tin nhắn thứ nhất').length).toBeGreaterThanOrEqual(1);
  });

  it('keeps server afterCursor when optimistic temp message exists and reconciles duplicate from pollMessages', async () => {
    vi.useFakeTimers();

    let resolveSend!: (val: { ok: true; data: ChatMessage }) => void;
    mockSendMessageAction.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSend = resolve as typeof resolveSend;
        })
    );

    const serverConfirmedMsg: ChatMessage = {
      id: MSG_5_ID,
      sender: 'me',
      senderId: SAMPLE_PROFILE.id,
      text: 'Tin nhắn lạc quan',
      sentAt: '2026-04-07T08:06:00.000Z',
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ messages: [serverConfirmedMsg] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <>
        <Notifications />
        <MessagesView
          profile={SAMPLE_PROFILE}
          initialThreads={SAMPLE_THREADS}
          companies={SAMPLE_COMPANIES}
          posts={SAMPLE_POSTS}
          contextJobIdByCompanyId={{ [COMPANY_1_ID]: JOB_1_ID }}
          initialThreadId={THREAD_1_ID}
        />
      </>
    );

    const input = screen.getByPlaceholderText(/Nhập tin nhắn\.\.\./i);
    fireEvent.change(input, { target: { value: 'Tin nhắn lạc quan' } });
    fireEvent.click(screen.getByRole('button', { name: /Gửi tin nhắn/i }));

    // Poll runs BEFORE sendMessageAction resolves -> afterCursor must still be server's 08:00:00.000Z
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/messages/${THREAD_1_ID}?after=${encodeURIComponent('2026-04-07T08:00:00.000Z')}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    // Server message arrived via poll -> temp message replaced, no duplicate bubble
    expect(screen.getAllByText('Tin nhắn lạc quan')).toHaveLength(2); // 1 in thread preview + 1 bubble

    // Now sendMessageAction resolves -> still no duplicate
    await act(async () => {
      resolveSend({ ok: true, data: serverConfirmedMsg });
    });
    expect(screen.getAllByText('Tin nhắn lạc quan')).toHaveLength(2);
  });
});
