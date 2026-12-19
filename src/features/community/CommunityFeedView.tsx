'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IconAward,
  IconBuildingStore,
  IconFilter,
  IconHelp,
  IconMessageCircle,
  IconPlus,
  IconSearch,
  IconSend,
  IconShieldCheck,
  IconStarFilled,
  IconThumbUp,
} from '@tabler/icons-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CloseButton,
  Divider,
  Group,
  Image,
  Paper,
  Rating,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import type { ComposerMode } from '@/components/Modals/PostComposerModal';
import { PHOTO_FALLBACK } from '@/domain/constants';
import {
  computePostOverallRating,
  CRITERIA_RATING_ITEMS,
  REPUTATION_TOOLTIP,
} from '@/domain/jobLogic';
import type {
  CommunityPost,
  CompanySummary,
  PostType,
  StudentAnchorZone,
  StudentProfile,
} from '@/domain/types';
import { formatDateVi } from '@/lib/format';
import { replaceUrlWithoutNavigation } from '@/lib/urlState';
import { addCommentAction, toggleHelpfulAction } from '@/server/actions/community';
import { openOrCreateThreadAction } from '@/server/actions/messages';
import classes from './CommunityFeedView.module.css';

const PostComposerModal = dynamic(
  () => import('@/components/Modals/PostComposerModal').then((m) => m.PostComposerModal),
  { ssr: false }
);

const ImageLightboxModal = dynamic(
  () => import('@/components/Modals/ImageLightboxModal').then((m) => m.ImageLightboxModal),
  { ssr: false }
);

const COMMUNITY_FEED_PAGE_SIZE = 20;

interface CommunityApiResponse {
  posts: CommunityPost[];
  hasMore: boolean;
}

export type CommunitySortFilter =
  'newest' | 'rating-desc' | 'rating-asc' | 'questions' | 'warnings';

export interface CommunityFeedViewProps {
  profile: StudentProfile;
  initialPosts: CommunityPost[];
  initialHasMore?: boolean;
  companies: CompanySummary[];
  anchorZones: StudentAnchorZone[];
  jobIdByCompanyId: Record<string, string>;
  initialCompose?: string;
  initialCompanyId?: string;
  initialPostId?: string;
}

const POST_TYPE_META: Record<PostType, { label: string; color: string }> = {
  review: { label: 'Đánh giá xác thực', color: 'success' },
  question: { label: 'Hỏi đáp kinh nghiệm', color: 'brand' },
  warning: { label: 'Cảnh báo lừa đảo', color: 'danger' },
};

function resolveComposerMode(rawCompose: string | undefined): ComposerMode {
  if (rawCompose === 'qa' || rawCompose === 'share' || rawCompose === 'review') {
    return rawCompose;
  }
  return 'review';
}

function buildCommunityUrl(params: { companyId?: string; postId?: string }): string {
  const qs = new URLSearchParams();
  if (params.companyId) {
    qs.set('companyId', params.companyId);
  }
  if (params.postId) {
    qs.set('postId', params.postId);
  }
  const query = qs.toString();
  return query ? `/community?${query}` : '/community';
}

function buildCommunityApiUrl(params: {
  companyId?: string;
  sort: CommunitySortFilter;
  q: string;
  offset: number;
  limit: number;
}): string {
  const qs = new URLSearchParams();
  if (params.companyId) {
    qs.set('companyId', params.companyId);
  }
  qs.set('sort', params.sort);
  if (params.q.trim()) {
    qs.set('q', params.q.trim());
  }
  qs.set('offset', String(params.offset));
  qs.set('limit', String(params.limit));
  return `/api/community?${qs.toString()}`;
}

const CommunityPostCard = memo(function CommunityPostCard({
  post,
  company,
  jobIdForCompany,
  isFocused,
  currentStudentId,
  isSendingComment,
  isTogglingHelpful,
  isMessagingAuthor,
  onSendComment,
  onToggleHelpful,
  onMessageAuthor,
  onZoomImage,
}: Readonly<{
  post: CommunityPost;
  company: CompanySummary | undefined;
  jobIdForCompany: string | undefined;
  isFocused: boolean;
  currentStudentId: string;
  isSendingComment: boolean;
  isTogglingHelpful: boolean;
  isMessagingAuthor: boolean;
  onSendComment: (postId: string, content: string) => Promise<boolean>;
  onToggleHelpful: (postId: string) => void;
  onMessageAuthor: (post: CommunityPost) => void;
  onZoomImage: (images: string[], index: number) => void;
}>) {
  const [commentDraft, setCommentDraft] = useState('');
  const overallRating = useMemo(
    () => (post.criteriaRatings ? computePostOverallRating(post.criteriaRatings) : null),
    [post.criteriaRatings]
  );

  const submitComment = async () => {
    const ok = await onSendComment(post.id, commentDraft);
    if (ok) {
      setCommentDraft('');
    }
  };

  return (
    <Card p="md" className={classes.postCard} mod={{ focused: isFocused }}>
      <Stack gap="sm">
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Group gap="sm">
            <Avatar color="brand" radius="xl">
              {post.authorName.slice(0, 1)}
            </Avatar>
            <Stack gap={0}>
              <Group gap="xs">
                <Text size="sm" fw={700}>
                  {post.authorName}
                </Text>
                <Tooltip label={REPUTATION_TOOLTIP} multiline w={240} withArrow>
                  <Badge
                    size="xs"
                    color="brand"
                    variant="light"
                    leftSection={<IconAward size={11} />}
                    rightSection={<IconHelp size={11} />}
                    className="app-tabular"
                  >
                    {post.authorReputationPoints ?? 0}đ uy tín
                  </Badge>
                </Tooltip>
                {post.verifiedWorker ? (
                  <Badge size="xs" color="success" leftSection={<IconShieldCheck size={11} />}>
                    Đã từng làm việc
                  </Badge>
                ) : post.interviewedOnly ? (
                  <Badge size="xs" color="neutral" leftSection={<IconShieldCheck size={11} />}>
                    Đã phỏng vấn
                  </Badge>
                ) : null}
              </Group>
              <Text size="xs" c="dimmed">
                {post.authorUniversity} • {formatDateVi(post.createdAt)}
              </Text>
            </Stack>
          </Group>

          <Badge color={POST_TYPE_META[post.type].color}>{POST_TYPE_META[post.type].label}</Badge>
        </Group>

        {company ? (
          <Group gap="xs">
            <Button
              component={Link}
              href={jobIdForCompany ? `/jobs/${jobIdForCompany}` : '/'}
              size="xs"
              variant="light"
              color="brand"
              leftSection={<IconBuildingStore size={14} />}
            >
              {company.name} ({company.district})
            </Button>
          </Group>
        ) : null}

        <Title order={2} size="h4">
          {post.title}
        </Title>
        <Text size="sm">{post.content}</Text>

        {post.criteriaRatings && overallRating !== null ? (
          <Stack gap="xs">
            <Group gap="xs" align="center">
              <Badge
                color="warning"
                leftSection={<IconStarFilled size={12} />}
                className="app-tabular"
              >
                {overallRating.toFixed(1)} / 5 sao
              </Badge>
              <Rating value={overallRating} fractions={2} readOnly size="sm" color="warning" />
            </Group>
            <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
              {CRITERIA_RATING_ITEMS.map(({ key, label }) => {
                const value = post.criteriaRatings?.[key];
                return typeof value === 'number' ? (
                  <Group key={key} gap="xs">
                    <Text size="xs" c="dimmed">
                      {label}:
                    </Text>
                    <Rating value={value} readOnly size="xs" color="warning" />
                    <Text size="xs" fw={600} className="app-tabular">
                      {value}/5
                    </Text>
                  </Group>
                ) : null;
              })}
            </SimpleGrid>
          </Stack>
        ) : null}

        {post.evidenceImages.length > 0 ? (
          <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="xs">
            {post.evidenceImages.map((imgUrl, idx) => (
              <UnstyledButton
                key={`${imgUrl.slice(0, 48)}-${imgUrl.slice(-16)}-${idx}`}
                onClick={() => onZoomImage(post.evidenceImages, idx)}
                className={classes.evidenceButton}
                aria-label={`Phóng to ảnh minh chứng ${idx + 1}`}
              >
                <Image
                  src={imgUrl}
                  fallbackSrc={PHOTO_FALLBACK}
                  radius="sm"
                  fit="cover"
                  loading="lazy"
                  decoding="async"
                  className={classes.mediaThumb4x3}
                  alt={`Ảnh minh chứng ${idx + 1}`}
                />
              </UnstyledButton>
            ))}
          </SimpleGrid>
        ) : null}

        <Group justify="space-between" wrap="wrap" gap="xs">
          <Button
            size="xs"
            variant={post.helpfulByMe ? 'filled' : 'light'}
            color="success"
            leftSection={<IconThumbUp size={14} />}
            disabled={isTogglingHelpful}
            onClick={() => onToggleHelpful(post.id)}
          >
            Hữu ích ({post.helpfulCount})
          </Button>

          {post.authorId !== currentStudentId ? (
            <Button
              size="xs"
              variant="light"
              color="brand"
              leftSection={<IconMessageCircle size={14} />}
              loading={isMessagingAuthor}
              onClick={() => onMessageAuthor(post)}
            >
              Nhắn tin
            </Button>
          ) : null}
        </Group>

        <Divider />

        <Stack gap="xs">
          <Text size="xs" fw={600} c="dimmed">
            Bình luận ({post.comments.length})
          </Text>

          {post.comments.map((cmt) => (
            <Paper key={cmt.id} withBorder p="xs" radius="sm" bg="var(--app-bg-subtle)">
              <Group justify="space-between" gap="xs">
                <Text size="xs" fw={700}>
                  {cmt.authorName}
                </Text>
                <Text size="xs" c="dimmed">
                  {cmt.authorUniversity}
                </Text>
              </Group>
              <Text size="xs" mt={2}>
                {cmt.content}
              </Text>
            </Paper>
          ))}

          <Group gap="xs" wrap="nowrap">
            <TextInput
              flex={1}
              size="xs"
              placeholder="Viết bình luận hoặc câu hỏi của bạn..."
              value={commentDraft}
              disabled={isSendingComment}
              onChange={(e) => setCommentDraft(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submitComment();
                }
              }}
            />
            <Button
              size="xs"
              variant="light"
              leftSection={<IconSend size={13} />}
              loading={isSendingComment}
              onClick={() => {
                void submitComment();
              }}
            >
              Gửi
            </Button>
          </Group>
        </Stack>
      </Stack>
    </Card>
  );
});

export function CommunityFeedView({
  profile,
  initialPosts,
  initialHasMore = false,
  companies,
  anchorZones,
  jobIdByCompanyId,
  initialCompose,
  initialCompanyId,
  initialPostId,
}: Readonly<CommunityFeedViewProps>) {
  const router = useRouter();
  const [prevInitialPosts, setPrevInitialPosts] = useState<CommunityPost[]>(initialPosts);
  const [prevInitialHasMore, setPrevInitialHasMore] = useState<boolean>(initialHasMore);
  const [posts, setPosts] = useState<CommunityPost[]>(initialPosts);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [requiresServerQuery, setRequiresServerQuery] = useState<boolean>(initialHasMore);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isLoadingFeed, setIsLoadingFeed] = useState(false);
  const [prevInitialCompose, setPrevInitialCompose] = useState<string | undefined>(initialCompose);
  const [composerOpened, setComposerOpened] = useState<boolean>(Boolean(initialCompose));
  const [hasOpenedComposer, setHasOpenedComposer] = useState<boolean>(Boolean(initialCompose));
  const [prevInitialCompanyId, setPrevInitialCompanyId] = useState<string | undefined>(
    initialCompanyId
  );
  const [companyFilterId, setCompanyFilterId] = useState<string>(initialCompanyId ?? '');
  const [query, setQuery] = useState('');
  const [sortFilter, setSortFilter] = useState<CommunitySortFilter>('newest');
  const [debouncedQuery] = useDebouncedValue(query, 200);
  const [sendingCommentPostId, setSendingCommentPostId] = useState<string | null>(null);
  const [togglingHelpfulPostId, setTogglingHelpfulPostId] = useState<string | null>(null);
  const [messagingPostId, setMessagingPostId] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    images: string[];
    index: number;
  } | null>(null);

  const postsRef = useRef<CommunityPost[]>(posts);
  const togglingHelpfulRef = useRef<string | null>(togglingHelpfulPostId);
  const feedAbortRef = useRef<AbortController | null>(null);
  const lastServerQueryKeyRef = useRef<string>(`${initialCompanyId ?? ''}|newest|`);

  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  useEffect(() => {
    togglingHelpfulRef.current = togglingHelpfulPostId;
  }, [togglingHelpfulPostId]);

  useEffect(
    () => () => {
      feedAbortRef.current?.abort();
    },
    []
  );

  if (initialPosts !== prevInitialPosts || initialHasMore !== prevInitialHasMore) {
    setPrevInitialPosts(initialPosts);
    setPrevInitialHasMore(initialHasMore);
    setPosts(initialPosts);
    setHasMore(initialHasMore);
    if (initialHasMore) {
      setRequiresServerQuery(true);
    }
  }

  if (initialCompose !== prevInitialCompose) {
    setPrevInitialCompose(initialCompose);
    if (initialCompose) {
      setHasOpenedComposer(true);
      setComposerOpened(true);
    }
  }

  if (initialCompanyId !== prevInitialCompanyId) {
    setPrevInitialCompanyId(initialCompanyId);
    setCompanyFilterId(initialCompanyId ?? '');
  }

  const companyMap = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const activeCompanyFilter = companyFilterId ? companyMap.get(companyFilterId) : undefined;
  const composerMode = resolveComposerMode(initialCompose);

  const fetchCommunityPage = useCallback(
    async (options: {
      companyId?: string;
      sort: CommunitySortFilter;
      q: string;
      offset: number;
      append: boolean;
    }) => {
      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;

      if (options.append) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingFeed(true);
      }

      try {
        const url = buildCommunityApiUrl({
          companyId: options.companyId,
          sort: options.sort,
          q: options.q,
          offset: options.offset,
          limit: COMMUNITY_FEED_PAGE_SIZE,
        });
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          throw new Error('Không thể tải danh sách bài viết.');
        }
        const data = (await response.json()) as CommunityApiResponse;
        if (controller.signal.aborted) {
          return;
        }

        if (options.append) {
          setPosts((prev) => {
            const seen = new Set(prev.map((item) => item.id));
            const uniqueIncoming = data.posts.filter((item) => !seen.has(item.id));
            return [...prev, ...uniqueIncoming];
          });
        } else {
          setPosts(data.posts);
        }
        setHasMore(Boolean(data.hasMore));
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        if (controller.signal.aborted) {
          return;
        }
        notifications.show({
          title: 'Tải bài viết thất bại',
          message: error instanceof Error ? error.message : 'Đã có lỗi kết nối. Vui lòng thử lại.',
          color: 'danger',
        });
      } finally {
        if (feedAbortRef.current === controller) {
          setIsLoadingMore(false);
          setIsLoadingFeed(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const queryKey = `${companyFilterId}|${sortFilter}|${debouncedQuery.trim()}`;
    if (queryKey === lastServerQueryKeyRef.current) {
      return;
    }
    if (!requiresServerQuery) {
      return;
    }
    lastServerQueryKeyRef.current = queryKey;
    const timer = window.setTimeout(() => {
      void fetchCommunityPage({
        companyId: companyFilterId || undefined,
        sort: sortFilter,
        q: debouncedQuery,
        offset: 0,
        append: false,
      });
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [companyFilterId, sortFilter, debouncedQuery, requiresServerQuery, fetchCommunityPage]);

  const filteredPosts = useMemo(() => {
    if (requiresServerQuery) {
      return posts;
    }

    const q = debouncedQuery.trim().toLowerCase();
    const matched = posts.filter((post) => {
      if (companyFilterId && post.companyId !== companyFilterId) {
        return false;
      }

      if (sortFilter === 'questions' && post.type !== 'question') {
        return false;
      }

      if (sortFilter === 'warnings') {
        const rating = post.criteriaRatings ? computePostOverallRating(post.criteriaRatings) : 0;
        const isWarningOrLowRated = post.type === 'warning' || (rating > 0 && rating <= 2.5);
        if (!isWarningOrLowRated) {
          return false;
        }
      }

      if (q) {
        const companyName = post.companyId ? (companyMap.get(post.companyId)?.name ?? '') : '';
        const haystack =
          `${post.title} ${post.content} ${post.authorName} ${companyName}`.toLowerCase();
        return haystack.includes(q);
      }

      return true;
    });

    return [...matched].sort((a, b) => {
      if (sortFilter === 'rating-desc') {
        const ra = a.criteriaRatings ? computePostOverallRating(a.criteriaRatings) : -1;
        const rb = b.criteriaRatings ? computePostOverallRating(b.criteriaRatings) : -1;
        if (rb !== ra) {
          return rb - ra;
        }
      }
      if (sortFilter === 'rating-asc') {
        const ra =
          a.type === 'warning'
            ? 0
            : a.criteriaRatings
              ? computePostOverallRating(a.criteriaRatings)
              : 6;
        const rb =
          b.type === 'warning'
            ? 0
            : b.criteriaRatings
              ? computePostOverallRating(b.criteriaRatings)
              : 6;
        if (ra !== rb) {
          return ra - rb;
        }
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [posts, companyFilterId, debouncedQuery, companyMap, sortFilter, requiresServerQuery]);

  const handleOpenComposer = useCallback(() => {
    setHasOpenedComposer(true);
    setComposerOpened(true);
  }, []);

  const handleCloseComposer = useCallback(() => {
    setComposerOpened(false);
    if (initialCompose) {
      replaceUrlWithoutNavigation(
        buildCommunityUrl({
          companyId: companyFilterId || undefined,
          postId: initialPostId,
        })
      );
    }
  }, [initialCompose, companyFilterId, initialPostId]);

  const handleClearCompanyFilter = useCallback(() => {
    setCompanyFilterId('');
    if (initialCompanyId) {
      setRequiresServerQuery(true);
    }
    replaceUrlWithoutNavigation(buildCommunityUrl({ postId: initialPostId }));
  }, [initialCompanyId, initialPostId]);

  const handleToggleHelpful = useCallback(async (postId: string) => {
    if (togglingHelpfulRef.current === postId) {
      return;
    }
    const target = postsRef.current.find((p) => p.id === postId);
    if (!target) {
      return;
    }

    const prevByMe = Boolean(target.helpfulByMe);
    const prevCount = target.helpfulCount;
    const optimisticByMe = !prevByMe;
    const optimisticCount = Math.max(0, prevCount + (optimisticByMe ? 1 : -1));

    togglingHelpfulRef.current = postId;
    setTogglingHelpfulPostId(postId);
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId
          ? { ...post, helpfulByMe: optimisticByMe, helpfulCount: optimisticCount }
          : post
      )
    );

    try {
      const result = await toggleHelpfulAction(postId);
      if (!result.ok) {
        setPosts((prev) =>
          prev.map((post) =>
            post.id === postId ? { ...post, helpfulByMe: prevByMe, helpfulCount: prevCount } : post
          )
        );
        notifications.show({
          title: 'Không thể cập nhật bình chọn',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? {
                ...post,
                helpfulByMe: result.data.helpfulByMe,
                helpfulCount: result.data.helpfulCount,
              }
            : post
        )
      );
    } catch {
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId ? { ...post, helpfulByMe: prevByMe, helpfulCount: prevCount } : post
        )
      );
      notifications.show({
        title: 'Không thể cập nhật bình chọn',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      togglingHelpfulRef.current = null;
      setTogglingHelpfulPostId(null);
    }
  }, []);

  const handleSendComment = useCallback(
    async (postId: string, rawContent: string): Promise<boolean> => {
      const trimmed = rawContent.trim();
      if (!trimmed) {
        return false;
      }
      if (trimmed.length < 2) {
        notifications.show({
          title: 'Bình luận quá ngắn',
          message: 'Bình luận cần ít nhất 2 ký tự.',
          color: 'danger',
        });
        return false;
      }

      setSendingCommentPostId(postId);
      try {
        const result = await addCommentAction({ postId, content: trimmed });
        if (!result.ok) {
          notifications.show({
            title: 'Không thể gửi bình luận',
            message: result.error,
            color: 'danger',
          });
          return false;
        }

        setPosts((prev) =>
          prev.map((post) =>
            post.id === postId
              ? {
                  ...post,
                  comments: [
                    ...post.comments,
                    {
                      id: result.data.commentId,
                      authorName: profile.fullName,
                      authorUniversity: profile.university,
                      content: trimmed,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : post
          )
        );
        return true;
      } catch {
        notifications.show({
          title: 'Không thể gửi bình luận',
          message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
          color: 'danger',
        });
        return false;
      } finally {
        setSendingCommentPostId(null);
      }
    },
    [profile.fullName, profile.university]
  );

  const handleMessageAuthor = useCallback(
    async (post: CommunityPost) => {
      setMessagingPostId(post.id);
      try {
        const result = await openOrCreateThreadAction({
          peerId: post.authorId,
          contextPostId: post.id,
          ...(post.companyId ? { contextCompanyId: post.companyId } : {}),
        });
        if (!result.ok) {
          notifications.show({
            title: 'Không thể mở cuộc trò chuyện',
            message: result.error,
            color: 'danger',
          });
          return;
        }
        router.push(`/messages?threadId=${result.data.threadId}`);
      } catch {
        notifications.show({
          title: 'Không thể mở cuộc trò chuyện',
          message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
          color: 'danger',
        });
      } finally {
        setMessagingPostId(null);
      }
    },
    [router]
  );

  const handleZoomImage = useCallback((images: string[], index: number) => {
    setLightboxState({ images, index });
  }, []);

  const handleLoadMore = useCallback(() => {
    if (isLoadingMore || isLoadingFeed || !hasMore) {
      return;
    }
    setRequiresServerQuery(true);
    void fetchCommunityPage({
      companyId: companyFilterId || undefined,
      sort: sortFilter,
      q: debouncedQuery,
      offset: postsRef.current.length,
      append: true,
    });
  }, [
    isLoadingMore,
    isLoadingFeed,
    hasMore,
    fetchCommunityPage,
    companyFilterId,
    sortFilter,
    debouncedQuery,
  ]);

  return (
    <Stack gap="md">
      <Group gap="sm" wrap="wrap">
        <TextInput
          flex={1}
          miw={220}
          placeholder="Tìm theo nội dung, tên công ty, người đăng..."
          leftSection={<IconSearch size={16} />}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
        <Select
          aria-label="Lọc và sắp xếp bài viết"
          w={{ base: '100%', sm: 240 }}
          leftSection={<IconFilter size={16} />}
          value={sortFilter}
          onChange={(v) => setSortFilter((v as CommunitySortFilter) || 'newest')}
          allowDeselect={false}
          data={[
            { value: 'newest', label: 'Mới nhất' },
            { value: 'rating-desc', label: 'Từ 5 sao trở xuống' },
            { value: 'rating-asc', label: 'Từ 1 sao trở lên' },
            { value: 'questions', label: 'Hỏi đáp' },
            { value: 'warnings', label: 'Chỉ hiện cảnh báo / phốt' },
          ]}
        />
        <Button leftSection={<IconPlus size={17} />} onClick={handleOpenComposer}>
          Đăng bài
        </Button>
      </Group>

      {activeCompanyFilter ? (
        <Group gap="xs">
          <Badge
            size="lg"
            variant="light"
            color="brand"
            leftSection={<IconBuildingStore size={14} />}
            rightSection={
              <CloseButton
                size="xs"
                aria-label={`Bỏ lọc cơ sở ${activeCompanyFilter.name}`}
                onClick={handleClearCompanyFilter}
              />
            }
          >
            Đang lọc cơ sở: {activeCompanyFilter.name}
          </Badge>
        </Group>
      ) : null}

      <Stack gap="md">
        {filteredPosts.length === 0 ? (
          <Card p="lg">
            <Text size="sm" c="dimmed" ta="center">
              Chưa có bài viết nào phù hợp với từ khóa tìm kiếm.
            </Text>
          </Card>
        ) : (
          filteredPosts.map((post) => (
            <CommunityPostCard
              key={post.id}
              post={post}
              company={post.companyId ? companyMap.get(post.companyId) : undefined}
              jobIdForCompany={post.companyId ? jobIdByCompanyId[post.companyId] : undefined}
              isFocused={initialPostId === post.id}
              currentStudentId={profile.id}
              isSendingComment={sendingCommentPostId === post.id}
              isTogglingHelpful={togglingHelpfulPostId === post.id}
              isMessagingAuthor={messagingPostId === post.id}
              onSendComment={handleSendComment}
              onToggleHelpful={handleToggleHelpful}
              onMessageAuthor={handleMessageAuthor}
              onZoomImage={handleZoomImage}
            />
          ))
        )}

        {hasMore ? (
          <Group justify="center">
            <Button
              variant="light"
              color="brand"
              loading={isLoadingMore}
              disabled={isLoadingFeed}
              onClick={handleLoadMore}
            >
              Tải thêm bài viết
            </Button>
          </Group>
        ) : null}
      </Stack>

      {hasOpenedComposer ? (
        <PostComposerModal
          opened={composerOpened}
          onClose={handleCloseComposer}
          companies={companies}
          anchorZones={anchorZones}
          prefillCompanyId={companyFilterId || undefined}
          initialMode={composerMode}
        />
      ) : null}

      {lightboxState ? (
        <ImageLightboxModal
          opened
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          altPrefix="Ảnh minh chứng thực tế"
          onClose={() => setLightboxState(null)}
        />
      ) : null}
    </Stack>
  );
}
