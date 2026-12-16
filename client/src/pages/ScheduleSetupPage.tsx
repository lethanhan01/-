import { useMemo, useState } from 'react';
import { IconCalendarTime, IconCheck } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createEmptyBusyMap } from '../domain/scheduleParser';
import { WEEKDAYS, type BusyScheduleMap, type Weekday } from '../domain/types';
import { useAuthMock } from '../state/AuthMockContext';

function toMinute(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const minute = Number(match[1]) * 60 + Number(match[2]);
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

export function ScheduleSetupPage() {
  const navigate = useNavigate();
  const { pendingScheduleUser, completeScheduleSetup } = useAuthMock();
  const [busySchedule, setBusySchedule] = useState<BusyScheduleMap>(() => createEmptyBusyMap());
  const [day, setDay] = useState<Weekday>('mon');
  const [start, setStart] = useState('07:20');
  const [end, setEnd] = useState('08:30');

  const rangeCount = useMemo(
    () => Object.values(busySchedule).reduce((count, minutes) => count + minutes.length, 0),
    [busySchedule]
  );

  const addRange = () => {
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
    setBusySchedule({ ...busySchedule, [selectedDay]: [] });
  };

  const removeSingleRange = (selectedDay: Weekday, startMinute: number, endMinute: number) => {
    setBusySchedule({
      ...busySchedule,
      [selectedDay]: (busySchedule[selectedDay] ?? []).filter(
        (minute) => minute < startMinute || minute >= endMinute
      ),
    });
  };

  const complete = () => {
    if (rangeCount === 0) {
      notifications.show({
        title: 'Chưa chọn lịch',
        message: 'Hãy thêm ít nhất một khung giờ bận để hệ thống tính giờ rảnh.',
        color: 'danger',
      });
      return;
    }
    completeScheduleSetup(busySchedule);
    void navigate('/', { replace: true });
  };

  if (!pendingScheduleUser) {
    return null;
  }

  return (
    <Stack gap="lg" maw={900} mx="auto">
      <Card p="lg">
        <Stack gap="xs">
          <Group gap="xs">
            <IconCalendarTime size={22} />
            <Title order={1} size="h3">
              Thiết lập lịch rảnh
            </Title>
          </Group>
          <Text c="dimmed">
            Xin chào {pendingScheduleUser.fullName}. Thêm các khung giờ bận trong tuần; các khung
            còn lại sẽ được xem là giờ rảnh.
          </Text>
        </Stack>
      </Card>

      <Card p="lg">
        <Stack gap="md">
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <Select
              label="Ngày"
              value={day}
              onChange={(value) => setDay((value as Weekday | null) ?? 'mon')}
              data={WEEKDAYS.map((item) => ({ value: item.key, label: item.label }))}
            />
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
            {WEEKDAYS.map((item) => (
              <Card key={item.key} p="sm" withBorder>
                <Stack gap="xs">
                  <Group justify="space-between">
                    <Text fw={700} size="sm">
                      {item.label}
                    </Text>
                    {(busySchedule[item.key]?.length ?? 0) > 0 ? (
                      <Badge color="danger">Đã chọn bận</Badge>
                    ) : (
                      <Badge color="success">Rảnh</Badge>
                    )}
                  </Group>
                  {getBusyRanges(busySchedule[item.key] ?? []).length > 0 ? (
                    <Stack gap={6}>
                      {getBusyRanges(busySchedule[item.key] ?? []).map((range) => (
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
            ))}
          </SimpleGrid>

          <Group justify="flex-end">
            <Button
              size="md"
              color="success"
              leftSection={<IconCheck size={16} />}
              onClick={complete}
            >
              Lưu lịch và truy cập
            </Button>
          </Group>
        </Stack>
      </Card>
    </Stack>
  );
}
