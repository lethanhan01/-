import { useMemo, useState } from 'react';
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
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Image,
  Modal,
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
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { PostComposerModal } from '../components/Modals/PostComposerModal';
import { PHOTO_FALLBACK } from '../data/seedData';
import {
  computePostOverallRating,
  CRITERIA_RATING_ITEMS,
  REPUTATION_TOOLTIP,
} from '../domain/jobLogic';
import { CommunityPost, Company, PostType } from '../domain/types';
import { useAppState } from '../state/AppStateContext';
import classes from './CommunityFeedPage.module.css';

const POST_TYPE_META: Record<PostType, { label: string; color: string }> = {
  review: { label: 'Đánh giá xác thực', color: 'success' },
  question: { label: 'Hỏi đáp kinh nghiệm', color: 'brand' },
  warning: { label: 'Cảnh báo lừa đảo', color: 'danger' },
};

function CommunityPostCard({
  post,
  company,
  jobIdForCompany,
  isFocused,
  currentStudentId,
  commentDraft,
  onDraftChange,
  onSendComment,
  onToggleHelpful,
  onMessageAuthor,
  onZoomImage,
}: Readonly<{
  post: CommunityPost;
  company: Company | undefined;
  jobIdForCompany: string | undefined;
  isFocused: boolean;
  currentStudentId: string;
  commentDraft: string;
  onDraftChange: (value: string) => void;
  onSendComment: () => void;
  onToggleHelpful: () => void;
  onMessageAuthor: () => void;
  onZoomImage: (url: string) => void;
}>) {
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
                {post.authorUniversity} • {new Date(post.createdAt).toLocaleDateString('vi-VN')}
              </Text>
            </Stack>
          </Group>

          <Badge color={POST_TYPE_META[post.type].color}>{POST_TYPE_META[post.type].label}</Badge>
        </Group>

        {company ? (
          <Group gap="xs">
            <Button
              component={Link}
              to={jobIdForCompany ? `/jobs/${jobIdForCompany}` : '/'}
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

        {post.criteriaRatings ? (
          <Stack gap="xs">
            <Group gap="xs" align="center">
              <Badge
                color="warning"
                leftSection={<IconStarFilled size={12} />}
                className="app-tabular"
              >
                {computePostOverallRating(post.criteriaRatings).toFixed(1)} / 5 sao
              </Badge>
              <Rating
                value={computePostOverallRating(post.criteriaRatings)}
                fractions={2}
                readOnly
                size="sm"
                color="warning"
              />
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
                key={`${imgUrl.slice(0, 48)}-${imgUrl.slice(-16)}`}
                onClick={() => onZoomImage(imgUrl)}
                className={classes.evidenceButton}
                aria-label={`Phóng to ảnh minh chứng ${idx + 1}`}
              >
                <Image
                  src={imgUrl}
                  fallbackSrc={PHOTO_FALLBACK}
                  h={120}
                  radius="sm"
                  fit="cover"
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
            onClick={onToggleHelpful}
          >
            Hữu ích ({post.helpfulCount})
          </Button>

          {post.authorId !== currentStudentId ? (
            <Button
              size="xs"
              variant="light"
              color="brand"
              leftSection={<IconMessageCircle size={14} />}
              onClick={onMessageAuthor}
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
              onChange={(e) => onDraftChange(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onSendComment();
                }
              }}
            />
            <Button
              size="xs"
              variant="light"
              leftSection={<IconSend size={13} />}
              onClick={onSendComment}
            >
              Gửi
            </Button>
          </Group>
        </Stack>
      </Stack>
    </Card>
  );
}

export function CommunityFeedPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { state, derived, actions } = useAppState();

  const initialCompose = searchParams.get('compose');
  const initialCompanyId = searchParams.get('companyId') || '';
  const focusedPostId = searchParams.get('postId');

  const [composerOpened, { open: openComposer, close: closeComposer }] = useDisclosure(
    Boolean(initialCompose)
  );
  const [query, setQuery] = useState('');
  const [sortFilter, setSortFilter] = useState<
    'newest' | 'rating-desc' | 'rating-asc' | 'warnings'
  >('newest');
  const [debouncedQuery] = useDebouncedValue(query, 200);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const companyMap = useMemo(
    () => new Map(state.companies.map((c) => [c.id, c])),
    [state.companies]
  );

  const firstJobByCompany = useMemo(() => {
    const map = new Map<string, string>();
    for (const job of derived.canonicalJobs) {
      if (!map.has(job.companyId)) {
        map.set(job.companyId, job.id);
      }
    }
    return map;
  }, [derived.canonicalJobs]);

  const filteredPosts = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const matched = state.posts.filter((post) => {
      if (post.type === 'question') {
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
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [state.posts, debouncedQuery, companyMap, sortFilter]);

  const handleOpenComposer = () => {
    openComposer();
  };

  const handleCloseComposer = () => {
    closeComposer();
    if (searchParams.get('compose')) {
      const next = new URLSearchParams(searchParams);
      next.delete('compose');
      setSearchParams(next, { replace: true });
    }
  };

  const handleMessageAuthor = (postId: string) => {
    const post = state.posts.find((p) => p.id === postId);
    if (!post) {
      return;
    }
    const companyName = post.companyId ? companyMap.get(post.companyId)?.name : undefined;
    const peerRoleLabel = companyName
      ? `${post.authorUniversity} • ${companyName}`
      : post.authorUniversity;
    const threadId = actions.openOrCreateThread({
      peerId: post.authorId,
      peerName: post.authorName,
      peerRoleLabel,
      peerHasReviewed: post.type === 'review',
      contextPostId: post.id,
      contextCompanyId: post.companyId,
    });
    void navigate(`/messages?threadId=${threadId}`);
  };

  const handleSendComment = (postId: string) => {
    const text = commentDrafts[postId] ?? '';
    if (!text.trim()) {
      return;
    }
    actions.addPostComment(postId, text);
    setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
  };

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
          aria-label="Lọc và sắp xếp đánh giá"
          w={{ base: '100%', sm: 230 }}
          leftSection={<IconFilter size={16} />}
          value={sortFilter}
          onChange={(v) =>
            setSortFilter((v as 'newest' | 'rating-desc' | 'rating-asc' | 'warnings') || 'newest')
          }
          allowDeselect={false}
          data={[
            { value: 'newest', label: 'Mới nhất' },
            { value: 'rating-desc', label: 'Từ 5 sao trở xuống' },
            { value: 'rating-asc', label: 'Từ 1 sao trở lên' },
            { value: 'warnings', label: 'Chỉ hiện cảnh báo / phốt' },
          ]}
        />
        <Button leftSection={<IconPlus size={17} />} onClick={handleOpenComposer}>
          Đăng đánh giá
        </Button>
      </Group>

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
              jobIdForCompany={post.companyId ? firstJobByCompany.get(post.companyId) : undefined}
              isFocused={focusedPostId === post.id}
              currentStudentId={state.profile.id}
              commentDraft={commentDrafts[post.id] ?? ''}
              onDraftChange={(val) => setCommentDrafts((prev) => ({ ...prev, [post.id]: val }))}
              onSendComment={() => handleSendComment(post.id)}
              onToggleHelpful={() => actions.toggleHelpfulPost(post.id)}
              onMessageAuthor={() => handleMessageAuthor(post.id)}
              onZoomImage={setZoomImageUrl}
            />
          ))
        )}
      </Stack>

      <PostComposerModal
        opened={composerOpened}
        onClose={handleCloseComposer}
        prefillCompanyId={initialCompanyId || undefined}
      />

      <Modal
        opened={Boolean(zoomImageUrl)}
        onClose={() => setZoomImageUrl(null)}
        size="lg"
        title="Ảnh minh chứng thực tế"
      >
        {zoomImageUrl ? (
          <Image src={zoomImageUrl} fallbackSrc={PHOTO_FALLBACK} radius="md" alt="Ảnh phóng to" />
        ) : null}
      </Modal>
    </Stack>
  );
}
