import { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconArrowLeft,
  IconBuildingStore,
  IconIdBadge2,
  IconSearch,
  IconSend,
  IconShieldCheck,
} from '@tabler/icons-react';
import { Link, useSearchParams } from 'react-router-dom';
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
import { ChatMessage, ChatThread } from '../domain/types';
import { useAppState } from '../state/AppStateContext';
import classes from './MessagesPage.module.css';

function formatMessageTime(iso?: string): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) {
    return 'Hôm qua';
  }

  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

function formatBubbleTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function ThreadListItem({
  thread,
  isActive,
  onSelect,
}: {
  thread: ChatThread;
  isActive: boolean;
  onSelect: () => void;
}) {
  const lastMsg = thread.messages[thread.messages.length - 1];
  const hasUnread = thread.unreadCount > 0;
  const timeLabel = formatMessageTime(lastMsg?.sentAt);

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
              {lastMsg ? lastMsg.text : 'Bắt đầu cuộc trò chuyện mới...'}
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

function MessageBubble({ msg, showTime }: { msg: ChatMessage; showTime: boolean }) {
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
                  {msg.profileCard.skills.map((s) => (
                    <Badge key={s} size="xs" color="brand">
                      {s}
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

export function MessagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedThreadId = searchParams.get('threadId');
  const { state, derived, actions } = useAppState();

  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'reviewers'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedThreadId, setSelectedThreadId] = useState<string>(
    requestedThreadId || state.threads[0]?.id || ''
  );
  const [mobileShowChat, setMobileShowChat] = useState<boolean>(Boolean(requestedThreadId));
  const [draft, setDraft] = useState('');
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const lastProfileCardSentAtRef = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const prevThreadIdRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (requestedThreadId) {
      setSelectedThreadId(requestedThreadId);
      setMobileShowChat(true);
    }
  }, [requestedThreadId]);

  const companyMap = useMemo(
    () => new Map(state.companies.map((c) => [c.id, c])),
    [state.companies]
  );

  const postMap = useMemo(() => new Map(state.posts.map((p) => [p.id, p])), [state.posts]);

  const firstJobByCompany = useMemo(() => {
    const map = new Map<string, string>();
    for (const job of derived.canonicalJobs) {
      if (!map.has(job.companyId)) {
        map.set(job.companyId, job.id);
      }
    }
    return map;
  }, [derived.canonicalJobs]);

  const visibleThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.threads.filter((t) => {
      if (filterMode === 'unread' && t.unreadCount <= 0) {
        return false;
      }
      if (filterMode === 'reviewers' && !t.peerHasReviewed) {
        return false;
      }
      if (!q) {
        return true;
      }
      const lastMsgText = t.messages[t.messages.length - 1]?.text ?? '';
      return (
        t.peerName.toLowerCase().includes(q) ||
        t.peerRoleLabel.toLowerCase().includes(q) ||
        lastMsgText.toLowerCase().includes(q)
      );
    });
  }, [state.threads, filterMode, searchQuery]);

  const activeThread =
    state.threads.find((t) => t.id === selectedThreadId) ?? visibleThreads[0] ?? null;
  const activeThreadId = activeThread?.id;
  const activeMessagesCount = activeThread?.messages.length ?? 0;

  useEffect(() => {
    if (activeThread && activeThread.unreadCount > 0) {
      actions.markThreadRead(activeThread.id);
    }
  }, [activeThread?.id, activeThread?.unreadCount, actions]);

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

  const contextCompany = activeThread?.contextCompanyId
    ? companyMap.get(activeThread.contextCompanyId)
    : undefined;
  const contextPost = activeThread?.contextPostId
    ? postMap.get(activeThread.contextPostId)
    : undefined;
  const contextJobId = contextCompany ? firstJobByCompany.get(contextCompany.id) : undefined;

  const handleSelectThread = (threadId: string) => {
    setSelectedThreadId(threadId);
    setMobileShowChat(true);
    setSearchParams({ threadId }, { replace: true });
  };

  const handleSend = (includeProfileCard = false) => {
    if (!activeThread) {
      return;
    }
    const textToSend = draftRef.current;
    if (!textToSend.trim() && !includeProfileCard) {
      return;
    }
    if (includeProfileCard && !textToSend.trim()) {
      const now = Date.now();
      if (now - lastProfileCardSentAtRef.current < 300) {
        return;
      }
      lastProfileCardSentAtRef.current = now;
    }
    draftRef.current = '';
    setDraft('');
    actions.sendChatMessage(activeThread.id, {
      text: textToSend,
      includeProfileCard,
    });
  };

  return (
    <Paper withBorder radius="lg" className={classes.splitShell}>
      {/* Left Column: Conversation List */}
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
                  to="/community"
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
                  onSelect={() => handleSelectThread(thread.id)}
                />
              ))
            )}
          </Stack>
        </ScrollArea>
      </Box>

      {/* Right Column: Active Chat Detail */}
      <Box
        component="section"
        aria-label="Chi tiết cuộc trò chuyện"
        className={classes.chatColumn}
        mod={{ 'mobile-hidden': !mobileShowChat }}
      >
        {activeThread ? (
          <>
            {/* Fixed Chat Header */}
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

            {/* Compact Context Banner */}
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
                        {contextCompany.name} • {contextCompany.trustScore.toFixed(1)} ★
                      </Text>
                    ) : null}
                  </Stack>
                  {contextCompany ? (
                    <Button
                      component={Link}
                      to={contextJobId ? `/jobs/${contextJobId}` : '/'}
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

            {/* Scrollable Message Feed */}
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

            {/* Fixed Chat Input Footer */}
            <Stack gap="xs" className={classes.chatFooter}>
              <Group justify="flex-start">
                <Button
                  size="xs"
                  variant="light"
                  color="success"
                  radius="xl"
                  leftSection={<IconIdBadge2 size={14} />}
                  onClick={() => handleSend(true)}
                >
                  Gửi thẻ hồ sơ
                </Button>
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
                      handleSend(false);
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
                  onClick={() => handleSend(false)}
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
