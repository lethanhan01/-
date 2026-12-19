'use client';

import '@mantine/dropzone/styles.css';

import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IconAward,
  IconCalendarTime,
  IconCheck,
  IconFileText,
  IconHelp,
  IconHistory,
  IconIdBadge2,
  IconMapPin,
  IconTrash,
  IconUpload,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  Group,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { Dropzone } from '@mantine/dropzone';
import { useForm } from '@mantine/form';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { computeFreeSummary, isWithinHanoiBounds, REPUTATION_TOOLTIP } from '@/domain/jobLogic';
import {
  blocksToBusyMap,
  busyMapToBlocks,
  createEmptyBusyMap,
  parseCsvSchedule,
  type ParsedSchedulePreview,
  parseIcsSchedule,
} from '@/domain/scheduleParser';
import {
  type ApplicationRecord,
  type BusyBlockInput,
  type BusyScheduleMap,
  type CommunityPost,
  type StudentAnchorPoint,
  type StudentProfile,
  WEEKDAYS,
  type Weekday,
} from '@/domain/types';
import { formatDateTimeVi } from '@/lib/format';
import {
  dispatchProfileTabSync,
  replaceUrlWithoutNavigation,
  subscribeProfileTabSync,
} from '@/lib/urlState';
import { saveBusyScheduleAction, updateProfileAction } from '@/server/actions/profile';
import classes from './ProfileScheduleView.module.css';

const AnchorPointModal = dynamic(
  () => import('@/components/Map/AnchorPointModal').then((m) => m.AnchorPointModal),
  { ssr: false }
);

const HOUR_MARKS = Array.from({ length: 25 }, (_, hour) => hour);

function resolveInitialBusySchedule(
  initialBusyBlocks?: BusyBlockInput[],
  initialBusySchedule?: BusyScheduleMap
): BusyScheduleMap {
  if (initialBusyBlocks) {
    return blocksToBusyMap(initialBusyBlocks);
  }
  return initialBusySchedule ?? createEmptyBusyMap();
}

export type ProfileTab = 'profile' | 'schedule' | 'history';

export interface ProfileScheduleViewProps {
  profile: StudentProfile;
  initialBusyBlocks?: BusyBlockInput[];
  initialBusySchedule?: BusyScheduleMap;
  applications: ApplicationRecord[];
  myPosts: CommunityPost[];
  initialTab: ProfileTab;
}

interface ProfileFormValues {
  fullName: string;
  university: string;
  major: string;
  yearLabel: string;
  phone: string;
  email: string;
  skills: string[];
  bio: string;
}

const WEEKDAY_NAME: Record<Weekday, string> = {
  mon: 'Thứ 2',
  tue: 'Thứ 3',
  wed: 'Thứ 4',
  thu: 'Thứ 5',
  fri: 'Thứ 6',
  sat: 'Thứ 7',
  sun: 'Chủ nhật',
};

function formatScheduleMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function normalizeTab(value: string | null): ProfileTab {
  if (value === 'schedule' || value === 'history') {
    return value;
  }
  return 'profile';
}

function ProfileTabPanel({
  profile,
  saving,
  onSaveProfile,
  onOpenAnchorModal,
}: Readonly<{
  profile: StudentProfile;
  saving: boolean;
  onSaveProfile: (values: ProfileFormValues) => Promise<void>;
  onOpenAnchorModal: () => void;
}>) {
  const form = useForm<ProfileFormValues>({
    mode: 'uncontrolled',
    initialValues: {
      fullName: profile.fullName,
      university: profile.university,
      major: profile.major,
      yearLabel: profile.yearLabel,
      phone: profile.phone,
      email: profile.email,
      skills: profile.skills,
      bio: profile.bio,
    },
    validate: {
      fullName: (v) => (v.trim().length < 2 ? 'Vui lòng nhập họ tên' : null),
      university: (v) => (v.trim().length < 3 ? 'Vui lòng nhập tên trường' : null),
      phone: (v) => (v.trim().length < 9 ? 'Số điện thoại không hợp lệ' : null),
    },
  });

  return (
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
      <Card p="md">
        <Box
          component="form"
          onSubmit={form.onSubmit((values) => {
            void onSaveProfile(values);
          })}
          noValidate
        >
          <Stack gap="sm">
            <Title order={2} size="h4">
              Thông tin ứng tuyển
            </Title>
            <TextInput
              withAsterisk
              label="Họ và tên"
              key={form.key('fullName')}
              {...form.getInputProps('fullName')}
            />
            <TextInput
              withAsterisk
              label="Trường Đại học / Cao đẳng"
              key={form.key('university')}
              {...form.getInputProps('university')}
            />
            <SimpleGrid cols={2} spacing="sm">
              <TextInput
                label="Chuyên ngành"
                key={form.key('major')}
                {...form.getInputProps('major')}
              />
              <TextInput
                label="Năm học"
                key={form.key('yearLabel')}
                {...form.getInputProps('yearLabel')}
              />
            </SimpleGrid>
            <SimpleGrid cols={2} spacing="sm">
              <TextInput
                withAsterisk
                label="Số điện thoại"
                key={form.key('phone')}
                {...form.getInputProps('phone')}
              />
              <TextInput
                readOnly
                variant="filled"
                label="Email"
                key={form.key('email')}
                {...form.getInputProps('email')}
              />
            </SimpleGrid>
            <TagsInput
              label="Kỹ năng & Kinh nghiệm cơ bản"
              placeholder="Nhập kỹ năng rồi nhấn Enter"
              key={form.key('skills')}
              {...form.getInputProps('skills')}
            />
            <Textarea
              label="Giới thiệu ngắn"
              minRows={3}
              key={form.key('bio')}
              {...form.getInputProps('bio')}
            />
            <Group justify="flex-end">
              <Button type="submit" loading={saving}>
                Lưu
              </Button>
            </Group>
          </Stack>
        </Box>
      </Card>

      <Stack gap="md">
        <Card p="md">
          <Stack gap="sm">
            <Group justify="space-between" wrap="wrap" gap="xs">
              <Group gap="xs">
                <IconMapPin size={18} />
                <Title order={2} size="h4">
                  Điểm neo tìm việc
                </Title>
              </Group>
              <Button
                size="xs"
                variant={profile.anchorPoint ? 'light' : 'filled'}
                color="brand"
                leftSection={<IconMapPin size={14} />}
                onClick={onOpenAnchorModal}
              >
                {profile.anchorPoint ? 'Đổi điểm neo' : 'Đặt điểm neo'}
              </Button>
            </Group>
            {profile.anchorPoint ? (
              <Stack gap={4}>
                <Text size="sm" fw={600}>
                  {profile.anchorPoint.label}
                </Text>
                <Group gap="xs" wrap="wrap">
                  <Badge size="xs" variant="light" color="neutral" className="app-tabular">
                    {profile.anchorPoint.lat.toFixed(5)}, {profile.anchorPoint.lng.toFixed(5)}
                  </Badge>
                  {!isWithinHanoiBounds(profile.anchorPoint.lat, profile.anchorPoint.lng) ? (
                    <Badge size="xs" variant="light" color="warning">
                      Ngoài khu vực Hà Nội
                    </Badge>
                  ) : null}
                </Group>
              </Stack>
            ) : (
              <Text size="xs" c="dimmed">
                Chưa thiết lập điểm neo. Đặt tọa độ trường học hoặc phòng trọ để hệ thống tính
                khoảng cách và lọc việc làm quanh khu vực của bạn.
              </Text>
            )}
          </Stack>
        </Card>

        <Card p="md" bg="var(--app-bg-subtle)">
          <Stack gap="sm">
            <Group gap="xs">
              <IconIdBadge2 size={18} />
              <Title order={2} size="h4">
                Xem trước Thẻ hồ sơ chia sẻ (MH-05)
              </Title>
            </Group>
            <Text size="xs" c="dimmed">
              Thẻ này có thể gửi nhanh 1 chạm khi trò chuyện trao đổi kinh nghiệm với các sinh viên
              khác ở MH-05.
            </Text>
            <Card p="md">
              <Stack gap="xs">
                <Group justify="space-between">
                  <Text fw={700}>{profile.fullName}</Text>
                  <Badge color="success">{profile.yearLabel}</Badge>
                </Group>
                <Text size="xs" c="dimmed">
                  {profile.university} • {profile.major}
                </Text>
                <Text size="sm">{profile.bio}</Text>
                <Group gap={6} wrap="wrap">
                  {profile.skills.map((skill) => (
                    <Badge key={skill} size="xs" color="brand">
                      {skill}
                    </Badge>
                  ))}
                </Group>
              </Stack>
            </Card>
          </Stack>
        </Card>
      </Stack>
    </SimpleGrid>
  );
}

const WeeklyScheduleGrid = memo(function WeeklyScheduleGrid({
  rangeDay,
  busyRangesByDay,
  onSelectDay,
}: Readonly<{
  rangeDay: Weekday;
  busyRangesByDay: Record<Weekday, { start: number; end: number }[]>;
  onSelectDay: (day: Weekday) => void;
}>) {
  return (
    <Table.ScrollContainer minWidth={700}>
      <Box className={classes.scheduleViewport}>
        <Box className={classes.timeHeader} />
        {WEEKDAYS.map((day) => (
          <UnstyledButton
            key={day.key}
            className={classes.dayHeader}
            mod={{ selected: rangeDay === day.key }}
            aria-label={`Chọn ngày ${day.label} để chỉnh sửa giờ bận`}
            aria-pressed={rangeDay === day.key}
            onClick={() => onSelectDay(day.key)}
          >
            <Text ta="center" size="sm" fw={700}>
              {day.label}
            </Text>
          </UnstyledButton>
        ))}
        <Box className={classes.timeLabels}>
          {HOUR_MARKS.map((hour) => (
            <Text
              key={hour}
              className={classes.timeLabel}
              size="xs"
              c="dimmed"
              ta="right"
              top={`${(hour / 24) * 100}%`}
            >
              {String(hour).padStart(2, '0')}:00
            </Text>
          ))}
        </Box>
        <Box className={classes.dayGrid}>
          {WEEKDAYS.map((day) => (
            <Box key={day.key} className={classes.dayLane}>
              {HOUR_MARKS.map((hour) => (
                <Box key={hour} className={classes.hourLine} top={`${(hour / 24) * 100}%`} />
              ))}
              {busyRangesByDay[day.key].map((range) => (
                <Tooltip
                  key={`${range.start}-${range.end}`}
                  label={`${day.label}: ${formatScheduleMinute(range.start)} - ${formatScheduleMinute(range.end)} (giờ bận)`}
                  withArrow
                  multiline
                >
                  <Box
                    className={classes.busyBlock}
                    top={`${(range.start / 1440) * 100}%`}
                    h={`${((range.end - range.start) / 1440) * 100}%`}
                    aria-label={`Giờ bận ${day.label} ${formatScheduleMinute(range.start)} đến ${formatScheduleMinute(range.end)}`}
                  />
                </Tooltip>
              ))}
            </Box>
          ))}
        </Box>
      </Box>
    </Table.ScrollContainer>
  );
});

function ScheduleTabPanel({
  busySchedule,
  freeSummary,
  saving,
  onApplyBusySchedule,
}: Readonly<{
  busySchedule: BusyScheduleMap;
  freeSummary: ReturnType<typeof computeFreeSummary>;
  saving: boolean;
  onApplyBusySchedule: (nextMap: BusyScheduleMap, successMessage?: string) => Promise<boolean>;
}>) {
  const [parsedPreview, setParsedPreview] = useState<ParsedSchedulePreview | null>(null);
  const [rangeDay, setRangeDay] = useState<Weekday>('mon');
  const [rangeStart, setRangeStart] = useState('07:20');
  const [rangeEnd, setRangeEnd] = useState('08:30');

  const parseTimeToMinute = (value: string) => {
    const match = /^(\d{2}):(\d{2})$/.exec(value);
    if (!match) {
      return null;
    }
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 24 || minutes > 59) {
      return null;
    }
    const minute = hours * 60 + minutes;
    return minute >= 0 && minute <= 1440 ? minute : null;
  };

  const busyRangesByDay = useMemo(() => {
    const grouped: Record<Weekday, { start: number; end: number }[]> = {
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    };
    for (const block of busyMapToBlocks(busySchedule)) {
      grouped[block.weekday].push({ start: block.startMinute, end: block.endMinute });
    }
    return grouped;
  }, [busySchedule]);

  const selectedDayRanges = busyRangesByDay[rangeDay];

  const handleAddBusyRange = () => {
    const start = parseTimeToMinute(rangeStart);
    const end = parseTimeToMinute(rangeEnd);
    if (start === null || end === null || end <= start) {
      notifications.show({
        title: 'Khung giờ không hợp lệ',
        message: 'Giờ kết thúc phải sau giờ bắt đầu.',
        color: 'danger',
      });
      return;
    }
    const next = { ...busySchedule, [rangeDay]: [...(busySchedule[rangeDay] ?? [])] };
    const set = new Set(next[rangeDay]);
    for (let minute = start; minute < end; minute += 1) {
      set.add(minute);
    }
    next[rangeDay] = Array.from(set).sort((a, b) => a - b);
    void onApplyBusySchedule(next);
  };

  const handleRemoveBusyRange = (day: Weekday, start: number, end: number) => {
    void onApplyBusySchedule({
      ...busySchedule,
      [day]: (busySchedule[day] ?? []).filter((minute) => minute < start || minute >= end),
    });
  };

  const handleDropSchedule = async (files: File[]) => {
    const file = files[0];
    if (!file) {
      return;
    }
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.ics')) {
        const content = await file.text();
        setParsedPreview(parseIcsSchedule(content));
        return;
      }
      if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
        const content = await file.text();
        setParsedPreview(parseCsvSchedule(content));
        return;
      }
      notifications.show({
        title: 'Định dạng tệp không hỗ trợ',
        message: 'Chỉ hỗ trợ nhập thời khóa biểu từ tệp .ics hoặc .csv.',
        color: 'danger',
      });
    } catch {
      notifications.show({
        title: 'Không đọc được thời khóa biểu',
        message: 'Vui lòng thử lại với tệp .ics hoặc .csv hợp lệ.',
        color: 'danger',
      });
    }
  };

  const handleApplyParsed = async () => {
    if (!parsedPreview) {
      return;
    }
    const ok = await onApplyBusySchedule(
      parsedPreview.busyMap,
      'Hệ thống đã tính lại khung giờ rảnh và đồng bộ với Bản đồ việc làm MH-01.'
    );
    if (ok) {
      setParsedPreview(null);
    }
  };

  return (
    <Stack gap="md">
      <Card p="md">
        <Stack gap="sm">
          <Group justify="space-between" wrap="wrap">
            <Stack gap={2}>
              <Title order={2} size="h4">
                Nhập thời khóa biểu
              </Title>
              <Text size="xs" c="dimmed">
                Tải lên tệp `.ics` hoặc `.csv` để đọc tự động, sau đó chỉnh tay trực tiếp trên lưới
                tuần.
              </Text>
            </Stack>
            <Group gap="xs">
              <Button
                size="xs"
                variant="default"
                color="danger"
                leftSection={<IconTrash size={15} />}
                disabled={saving}
                onClick={() => {
                  void onApplyBusySchedule(
                    createEmptyBusyMap(),
                    'Đã xóa toàn bộ khung giờ bận trên lưới tuần.'
                  );
                }}
              >
                Xóa hết giờ bận
              </Button>
            </Group>
          </Group>

          <Dropzone
            onDrop={(files) => {
              void handleDropSchedule(files);
            }}
            onReject={() => {
              notifications.show({
                title: 'Tệp không hợp lệ',
                message: 'Chỉ hỗ trợ tệp .ics hoặc .csv dung lượng tối đa 5MB.',
                color: 'danger',
              });
            }}
            accept={{
              'text/csv': ['.csv'],
              'text/calendar': ['.ics'],
              'text/plain': ['.csv', '.ics'],
            }}
            maxSize={5 * 1024 ** 2}
            disabled={saving}
          >
            <Group justify="center" gap="sm" mih={72} className={classes.dropzoneInner}>
              <Dropzone.Accept>
                <IconUpload size={24} />
              </Dropzone.Accept>
              <Dropzone.Reject>
                <IconX size={24} />
              </Dropzone.Reject>
              <Dropzone.Idle>
                <IconCalendarTime size={24} />
              </Dropzone.Idle>
              <Stack gap={2}>
                <Text size="sm" fw={600}>
                  Kéo thả file `.ics` hoặc `.csv` lịch học tại đây
                </Text>
                <Text size="xs" c="dimmed">
                  Hỗ trợ định dạng CSV `T2,07:30,11:30,Tên môn` hoặc lịch Google Calendar `.ics`.
                </Text>
              </Stack>
            </Group>
          </Dropzone>

          {parsedPreview ? (
            <Alert color="brand" title="Kết quả đọc thời khóa biểu">
              <Stack gap="xs">
                <Text size="xs">
                  Đã nhận diện {parsedPreview.subjects.length} khung tiết học bận (nguồn:{' '}
                  {parsedPreview.source.toUpperCase()}):
                </Text>
                <Group gap="xs" wrap="wrap">
                  {parsedPreview.subjects.map((sub) => (
                    <Badge
                      key={`${sub.day}-${sub.startHour}-${sub.endHour}-${sub.title}`}
                      color="warning"
                    >
                      {WEEKDAY_NAME[sub.day]} {sub.startHour}h-{sub.endHour}h: {sub.title}
                    </Badge>
                  ))}
                </Group>
                <Group justify="flex-end">
                  <Button
                    size="xs"
                    variant="default"
                    disabled={saving}
                    onClick={() => setParsedPreview(null)}
                  >
                    Bỏ qua
                  </Button>
                  <Button
                    size="xs"
                    color="success"
                    loading={saving}
                    onClick={() => {
                      void handleApplyParsed();
                    }}
                  >
                    Áp dụng vào lưới tuần
                  </Button>
                </Group>
              </Stack>
            </Alert>
          ) : null}
        </Stack>
      </Card>

      <Card p="md">
        <Stack gap="sm">
          <Group justify="space-between" wrap="wrap">
            <Stack gap={2}>
              <Title order={2} size="h4">
                Lưới giờ bận & Tự động khoanh vùng giờ rảnh
              </Title>
              <Text size="xs" c="dimmed">
                Chọn khung giờ chính xác theo phút. Tổng rảnh:{' '}
                <Text span fw={700} c="success" className="app-tabular">
                  {freeSummary.totalFreeHours} giờ/tuần
                </Text>
              </Text>
            </Stack>
            <Group gap="xs">
              <Badge color="danger">Ô đỏ: Bận học</Badge>
            </Group>
          </Group>

          <Group align="end" wrap="wrap">
            <TextInput
              label="Từ"
              type="time"
              step={60}
              value={rangeStart}
              onChange={(event) => setRangeStart(event.currentTarget.value)}
              w={140}
            />
            <TextInput
              label="Đến"
              type="time"
              step={60}
              value={rangeEnd}
              onChange={(event) => setRangeEnd(event.currentTarget.value)}
              w={140}
            />
            <Button size="sm" color="danger" loading={saving} onClick={handleAddBusyRange}>
              Thêm giờ bận
            </Button>
          </Group>

          <WeeklyScheduleGrid
            rangeDay={rangeDay}
            busyRangesByDay={busyRangesByDay}
            onSelectDay={setRangeDay}
          />

          <Stack gap={4}>
            <Text size="xs" fw={600}>
              Khung giờ bận đã chọn - {WEEKDAY_NAME[rangeDay]}
            </Text>
            {selectedDayRanges.length > 0 ? (
              <Group gap="xs" wrap="wrap">
                {selectedDayRanges.map((range) => (
                  <Badge
                    key={`${range.start}-${range.end}`}
                    color="danger"
                    variant="outline"
                    className="app-tabular"
                    rightSection={
                      <UnstyledButton
                        aria-label={`Xóa khung giờ ${formatScheduleMinute(range.start)} đến ${formatScheduleMinute(range.end)} ngày ${WEEKDAY_NAME[rangeDay]}`}
                        disabled={saving}
                        onClick={() => handleRemoveBusyRange(rangeDay, range.start, range.end)}
                      >
                        <IconX size={12} />
                      </UnstyledButton>
                    }
                  >
                    {formatScheduleMinute(range.start)} - {formatScheduleMinute(range.end)}
                  </Badge>
                ))}
              </Group>
            ) : (
              <Text size="xs" c="dimmed">
                Chưa có khung giờ bận trong ngày này
              </Text>
            )}
          </Stack>

          <Stack gap={4}>
            <Text size="xs" fw={600}>
              Khung giờ rảnh liên tiếp nổi bật (từ 3 giờ trở lên):
            </Text>
            <Group gap="xs" wrap="wrap">
              {freeSummary.freeBlocksByDay.map((b) => (
                <Badge key={b.dayLabel} color="success" variant="outline">
                  {b.dayLabel}: {b.ranges.join(', ')}
                </Badge>
              ))}
            </Group>
          </Stack>
        </Stack>
      </Card>
    </Stack>
  );
}

function HistoryTabPanel({
  applications,
  myPosts,
}: Readonly<{
  applications: ApplicationRecord[];
  myPosts: CommunityPost[];
}>) {
  const [openingCvId, setOpeningCvId] = useState<string | null>(null);

  const handleOpenCv = async (applicationId: string) => {
    setOpeningCvId(applicationId);
    try {
      const response = await fetch(
        `/api/uploads/cv-url?applicationId=${encodeURIComponent(applicationId)}`,
        { cache: 'no-store' }
      );
      if (!response.ok) {
        throw new Error('Không thể tạo liên kết tải CV.');
      }
      const data = (await response.json()) as { signedUrl?: string };
      if (!data.signedUrl) {
        throw new Error('Không tìm thấy liên kết tải CV.');
      }
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      notifications.show({
        title: 'Không thể mở tệp CV',
        message: error instanceof Error ? error.message : 'Vui lòng thử lại sau ít phút.',
        color: 'danger',
      });
    } finally {
      setOpeningCvId(null);
    }
  };

  return (
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
      <Card p="md">
        <Stack gap="sm">
          <Title order={2} size="h4">
            Việc đã ứng tuyển ({applications.length})
          </Title>
          {applications.length === 0 ? (
            <Text size="sm" c="dimmed">
              Bạn chưa nộp hồ sơ ứng tuyển nào.
            </Text>
          ) : (
            applications.map((app) => (
              <Card key={app.id} p="sm" bg="var(--app-bg-subtle)">
                <Stack gap={4}>
                  <Group justify="space-between" wrap="wrap">
                    <Text size="sm" fw={700}>
                      {app.jobTitle}
                    </Text>
                    <Badge color={app.status === 'reviewing' ? 'brand' : 'success'}>
                      {app.status === 'reviewing' ? 'Đang xem xét' : 'Đã gửi hồ sơ'}
                    </Badge>
                  </Group>
                  <Text size="xs" c="dimmed">
                    {app.companyName}
                  </Text>
                  <Group gap={4} wrap="wrap">
                    {app.selectedShiftLabels.map((lbl) => (
                      <Badge key={lbl} size="xs" color="brand">
                        {lbl}
                      </Badge>
                    ))}
                  </Group>
                  <Group justify="space-between" wrap="wrap" gap="xs" mt={4}>
                    <Text size="xs" c="dimmed" className="app-tabular">
                      Nộp lúc: {formatDateTimeVi(app.submittedAt)}
                    </Text>
                    <Group gap="xs">
                      {app.attachmentPath ? (
                        <Button
                          size="xs"
                          variant="default"
                          leftSection={<IconFileText size={14} />}
                          loading={openingCvId === app.id}
                          onClick={() => {
                            void handleOpenCv(app.id);
                          }}
                        >
                          Xem CV
                        </Button>
                      ) : null}
                      <Button
                        component={Link}
                        href={`/jobs/${app.jobId}`}
                        size="xs"
                        variant="light"
                      >
                        Xem lại tin
                      </Button>
                    </Group>
                  </Group>
                </Stack>
              </Card>
            ))
          )}
        </Stack>
      </Card>

      <Card p="md">
        <Stack gap="sm">
          <Title order={2} size="h4">
            Bài viết & Đánh giá của bạn ({myPosts.length})
          </Title>
          {myPosts.length === 0 ? (
            <Text size="sm" c="dimmed">
              Bạn chưa đăng bài đánh giá nào. Hãy chia sẻ trải nghiệm ở mục Cộng đồng để tích điểm
              uy tín!
            </Text>
          ) : (
            myPosts.map((post) => (
              <Card key={post.id} p="sm" bg="var(--app-bg-subtle)">
                <Stack gap={4}>
                  <Text size="sm" fw={700}>
                    {post.title}
                  </Text>
                  <Text size="xs" c="dimmed" lineClamp={2}>
                    {post.content}
                  </Text>
                  <Group justify="space-between">
                    <Badge size="xs" color="brand">
                      {post.helpfulCount} hữu ích
                    </Badge>
                    <Button
                      component={Link}
                      href={`/community?postId=${post.id}`}
                      size="xs"
                      variant="light"
                    >
                      Mở bài viết
                    </Button>
                  </Group>
                </Stack>
              </Card>
            ))
          )}
        </Stack>
      </Card>
    </SimpleGrid>
  );
}

export function ProfileScheduleView({
  profile,
  initialBusyBlocks,
  initialBusySchedule,
  applications,
  myPosts,
  initialTab,
}: Readonly<ProfileScheduleViewProps>) {
  const router = useRouter();
  const [prevInitialTab, setPrevInitialTab] = useState<ProfileTab>(initialTab);
  const [activeTab, setActiveTab] = useState<ProfileTab>(initialTab);
  const [prevProfile, setPrevProfile] = useState<StudentProfile>(profile);
  const [currentProfile, setCurrentProfile] = useState<StudentProfile>(profile);
  const [prevBusySource, setPrevBusySource] = useState<
    BusyBlockInput[] | BusyScheduleMap | undefined
  >(initialBusyBlocks ?? initialBusySchedule);
  const [busySchedule, setBusySchedule] = useState<BusyScheduleMap>(() =>
    resolveInitialBusySchedule(initialBusyBlocks, initialBusySchedule)
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingAnchor, setSavingAnchor] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [anchorModalOpened, { open: openAnchorModalRaw, close: closeAnchorModal }] =
    useDisclosure(false);
  const [hasOpenedAnchorModal, setHasOpenedAnchorModal] = useState(false);

  const openAnchorModal = useCallback(() => {
    setHasOpenedAnchorModal(true);
    openAnchorModalRaw();
  }, [openAnchorModalRaw]);

  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  if (profile !== prevProfile) {
    setPrevProfile(profile);
    setCurrentProfile(profile);
  }

  const nextBusySource = initialBusyBlocks ?? initialBusySchedule;
  if (nextBusySource !== prevBusySource) {
    setPrevBusySource(nextBusySource);
    setBusySchedule(resolveInitialBusySchedule(initialBusyBlocks, initialBusySchedule));
  }

  useEffect(() => {
    const unsubscribeTabSync = subscribeProfileTabSync((tab) => {
      setActiveTab(normalizeTab(tab));
    });
    const handlePopState = () => {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      setActiveTab(normalizeTab(tabParam));
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      unsubscribeTabSync();
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const freeSummary = useMemo(() => computeFreeSummary(busySchedule), [busySchedule]);

  const handleTabChange = (nextValue: string | null) => {
    const nextTab = normalizeTab(nextValue);
    setActiveTab(nextTab);
    replaceUrlWithoutNavigation(`/profile?tab=${nextTab}`);
    dispatchProfileTabSync(nextTab);
  };

  const handleSaveProfile = async (values: ProfileFormValues) => {
    setSavingProfile(true);
    try {
      const result = await updateProfileAction({
        fullName: values.fullName.trim(),
        university: values.university.trim(),
        major: values.major.trim(),
        yearLabel: values.yearLabel.trim(),
        phone: values.phone.trim(),
        skills: values.skills,
        bio: values.bio.trim(),
      });

      if (!result.ok) {
        notifications.show({
          title: 'Không thể lưu hồ sơ',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      setCurrentProfile(result.data);
      notifications.show({
        title: 'Đã lưu hồ sơ chuẩn',
        message: 'Dữ liệu này sẽ tự động điền vào trang ứng tuyển MH-06 và thẻ chia sẻ ở MH-05.',
        color: 'success',
      });
      router.refresh();
    } catch {
      notifications.show({
        title: 'Không thể lưu hồ sơ',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdateAnchorPoint = async (next: StudentAnchorPoint | null): Promise<boolean> => {
    setSavingAnchor(true);
    try {
      const result = await updateProfileAction({ anchorPoint: next });
      if (!result.ok) {
        notifications.show({
          title: next ? 'Không thể lưu điểm neo' : 'Không thể xóa điểm neo',
          message: result.error,
          color: 'danger',
        });
        return false;
      }

      setCurrentProfile(result.data);
      closeAnchorModal();
      notifications.show({
        title: next ? 'Đã cập nhật điểm neo' : 'Đã xóa điểm neo',
        message: next
          ? `Điểm neo tìm việc đã đổi sang "${result.data.anchorPoint?.label ?? next.label}".`
          : 'Bản đồ việc làm sẽ hiển thị toàn Hà Nội cho tới khi bạn đặt điểm neo mới.',
        color: 'success',
      });
      router.refresh();
      return true;
    } catch {
      notifications.show({
        title: next ? 'Không thể lưu điểm neo' : 'Không thể xóa điểm neo',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
      return false;
    } finally {
      setSavingAnchor(false);
    }
  };

  const handleApplyBusySchedule = async (
    nextMap: BusyScheduleMap,
    successMessage?: string
  ): Promise<boolean> => {
    const previous = busySchedule;
    setBusySchedule(nextMap);
    setSavingSchedule(true);
    try {
      const result = await saveBusyScheduleAction(busyMapToBlocks(nextMap));
      if (!result.ok) {
        setBusySchedule(previous);
        notifications.show({
          title: 'Không thể lưu thời khóa biểu',
          message: result.error,
          color: 'danger',
        });
        return false;
      }
      if (successMessage) {
        notifications.show({
          title: 'Đã cập nhật thời khóa biểu',
          message: successMessage,
          color: 'success',
        });
      }
      router.refresh();
      return true;
    } catch {
      setBusySchedule(previous);
      notifications.show({
        title: 'Không thể lưu thời khóa biểu',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
      return false;
    } finally {
      setSavingSchedule(false);
    }
  };

  return (
    <Stack gap="md">
      <Card p="md">
        <Group justify="space-between" wrap="wrap">
          <Group gap="md">
            <Avatar size="lg" radius="xl" color="brand">
              {currentProfile.fullName.slice(0, 1)}
            </Avatar>
            <Stack gap={2}>
              <Group gap="xs">
                <Title order={1} size="h3">
                  {currentProfile.fullName}
                </Title>
                {currentProfile.verifiedStudent ? (
                  <Badge color="success" leftSection={<IconCheck size={12} />}>
                    Sinh viên đã xác thực
                  </Badge>
                ) : null}
              </Group>
              <Text size="sm" c="dimmed">
                {currentProfile.university} • {currentProfile.major} ({currentProfile.yearLabel})
              </Text>
            </Stack>
          </Group>

          <Tooltip label={REPUTATION_TOOLTIP} multiline w={260} withArrow>
            <Badge
              size="lg"
              color="brand"
              leftSection={<IconAward size={16} />}
              rightSection={<IconHelp size={14} />}
              className="app-tabular"
            >
              {currentProfile.reputationPoints} điểm uy tín
            </Badge>
          </Tooltip>
        </Group>
      </Card>

      <Tabs value={activeTab} onChange={handleTabChange}>
        <Tabs.List>
          <Tabs.Tab value="profile" leftSection={<IconUser size={16} />}>
            Hồ sơ
          </Tabs.Tab>
          <Tabs.Tab value="schedule" leftSection={<IconCalendarTime size={16} />}>
            Thời khóa biểu & Giờ rảnh
          </Tabs.Tab>
          <Tabs.Tab value="history" leftSection={<IconHistory size={16} />}>
            Lịch sử hoạt động ({applications.length + myPosts.length})
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="profile" pt="md">
          <ProfileTabPanel
            profile={currentProfile}
            saving={savingProfile}
            onSaveProfile={handleSaveProfile}
            onOpenAnchorModal={openAnchorModal}
          />
        </Tabs.Panel>

        <Tabs.Panel value="schedule" pt="md">
          <ScheduleTabPanel
            busySchedule={busySchedule}
            freeSummary={freeSummary}
            saving={savingSchedule}
            onApplyBusySchedule={handleApplyBusySchedule}
          />
        </Tabs.Panel>

        <Tabs.Panel value="history" pt="md">
          <HistoryTabPanel applications={applications} myPosts={myPosts} />
        </Tabs.Panel>
      </Tabs>

      {hasOpenedAnchorModal ? (
        <AnchorPointModal
          opened={anchorModalOpened}
          onClose={closeAnchorModal}
          initialValue={currentProfile.anchorPoint}
          saving={savingAnchor}
          onSave={(next) => handleUpdateAnchorPoint(next)}
          onClear={() => handleUpdateAnchorPoint(null)}
        />
      ) : null}
    </Stack>
  );
}
