'use client';

import { useMemo, useState } from 'react';
import { IconAlertCircle, IconCalendarTime, IconCheck } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Group,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { busyMapToBlocks, createEmptyBusyMap } from '@/domain/scheduleParser';
import { WEEKDAYS, type BusyScheduleMap, type StudentProfile, type Weekday } from '@/domain/types';
import { completeScheduleSetupAction } from '@/server/actions/auth';
import classes from './ScheduleSetupView.module.css';

export interface ScheduleSetupViewProps {
  profile: StudentProfile;
  initialBusySchedule: BusyScheduleMap;
}

function toMinute(value: string): number | null {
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
}

function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function getBusyRanges(minutes: number[]): { start: number; end: number }[] {
  const sorted = [...new Set(minutes)].sort((a, b) => a - b);
  const ranges: { start: number; end: number }[] = [];
  let start: number | null = null;
  let previous: number | null = null;

  for (const minute of sorted) {
    if (start === null) {
      start = minute;
    } else if (previous !== null && minute !== previous + 1) {
      ranges.push({ start, end: previous + 1 });
      start = minute;
    }
    previous = minute;
  }

  if (start !== null && previous !== null) {
    ranges.push({ start, end: previous + 1 });
  }
  return ranges;
}

export function ScheduleSetupView({ profile, initialBusySchedule }: ScheduleSetupViewProps) {
  const router = useRouter();
  const [busySchedule, setBusySchedule] = useState<BusyScheduleMap>(() => ({
    ...createEmptyBusyMap(),
    ...initialBusySchedule,
  }));
  const [day, setDay] = useState<Weekday>('mon');
  const [start, setStart] = useState('07:20');
  const [end, setEnd] = useState('08:30');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const rangeCount = useMemo(
    () => Object.values(busySchedule).reduce((count, minutes) => count + minutes.length, 0),
    [busySchedule]
  );

  const addRange = () => {
    setSubmitError(null);
    const startMinute = toMinute(start);
    const endMinute = toMinute(end);
    if (startMinute === null || endMinute === null || endMinute <= startMinute) {
      notifications.show({
        title: 'Khung giờ không hợp lệ',
        message: 'Giờ kết thúc phải sau giờ bắt đầu.',
        color: 'danger',
      });
      return;
    }
    const next = new Set(busySchedule[day]);
    for (let minute = startMinute; minute < endMinute; minute += 1) {
      next.add(minute);
    }
    setBusySchedule({ ...busySchedule, [day]: Array.from(next).sort((a, b) => a - b) });
  };

  const removeRange = (selectedDay: Weekday) => {
    setSubmitError(null);
    setBusySchedule({ ...busySchedule, [selectedDay]: [] });
  };

  const removeSingleRange = (selectedDay: Weekday, startMinute: number, endMinute: number) => {
    setSubmitError(null);
    setBusySchedule({
      ...busySchedule,
      [selectedDay]: (busySchedule[selectedDay] ?? []).filter(
        (minute) => minute < startMinute || minute >= endMinute
      ),
    });
  };

  const handleComplete = async () => {
    setSubmitError(null);

    if (rangeCount === 0) {
      notifications.show({
        title: 'Chưa chọn lịch',
        message: 'Hãy thêm ít nhất một khung giờ bận để hệ thống tính giờ rảnh.',
        color: 'danger',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const blocks = busyMapToBlocks(busySchedule);
      const result = await completeScheduleSetupAction(blocks);

      if (!result.ok) {
        setSubmitError(result.error);
        notifications.show({
          title: 'Không thể lưu lịch',
          message: result.error,
          color: 'danger',
        });
        return;
      }

      notifications.show({
        title: 'Đã lưu lịch rảnh',
        message: 'Hệ thống đã sẵn sàng gợi ý ca làm phù hợp với lịch học của bạn.',
        color: 'success',
      });
      router.replace(result.data.redirectTo);
    } catch {
      const fallbackMessage = 'Không thể lưu lịch học. Vui lòng thử lại.';
      setSubmitError(fallbackMessage);
      notifications.show({
        title: 'Không thể lưu lịch',
        message: fallbackMessage,
        color: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Box component="main" py="lg" px="md">
      <Stack gap="lg" maw={900} mx="auto">
        <Card p="lg" withBorder>
          <Stack gap="xs">
            <Group gap="xs">
              <IconCalendarTime size={22} />
              <Title order={1} size="h3">
                Thiết lập lịch rảnh
              </Title>
            </Group>
            <Text c="dimmed">
              Xin chào {profile.fullName}. Thêm các khung giờ bận trong tuần; các khung còn lại sẽ
              được xem là giờ rảnh.
            </Text>
          </Stack>
        </Card>

        <Card p="lg" withBorder>
          <Stack gap="md">
            {submitError ? (
              <Alert color="danger" icon={<IconAlertCircle size={16} />} title="Không thể lưu lịch">
                {submitError}
              </Alert>
            ) : null}

            <Text size="sm" fw={600}>
              Đang chỉnh sửa: {WEEKDAYS.find((item) => item.key === day)?.label}
            </Text>

            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <TextInput
                label="Giờ bắt đầu"
                type="time"
                step={60}
                value={start}
                onChange={(event) => setStart(event.currentTarget.value)}
              />
              <TextInput
                label="Giờ kết thúc"
                type="time"
                step={60}
                value={end}
                onChange={(event) => setEnd(event.currentTarget.value)}
              />
            </SimpleGrid>

            <Group justify="flex-end">
              <Button onClick={addRange}>Thêm khung giờ bận</Button>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing="sm">
              {WEEKDAYS.map((item) => {
                const ranges = getBusyRanges(busySchedule[item.key] ?? []);
                return (
                  <Card
                    key={item.key}
                    p="sm"
                    withBorder
                    className={classes.dayCard}
                    mod={{ selected: day === item.key }}
                  >
                    <Stack gap="xs">
                      <UnstyledButton
                        className={classes.daySelect}
                        aria-label={`Chọn ngày ${item.label} để chỉnh sửa`}
                        aria-pressed={day === item.key}
                        onClick={() => setDay(item.key)}
                      >
                        <Group justify="space-between">
                          <Text fw={700} size="sm">
                            {item.label}
                          </Text>
                          {ranges.length > 0 ? (
                            <Badge color="danger">Đã chọn bận</Badge>
                          ) : (
                            <Badge color="success">Rảnh</Badge>
                          )}
                        </Group>
                      </UnstyledButton>
                      {ranges.length > 0 ? (
                        <Stack gap={6}>
                          {ranges.map((range) => (
                            <Group
                              key={`${range.start}-${range.end}`}
                              justify="space-between"
                              wrap="nowrap"
                              gap="xs"
                            >
                              <Text size="xs" fw={600} className="app-tabular">
                                {formatMinute(range.start)} - {formatMinute(range.end)}
                              </Text>
                              <Button
                                size="compact-xs"
                                variant="subtle"
                                color="danger"
                                aria-label={`Xóa khung giờ ${item.label} ${formatMinute(range.start)} đến ${formatMinute(range.end)}`}
                                onClick={() => removeSingleRange(item.key, range.start, range.end)}
                              >
                                Xóa
                              </Button>
                            </Group>
                          ))}
                          <Button
                            size="xs"
                            variant="light"
                            color="danger"
                            onClick={() => removeRange(item.key)}
                          >
                            Xóa tất cả ngày {item.label}
                          </Button>
                        </Stack>
                      ) : (
                        <Text size="xs" c="dimmed">
                          Chưa có khung giờ bận
                        </Text>
                      )}
                    </Stack>
                  </Card>
                );
              })}
            </SimpleGrid>

            <Group justify="flex-end">
              <Button
                size="md"
                color="success"
                loading={isSubmitting}
                leftSection={<IconCheck size={16} />}
                onClick={handleComplete}
              >
                Lưu lịch và truy cập
              </Button>
            </Group>
          </Stack>
        </Card>
      </Stack>
    </Box>
  );
}
