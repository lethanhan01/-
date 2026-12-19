'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  IconArrowLeft,
  IconBuildingStore,
  IconClock,
  IconIdBadge2,
  IconRefresh,
  IconSearch,
  IconSend,
  IconShieldCheck,
  IconTrash,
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
  MessageContextCompany,
  MessageContextPost,
  StudentProfile,
} from '@/domain/types';
import { formatDateVi, formatTimeVi } from '@/lib/format';
import { dispatchUnreadCountSync, replaceUrlWithoutNavigation } from '@/lib/urlState';
import { markThreadReadAction, sendMessageAction } from '@/server/actions/messages';
import classes from './MessagesView.module.css';

const POLL_INTERVAL_MS = 4000;
const WARM_POLL_INTERVAL_MS = 8000;
const IDLE_POLL_INTERVAL_MS = 12000;
const PROFILE_CARD_GUARD_MS = 300;

export interface MessagesViewProps {
  profile: StudentProfile;
  initialThreads: ChatThread[];
  companies: MessageContextCompany[];
  posts: MessageContextPost[];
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

type OptimisticMessageStatus = 'sending' | 'sent' | 'failed';

export interface ClientChatMessage extends ChatMessage {
  clientTempId?: string;
  status?: OptimisticMessageStatus;
  errorMessage?: string;
}

interface ClientChatThread extends Omit<ChatThread, 'messages'> {
  messages: ClientChatMessage[];
}

function isPendingMessage(msg: ClientChatMessage): boolean {
  return msg.id.startsWith('temp-') || msg.status === 'sending' || msg.status === 'failed';
}

function createTempMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `temp-${crypto.randomUUID()}`;
  }
  return `temp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function nowMs(): number {
  return Date.now();
}

function mergeServerMessages(
  existing: ClientChatMessage[],
  incoming: ChatMessage[]
): { merged: ClientChatMessage[]; added: ChatMessage[] } {
  if (incoming.length === 0) {
    return { merged: existing, added: [] };
  }

  const settled = existing.filter((m) => !isPendingMessage(m));
  let pending = existing.filter((m) => isPendingMessage(m));
  const seen = new Set(settled.map((m) => m.id));
  const added = incoming.filter((m) => !seen.has(m.id));

  if (added.length === 0) {
    return { merged: existing, added: [] };
  }

  for (const serverMsg of added) {
    if (serverMsg.sender !== 'me') {
      continue;
    }
    const matchIdx = pending.findIndex(
      (p) =>
        p.status === 'sending' &&
        p.text.trim() === serverMsg.text.trim() &&
        Boolean(p.profileCard) === Boolean(serverMsg.profileCard)
    );
    if (matchIdx !== -1) {
      pending = [...pending.slice(0, matchIdx), ...pending.slice(matchIdx + 1)];
    }
  }

  const settledAdded: ClientChatMessage[] = added.map((m) => ({ ...m, status: 'sent' }));
  return {
    merged: [...settled, ...settledAdded, ...pending],
    added,
  };
}

function mergeThreadsPreservingPending(
  incomingThreads: ChatThread[],
  currentThreads: ClientChatThread[]
): ClientChatThread[] {
  const currentById = new Map(currentThreads.map((t) => [t.id, t]));
  return incomingThreads.map((thread) => {
    const existing = currentById.get(thread.id);
    if (!existing) {
      return thread;
    }
    const pending = existing.messages.filter((m) => isPendingMessage(m));
    if (pending.length === 0) {
      return thread;
    }
    const { merged } = mergeServerMessages(pending, thread.messages);
    return {
      ...thread,
      messages: merged,
    };
  });
}

const ThreadListItem = memo(function ThreadListItem({
  thread,
  isActive,
  todayDateStr,
  onSelect,
}: Readonly<{
  thread: ClientChatThread;
  isActive: boolean;
  todayDateStr: string;
  onSelect: (threadId: string) => void;
}>) {
  const lastMsg = thread.messages.at(-1);
  const hasUnread = thread.unreadCount > 0;
  const timeLabel = useMemo(
    () => formatMessageTime(lastMsg?.sentAt, todayDateStr),
    [lastMsg?.sentAt, todayDateStr]
  );
  const previewText = lastMsg
    ? lastMsg.text.trim() || (lastMsg.profileCard ? 'Đã gửi thẻ hồ sơ' : '')
    : 'Bắt đầu cuộc trò chuyện mới...';

  return (
    <UnstyledButton
      onClick={() => onSelect(thread.id)}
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
});

const MessageBubble = memo(function MessageBubble({
  threadId,
  msg,
  showTime,
  onRetry,
  onRemove,
}: Readonly<{
  threadId: string;
  msg: ClientChatMessage;
  showTime: boolean;
  onRetry?: (threadId: string, msg: ClientChatMessage) => void;
  onRemove?: (threadId: string, tempId: string) => void;
}>) {
  const isMe = msg.sender === 'me';
  const isSending = msg.status === 'sending';
  const isFailed = msg.status === 'failed';
  const timeText = useMemo(() => formatBubbleTime(msg.sentAt), [msg.sentAt]);

  return (
    <Stack gap={4} align={isMe ? 'flex-end' : 'flex-start'}>
      <Box
        maw={{ base: '85%', sm: '72%' }}
        className={classes.bubble}
        mod={{ me: isMe, sending: isSending, failed: isFailed }}
      >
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

      {isFailed ? (
        <Group gap={6} align="center" justify="flex-end" px={4}>
          <Text size="xs" c="danger">
            {msg.errorMessage || 'Gửi thất bại'}
          </Text>
          {onRetry ? (
            <Button
              size="compact-xs"
              variant="subtle"
              color="danger"
              leftSection={<IconRefresh size={12} />}
              onClick={() => onRetry(threadId, msg)}
            >
              Thử lại
            </Button>
          ) : null}
          {onRemove ? (
            <ActionIcon
              size="xs"
              variant="subtle"
              color="neutral"
              aria-label="Xóa tin nhắn lỗi"
              onClick={() => onRemove(threadId, msg.clientTempId ?? msg.id)}
            >
              <IconTrash size={12} />
            </ActionIcon>
          ) : null}
        </Group>
      ) : null}

      {!isFailed && (isSending || (showTime && timeText)) ? (
        <Group gap={4} align="center" px={4}>
          {isSending ? <IconClock size={12} /> : null}
          <Text size="xs" c="dimmed" className="app-tabular">
            {isSending ? 'Đang gửi...' : timeText}
          </Text>
        </Group>
      ) : null}
    </Stack>
  );
});

const MessageComposer = memo(function MessageComposer({
  profileFullName,
  onSend,
}: Readonly<{
  profileFullName: string;
  onSend: (textToSend: string, includeProfileCard: boolean) => void;
}>) {
  const [draft, setDraft] = useState('');
  const draftRef = useRef(draft);
  const lastProfileCardSentAtRef = useRef(0);

  const submitDraft = (includeProfileCard = false) => {
    const textToSend = draftRef.current.trim();
    if (!textToSend && !includeProfileCard) {
      return;
    }
    if (includeProfileCard && !textToSend) {
      const now = nowMs();
      if (now - lastProfileCardSentAtRef.current < PROFILE_CARD_GUARD_MS) {
        return;
      }
      lastProfileCardSentAtRef.current = now;
    }

    draftRef.current = '';
    setDraft('');
    onSend(textToSend, includeProfileCard);
  };

  return (
    <Stack gap="xs" className={classes.chatFooter}>
      <Group justify="flex-start">
        <Tooltip label={`Gửi thẻ hồ sơ của ${profileFullName}`}>
          <Button
            size="xs"
            variant="light"
            color="success"
            radius="xl"
            leftSection={<IconIdBadge2 size={14} />}
            onClick={() => submitDraft(true)}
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
          onChange={(e) => {
            const value = e.currentTarget.value;
            draftRef.current = value;
            setDraft(value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat) {
              e.preventDefault();
              submitDraft(false);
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
          onClick={() => submitDraft(false)}
        >
          <IconSend size={16} />
        </ActionIcon>
      </Group>
    </Stack>
  );
});

export function MessagesView({
  profile,
  initialThreads,
  companies,
  posts,
  contextJobIdByCompanyId,
  initialThreadId,
  initialTodayDateStr,
}: Readonly<MessagesViewProps>) {
  const mounted = useMounted();
  const todayDateStr = initialTodayDateStr ?? (mounted ? formatDateVi(new Date()) : '');
  const [prevInitialThreads, setPrevInitialThreads] = useState<ChatThread[]>(initialThreads);
  const [threads, setThreads] = useState<ClientChatThread[]>(initialThreads);
  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'reviewers'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [prevInitialThreadId, setPrevInitialThreadId] = useState<string | undefined>(
    initialThreadId
  );
  const [selectedThreadId, setSelectedThreadId] = useState<string>(
    initialThreadId || initialThreads[0]?.id || ''
  );
  const [mobileShowChat, setMobileShowChat] = useState<boolean>(Boolean(initialThreadId));

  const viewportRef = useRef<HTMLDivElement>(null);
  const prevThreadIdRef = useRef<string | undefined>(undefined);
  const latestSentAtRef = useRef<string | undefined>(undefined);
  const knownMessageIdsRef = useRef<Set<string>>(new Set());
  const emptyPollStreakRef = useRef<number>(0);

  const totalUnread = useMemo(
    () => threads.reduce((sum, thread) => sum + thread.unreadCount, 0),
    [threads]
  );

  useEffect(() => {
    dispatchUnreadCountSync(totalUnread);
  }, [totalUnread]);

  if (initialThreads !== prevInitialThreads) {
    setPrevInitialThreads(initialThreads);
    setThreads((prev) => mergeThreadsPreservingPending(initialThreads, prev));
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

  useEffect(() => {
    const serverMessages = (activeMessages ?? []).filter((msg) => !isPendingMessage(msg));
    latestSentAtRef.current = serverMessages.at(-1)?.sentAt;
    knownMessageIdsRef.current = new Set(serverMessages.map((msg) => msg.id));
  }, [activeMessages]);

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

    // shortcut: Adaptive 4s-12s 1-query poll on activeThreadId to keep zero-PostgREST-RLS policy, upgrade to server-proxied SSE/Realtime above 500 concurrent chat tabs
    let inFlightController: AbortController | null = null;
    let timerId: number | null = null;
    let cancelled = false;
    emptyPollStreakRef.current = 0;

    const getNextDelayMs = () => {
      if (emptyPollStreakRef.current >= 6) {
        return IDLE_POLL_INTERVAL_MS;
      }
      if (emptyPollStreakRef.current >= 3) {
        return WARM_POLL_INTERVAL_MS;
      }
      return POLL_INTERVAL_MS;
    };

    const scheduleNext = () => {
      if (cancelled || document.visibilityState !== 'visible') {
        return;
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      timerId = window.setTimeout(() => {
        timerId = null;
        void pollMessages();
      }, getNextDelayMs());
    };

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

      let receivedNew = false;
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

        receivedNew = true;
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
            const { merged } = mergeServerMessages(thread.messages, newMessages);
            return {
              ...thread,
              messages: merged,
            };
          })
        );

        if (hasNewPeerMessage) {
          setThreads((prev) =>
            prev.map((thread) =>
              thread.id === activeThreadId && thread.unreadCount > 0
                ? { ...thread, unreadCount: 0 }
                : thread
            )
          );
          void markThreadReadAction(activeThreadId);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      } finally {
        if (!cancelled) {
          emptyPollStreakRef.current = receivedNew ? 0 : emptyPollStreakRef.current + 1;
          scheduleNext();
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') {
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        if (inFlightController) {
          inFlightController.abort();
          inFlightController = null;
        }
        return;
      }

      emptyPollStreakRef.current = 0;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      void pollMessages();
    };

    scheduleNext();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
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

  const handleSelectThread = useCallback((threadId: string) => {
    setSelectedThreadId(threadId);
    setMobileShowChat(true);
    replaceUrlWithoutNavigation(`/messages?threadId=${threadId}`);
  }, []);

  const dispatchSend = useCallback(
    async (params: {
      threadId: string;
      tempId: string;
      text: string;
      includeProfileCard: boolean;
    }) => {
      const { threadId, tempId, text, includeProfileCard } = params;
      emptyPollStreakRef.current = 0;

      try {
        const result = await sendMessageAction({
          threadId,
          text,
          includeProfileCard,
        });

        if (!result.ok) {
          setThreads((prev) =>
            prev.map((thread) => {
              if (thread.id !== threadId) {
                return thread;
              }
              return {
                ...thread,
                messages: thread.messages.map((msg) =>
                  msg.clientTempId === tempId || msg.id === tempId
                    ? { ...msg, status: 'failed' as const, errorMessage: result.error }
                    : msg
                ),
              };
            })
          );
          notifications.show({
            title: 'Không thể gửi tin nhắn',
            message: result.error,
            color: 'danger',
          });
          return;
        }

        const confirmed = result.data;
        knownMessageIdsRef.current.add(confirmed.id);
        if (!latestSentAtRef.current || confirmed.sentAt > latestSentAtRef.current) {
          latestSentAtRef.current = confirmed.sentAt;
        }

        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== threadId) {
              return thread;
            }
            const alreadySynced = thread.messages.some((msg) => msg.id === confirmed.id);
            if (alreadySynced) {
              return {
                ...thread,
                messages: thread.messages.filter(
                  (msg) => msg.clientTempId !== tempId && msg.id !== tempId
                ),
              };
            }
            const hasTemp = thread.messages.some(
              (msg) => msg.clientTempId === tempId || msg.id === tempId
            );
            if (hasTemp) {
              return {
                ...thread,
                messages: thread.messages.map((msg) =>
                  msg.clientTempId === tempId || msg.id === tempId
                    ? { ...confirmed, status: 'sent' as const }
                    : msg
                ),
              };
            }
            return {
              ...thread,
              messages: [...thread.messages, { ...confirmed, status: 'sent' as const }],
            };
          })
        );
      } catch {
        const errorMessage = 'Đã có lỗi kết nối. Vui lòng thử lại.';
        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== threadId) {
              return thread;
            }
            return {
              ...thread,
              messages: thread.messages.map((msg) =>
                msg.clientTempId === tempId || msg.id === tempId
                  ? { ...msg, status: 'failed' as const, errorMessage }
                  : msg
              ),
            };
          })
        );
        notifications.show({
          title: 'Không thể gửi tin nhắn',
          message: errorMessage,
          color: 'danger',
        });
      }
    },
    []
  );

  const handleSend = useCallback(
    (textToSend: string, includeProfileCard: boolean) => {
      if (!activeThreadId) {
        return;
      }

      const threadId = activeThreadId;
      const tempId = createTempMessageId();
      const optimisticMessage: ClientChatMessage = {
        id: tempId,
        clientTempId: tempId,
        sender: 'me',
        senderId: profile.id,
        text: textToSend || 'Mình gửi thẻ hồ sơ cá nhân để tiện trao đổi nhé!',
        sentAt: new Date().toISOString(),
        status: 'sending',
        ...(includeProfileCard
          ? {
              profileCard: {
                fullName: profile.fullName,
                university: profile.university,
                major: profile.major,
                yearLabel: profile.yearLabel,
                skills: [...profile.skills],
                reputationPoints: profile.reputationPoints,
              },
            }
          : {}),
      };

      setThreads((prev) =>
        prev.map((thread) =>
          thread.id === threadId
            ? { ...thread, messages: [...thread.messages, optimisticMessage] }
            : thread
        )
      );

      void dispatchSend({
        threadId,
        tempId,
        text: textToSend,
        includeProfileCard,
      });
    },
    [
      activeThreadId,
      dispatchSend,
      profile.fullName,
      profile.id,
      profile.major,
      profile.reputationPoints,
      profile.skills,
      profile.university,
      profile.yearLabel,
    ]
  );

  const handleRetryMessage = useCallback(
    (threadId: string, msg: ClientChatMessage) => {
      const tempId = msg.clientTempId ?? msg.id;
      setThreads((prev) =>
        prev.map((thread) => {
          if (thread.id !== threadId) {
            return thread;
          }
          return {
            ...thread,
            messages: thread.messages.map((m) =>
              m.clientTempId === tempId || m.id === tempId
                ? { ...m, status: 'sending' as const, errorMessage: undefined }
                : m
            ),
          };
        })
      );
      void dispatchSend({
        threadId,
        tempId,
        text:
          msg.profileCard && msg.text === 'Mình gửi thẻ hồ sơ cá nhân để tiện trao đổi nhé!'
            ? ''
            : msg.text,
        includeProfileCard: Boolean(msg.profileCard),
      });
    },
    [dispatchSend]
  );

  const handleRemoveFailedMessage = useCallback((threadId: string, tempId: string) => {
    setThreads((prev) =>
      prev.map((thread) => {
        if (thread.id !== threadId) {
          return thread;
        }
        return {
          ...thread,
          messages: thread.messages.filter((m) => m.clientTempId !== tempId && m.id !== tempId),
        };
      })
    );
  }, []);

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
                  onSelect={handleSelectThread}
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
                    return (
                      <MessageBubble
                        key={msg.id}
                        threadId={activeThread.id}
                        msg={msg}
                        showTime={showTime}
                        onRetry={msg.status === 'failed' ? handleRetryMessage : undefined}
                        onRemove={msg.status === 'failed' ? handleRemoveFailedMessage : undefined}
                      />
                    );
                  })
                )}
              </Stack>
            </ScrollArea>

            <MessageComposer profileFullName={profile.fullName} onSend={handleSend} />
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
