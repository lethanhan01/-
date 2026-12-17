'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IconArrowLeft,
  IconBuildingStore,
  IconIdBadge2,
  IconSearch,
  IconSend,
  IconShieldCheck,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Paper,
  ScrollArea,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { useMounted } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import type {
  ChatMessage,
  ChatThread,
  CommunityPost,
  Company,
  StudentProfile,
} from '@/domain/types';
import { formatDateVi, formatTimeVi } from '@/lib/format';
import { markThreadReadAction, sendMessageAction } from '@/server/actions/messages';
import classes from './MessagesView.module.css';

const POLL_INTERVAL_MS = 4000;
const PROFILE_CARD_GUARD_MS = 300;

export interface MessagesViewProps {
  profile: StudentProfile;
  initialThreads: ChatThread[];
  companies: Company[];
  posts: CommunityPost[];
  contextJobIdByCompanyId: Record<string, string>;
  initialThreadId?: string;
  initialTodayDateStr?: string;
}

function formatMessageTime(iso: string | undefined, todayDateStr: string): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const msgDateStr = formatDateVi(date);
  if (todayDateStr && msgDateStr === todayDateStr) {
    return formatTimeVi(date);
  }

  return msgDateStr.slice(0, 5);
}

function formatBubbleTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return formatTimeVi(date);
}

function mergeUniqueMessages(
  existing: ChatMessage[],
  incoming: ChatMessage[]
): { merged: ChatMessage[]; added: ChatMessage[] } {
  if (incoming.length === 0) {
    return { merged: existing, added: [] };
  }
  const seen = new Set(existing.map((m) => m.id));
  const added = incoming.filter((m) => !seen.has(m.id));
  if (added.length === 0) {
    return { merged: existing, added: [] };
  }
  return { merged: [...existing, ...added], added };
}

function ThreadListItem({
  thread,
  isActive,
  todayDateStr,
  onSelect,
}: Readonly<{
  thread: ChatThread;
  isActive: boolean;
  todayDateStr: string;
  onSelect: () => void;
}>) {
  const lastMsg = thread.messages.at(-1);
  const hasUnread = thread.unreadCount > 0;
  const timeLabel = formatMessageTime(lastMsg?.sentAt, todayDateStr);
  const previewText = lastMsg
    ? lastMsg.text.trim() || (lastMsg.profileCard ? 'Đã gửi thẻ hồ sơ' : '')
    : 'Bắt đầu cuộc trò chuyện mới...';

  return (
    <UnstyledButton
      onClick={onSelect}
      className={classes.threadItem}
      mod={{ active: isActive }}
      aria-current={isActive ? 'true' : undefined}
    >
      <Group gap="sm" align="flex-start" wrap="nowrap">
        <Avatar size="md" radius="xl" color="brand">
          {thread.peerName.slice(0, 1)}
        </Avatar>

        <Stack gap={2} flex={1} miw={0}>
          <Group justify="space-between" align="center" gap="xs" wrap="nowrap">
            <Text size="sm" fw={700} lineClamp={1} flex={1}>
              {thread.peerName}
            </Text>
            {timeLabel ? (
              <Text size="xs" c="dimmed" className="app-tabular">
                {timeLabel}
              </Text>
            ) : null}
          </Group>

          <Text size="xs" c="dimmed" lineClamp={1}>
            {thread.peerRoleLabel}
          </Text>

          <Group justify="space-between" align="center" gap="xs" wrap="nowrap" mt={2}>
            <Text
              size="xs"
              fw={hasUnread ? 600 : 400}
              c={hasUnread ? undefined : 'dimmed'}
              lineClamp={1}
              flex={1}
            >
              {previewText}
            </Text>
            {hasUnread ? (
              <Badge size="xs" color="brand" variant="filled" circle>
                {thread.unreadCount}
              </Badge>
            ) : null}
          </Group>
        </Stack>
      </Group>
    </UnstyledButton>
  );
}

function MessageBubble({ msg, showTime }: Readonly<{ msg: ChatMessage; showTime: boolean }>) {
  const isMe = msg.sender === 'me';
  const timeText = formatBubbleTime(msg.sentAt);

  return (
    <Stack gap={4} align={isMe ? 'flex-end' : 'flex-start'}>
      <Box maw={{ base: '85%', sm: '72%' }} className={classes.bubble} mod={{ me: isMe }}>
        <Stack gap="xs">
          {msg.text.trim() ? <Text size="sm">{msg.text}</Text> : null}
          {msg.profileCard ? (
            <Card p="xs" radius="md" className={classes.profileCard}>
              <Stack gap={4}>
                <Group justify="space-between" gap="xs">
                  <Text size="xs" fw={700}>
                    Thẻ hồ sơ: {msg.profileCard.fullName}
                  </Text>
                  <Badge size="xs" color="success">
                    {msg.profileCard.yearLabel}
                  </Badge>
                </Group>
                <Text size="xs" c="dimmed">
                  {msg.profileCard.university} • {msg.profileCard.major}
                </Text>
                <Group gap={4} wrap="wrap">
                  {msg.profileCard.skills.map((skill) => (
                    <Badge key={skill} size="xs" color="brand">
                      {skill}
                    </Badge>
                  ))}
                </Group>
              </Stack>
            </Card>
          ) : null}
        </Stack>
      </Box>
      {showTime && timeText ? (
        <Text size="xs" c="dimmed" className="app-tabular" px={4}>
          {timeText}
        </Text>
      ) : null}
    </Stack>
  );
}

export function MessagesView({
  profile,
  initialThreads,
  companies,
  posts,
  contextJobIdByCompanyId,
  initialThreadId,
  initialTodayDateStr,
}: Readonly<MessagesViewProps>) {
  const router = useRouter();
  const mounted = useMounted();
  const todayDateStr = initialTodayDateStr ?? (mounted ? formatDateVi(new Date()) : '');
  const [prevInitialThreads, setPrevInitialThreads] = useState<ChatThread[]>(initialThreads);
  const [threads, setThreads] = useState<ChatThread[]>(initialThreads);
  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'reviewers'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [prevInitialThreadId, setPrevInitialThreadId] = useState<string | undefined>(
    initialThreadId
  );
  const [selectedThreadId, setSelectedThreadId] = useState<string>(
    initialThreadId || initialThreads[0]?.id || ''
  );
  const [mobileShowChat, setMobileShowChat] = useState<boolean>(Boolean(initialThreadId));
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const draftRef = useRef(draft);
  const lastProfileCardSentAtRef = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const prevThreadIdRef = useRef<string | undefined>(undefined);
  const latestSentAtRef = useRef<string | undefined>(undefined);
  const knownMessageIdsRef = useRef<Set<string>>(new Set());

  if (initialThreads !== prevInitialThreads) {
    setPrevInitialThreads(initialThreads);
    setThreads(initialThreads);
  }

  if (initialThreadId !== prevInitialThreadId) {
    setPrevInitialThreadId(initialThreadId);
    if (initialThreadId) {
      setSelectedThreadId(initialThreadId);
      setMobileShowChat(true);
    }
  }

  const companyMap = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const postMap = useMemo(() => new Map(posts.map((p) => [p.id, p])), [posts]);

  const visibleThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      if (filterMode === 'unread' && t.unreadCount <= 0) {
        return false;
      }
      if (filterMode === 'reviewers' && !t.peerHasReviewed) {
        return false;
      }
      if (!q) {
        return true;
      }
      const lastMsgText = t.messages.at(-1)?.text ?? '';
      return (
        t.peerName.toLowerCase().includes(q) ||
        t.peerRoleLabel.toLowerCase().includes(q) ||
        lastMsgText.toLowerCase().includes(q)
      );
    });
  }, [threads, filterMode, searchQuery]);

  const activeThread = threads.find((t) => t.id === selectedThreadId) ?? visibleThreads[0] ?? null;
  const activeThreadId = activeThread?.id;
  const activeUnreadCount = activeThread?.unreadCount ?? 0;
  const activeMessages = activeThread?.messages;
  const activeMessagesCount = activeMessages?.length ?? 0;
  const activeLastSentAt = activeMessages?.at(-1)?.sentAt;

  useEffect(() => {
    latestSentAtRef.current = activeLastSentAt;
    knownMessageIdsRef.current = new Set((activeMessages ?? []).map((msg) => msg.id));
  }, [activeLastSentAt, activeMessages]);

  useEffect(() => {
    if (!activeThreadId || activeUnreadCount <= 0) {
      return;
    }
    let cancelled = false;
    void markThreadReadAction(activeThreadId).then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      setThreads((prev) =>
        prev.map((thread) =>
          thread.id === activeThreadId ? { ...thread, unreadCount: 0 } : thread
        )
      );
    });
    return () => {
      cancelled = true;
    };
  }, [activeThreadId, activeUnreadCount]);

  useEffect(() => {
    const viewport = viewportRef.current;
    const threadChanged = prevThreadIdRef.current !== activeThreadId;
    prevThreadIdRef.current = activeThreadId;
    if (!viewport) {
      return;
    }
    if (typeof viewport.scrollTo === 'function') {
      viewport.scrollTo({
        top: viewport.scrollHeight,
        behavior: threadChanged ? 'auto' : 'smooth',
      });
    } else {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [activeThreadId, activeMessagesCount]);

  useEffect(() => {
    if (!activeThreadId) {
      return;
    }

    let inFlightController: AbortController | null = null;
    let cancelled = false;

    const pollMessages = async () => {
      if (cancelled || document.visibilityState !== 'visible') {
        return;
      }

      if (inFlightController) {
        inFlightController.abort();
      }
      const controller = new AbortController();
      inFlightController = controller;

      const afterCursor = latestSentAtRef.current;
      const query = afterCursor ? `?after=${encodeURIComponent(afterCursor)}` : '';

      try {
        const response = await fetch(`/api/messages/${activeThreadId}${query}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok || cancelled) {
          return;
        }
        const payload = (await response.json()) as { messages?: ChatMessage[] };
        const incoming = Array.isArray(payload.messages) ? payload.messages : [];
        if (incoming.length === 0 || cancelled) {
          return;
        }

        const knownIds = knownMessageIdsRef.current;
        const newMessages = incoming.filter((msg) => !knownIds.has(msg.id));
        if (newMessages.length === 0 || cancelled) {
          return;
        }

        const hasNewPeerMessage = newMessages.some((msg) => msg.sender === 'peer');
        for (const msg of newMessages) {
          knownIds.add(msg.id);
        }
        latestSentAtRef.current = newMessages.at(-1)?.sentAt ?? latestSentAtRef.current;

        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== activeThreadId) {
              return thread;
            }
            const { merged } = mergeUniqueMessages(thread.messages, newMessages);
            return {
              ...thread,
              messages: merged,
            };
          })
        );

        if (hasNewPeerMessage) {
          void markThreadReadAction(activeThreadId);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' && inFlightController) {
        inFlightController.abort();
        inFlightController = null;
      }
    };

    const intervalId = window.setInterval(() => {
      void pollMessages();
    }, POLL_INTERVAL_MS);

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (inFlightController) {
        inFlightController.abort();
      }
    };
  }, [activeThreadId]);

  const contextCompany = activeThread?.contextCompanyId
    ? companyMap.get(activeThread.contextCompanyId)
    : undefined;
  const contextPost = activeThread?.contextPostId
    ? postMap.get(activeThread.contextPostId)
    : undefined;
  const contextJobId = contextCompany ? contextJobIdByCompanyId[contextCompany.id] : undefined;

  const handleSelectThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setMobileShowChat(true);
    router.replace(`/messages?threadId=${threadId}`, { scroll: false });
  };

  const handleSend = async (includeProfileCard = false) => {
    if (!activeThread || sending) {
      return;
    }
    const rawText = draftRef.current;
    const textToSend = rawText.trim();
    if (!textToSend && !includeProfileCard) {
      return;
    }
    if (includeProfileCard && !textToSend) {
      const now = Date.now();
      if (now - lastProfileCardSentAtRef.current < PROFILE_CARD_GUARD_MS) {
        return;
      }
      lastProfileCardSentAtRef.current = now;
    }

    const threadId = activeThread.id;
    draftRef.current = '';
    setDraft('');
    setSending(true);

    try {
      const result = await sendMessageAction({
        threadId,
        text: textToSend,
        includeProfileCard,
      });

      if (!result.ok) {
        if (textToSend) {
          draftRef.current = rawText;
          setDraft(rawText);
        }
        notifications.show({
          title: 'Không thể gửi tin nhắn',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      setThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) {
            return thread;
          }
          const { merged } = mergeUniqueMessages(thread.messages, [result.data]);
          return {
            ...thread,
            messages: merged,
          };
        })
      );
    } catch {
      if (textToSend) {
        draftRef.current = rawText;
        setDraft(rawText);
      }
      notifications.show({
        title: 'Không thể gửi tin nhắn',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Paper withBorder radius="lg" className={classes.splitShell}>
      <Box
        component="aside"
        className={classes.sidebarColumn}
        mod={{ 'mobile-hidden': mobileShowChat }}
      >
        <Stack gap="sm" className={classes.sidebarHeader}>
          <Group justify="space-between" align="center" gap="xs">
            <Group gap="xs" align="center">
              <Tooltip label="Quay lại Mạng xã hội">
                <ActionIcon
                  component={Link}
                  href="/community"
                  variant="subtle"
                  color="neutral"
                  size="md"
                  radius="xl"
                  aria-label="Quay lại Mạng xã hội"
                >
                  <IconArrowLeft size={18} />
                </ActionIcon>
              </Tooltip>
              <Title order={1} size="h5">
                Tin nhắn
              </Title>
            </Group>
          </Group>

          <TextInput
            placeholder="Tìm cuộc trò chuyện..."
            leftSection={<IconSearch size={16} />}
            radius="lg"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.currentTarget.value)}
            classNames={{ input: classes.searchInput }}
          />

          <SegmentedControl
            size="xs"
            fullWidth
            value={filterMode}
            onChange={(v) => setFilterMode(v as 'all' | 'unread' | 'reviewers')}
            data={[
              { value: 'all', label: 'Tất cả' },
              { value: 'unread', label: 'Chưa đọc' },
              { value: 'reviewers', label: 'Đã đánh giá' },
            ]}
          />
        </Stack>

        <ScrollArea className={classes.threadListScroll} offsetScrollbars>
          <Stack gap={4} p="xs">
            {visibleThreads.length === 0 ? (
              <Text size="xs" c="dimmed" ta="center" py="xl">
                Không có hội thoại nào khớp bộ lọc.
              </Text>
            ) : (
              visibleThreads.map((thread) => (
                <ThreadListItem
                  key={thread.id}
                  thread={thread}
                  isActive={activeThread?.id === thread.id}
                  todayDateStr={todayDateStr}
                  onSelect={() => handleSelectThread(thread.id)}
                />
              ))
            )}
          </Stack>
        </ScrollArea>
      </Box>

      <Box
        component="section"
        aria-label="Chi tiết cuộc trò chuyện"
        className={classes.chatColumn}
        mod={{ 'mobile-hidden': !mobileShowChat }}
      >
        {activeThread ? (
          <>
            <Group
              justify="space-between"
              align="center"
              wrap="nowrap"
              className={classes.chatHeader}
            >
              <Group gap="sm" wrap="nowrap" miw={0} flex={1}>
                <ActionIcon
                  variant="subtle"
                  color="neutral"
                  size="md"
                  radius="xl"
                  hiddenFrom="sm"
                  aria-label="Quay lại danh sách hội thoại"
                  onClick={() => setMobileShowChat(false)}
                >
                  <IconArrowLeft size={18} />
                </ActionIcon>

                <Avatar color="brand" radius="xl" size="md">
                  {activeThread.peerName.slice(0, 1)}
                </Avatar>

                <Stack gap={2} miw={0} flex={1}>
                  <Group gap="xs" wrap="nowrap">
                    <Text fw={700} size="sm" lineClamp={1}>
                      {activeThread.peerName}
                    </Text>
                    {activeThread.peerHasReviewed ? (
                      <Badge size="xs" color="success" leftSection={<IconShieldCheck size={11} />}>
                        Đã đánh giá
                      </Badge>
                    ) : null}
                  </Group>
                  <Text size="xs" c="dimmed" lineClamp={1}>
                    {activeThread.peerRoleLabel}
                  </Text>
                </Stack>
              </Group>
            </Group>

            {contextCompany || contextPost ? (
              <Box className={classes.contextBanner}>
                <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
                  <Stack gap={2} miw={0} flex={1}>
                    {contextPost ? (
                      <Text size="xs" fw={600} lineClamp={1}>
                        {contextPost.title}
                      </Text>
                    ) : null}
                    {contextCompany ? (
                      <Text size="xs" c="dimmed" lineClamp={1}>
                        {contextCompany.name} •{' '}
                        {contextCompany.reviewCount > 0
                          ? `${contextCompany.trustScore.toFixed(1)} ★`
                          : 'Chưa có đánh giá'}
                      </Text>
                    ) : null}
                  </Stack>
                  {contextCompany ? (
                    <Button
                      component={Link}
                      href={contextJobId ? `/jobs/${contextJobId}` : '/'}
                      size="xs"
                      variant="default"
                      leftSection={<IconBuildingStore size={14} />}
                    >
                      Xem công ty
                    </Button>
                  ) : null}
                </Group>
              </Box>
            ) : null}

            <ScrollArea
              className={classes.messagesScroll}
              viewportRef={viewportRef}
              offsetScrollbars
            >
              <Stack gap="sm" p="md">
                {activeThread.messages.length === 0 ? (
                  <Text size="xs" c="dimmed" ta="center" py="xl">
                    Hãy gửi lời chào hoặc đính kèm thẻ hồ sơ để hỏi kinh nghiệm làm việc tại cơ sở
                    này.
                  </Text>
                ) : (
                  activeThread.messages.map((msg, index) => {
                    const nextMsg = activeThread.messages[index + 1];
                    const showTime = !nextMsg || nextMsg.sender !== msg.sender;
                    return <MessageBubble key={msg.id} msg={msg} showTime={showTime} />;
                  })
                )}
              </Stack>
            </ScrollArea>

            <Stack gap="xs" className={classes.chatFooter}>
              <Group justify="flex-start">
                <Tooltip label={`Gửi thẻ hồ sơ của ${profile.fullName}`}>
                  <Button
                    size="xs"
                    variant="light"
                    color="success"
                    radius="xl"
                    leftSection={<IconIdBadge2 size={14} />}
                    disabled={sending}
                    onClick={() => {
                      void handleSend(true);
                    }}
                  >
                    Gửi thẻ hồ sơ
                  </Button>
                </Tooltip>
              </Group>

              <Group gap="xs" wrap="nowrap">
                <TextInput
                  flex={1}
                  radius="xl"
                  placeholder="Nhập tin nhắn..."
                  value={draft}
                  disabled={sending}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    draftRef.current = value;
                    setDraft(value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat) {
                      e.preventDefault();
                      void handleSend(false);
                    }
                  }}
                  classNames={{ input: classes.messageInput }}
                />
                <ActionIcon
                  variant="filled"
                  color="brand"
                  size="lg"
                  radius="xl"
                  aria-label="Gửi tin nhắn"
                  loading={sending}
                  onClick={() => {
                    void handleSend(false);
                  }}
                >
                  <IconSend size={16} />
                </ActionIcon>
              </Group>
            </Stack>
          </>
        ) : (
          <Stack align="center" justify="center" h="100%" p="xl">
            <Text size="sm" c="dimmed" ta="center">
              Chọn một cuộc trò chuyện bên trái để bắt đầu trao đổi.
            </Text>
          </Stack>
        )}
      </Box>
    </Paper>
  );
}
