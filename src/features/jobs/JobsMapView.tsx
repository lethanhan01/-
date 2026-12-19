'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconClockCheck,
  IconFilter,
  IconMapPin,
  IconRefresh,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Chip,
  Grid,
  Group,
  Popover,
  ScrollArea,
  Select,
  Stack,
  Switch,
  Text,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { JobOpenMapDynamic } from '@/components/Map/JobOpenMapDynamic';
import { TrustBadge } from '@/components/TrustBadge/TrustBadge';
import {
  formatVnd,
  haversineDistanceKm,
  isWithinHanoiBounds,
  JOB_STATUS_META,
} from '@/domain/jobLogic';
import type { DedupeStats, MapJobItem, ShiftPeriod, StudentAnchorPoint } from '@/domain/types';
import { formatTimeVi } from '@/lib/format';
import { updateProfileAction } from '@/server/actions/profile';
import { type ClientLocationError, useClientLocation } from './useClientLocation';
import classes from './JobsMapView.module.css';

export interface JobsMapViewProps {
  initialItems: MapJobItem[];
  anchorPoint: StudentAnchorPoint | null;
  dedupeStats: DedupeStats;
  initialSyncedAt: string;
  highlightJobId?: string;
}

interface JobsApiResponse {
  items: MapJobItem[];
  anchorPoint: StudentAnchorPoint | null;
  dedupeStats: DedupeStats;
  syncedAt: string;
}

interface JobsFilterState {
  radiusKm: string;
  minWage: string;
  minTrust: string;
  onlyMatchingSchedule: boolean;
  selectedPeriods: ShiftPeriod[];
  origin: { lat: number; lng: number } | null;
}

function buildJobsApiUrl(filters: JobsFilterState): string {
  const params = new URLSearchParams();
  if (filters.radiusKm !== '0') {
    params.set('radiusKm', filters.radiusKm);
  }
  if (filters.minWage !== '0') {
    params.set('minWage', filters.minWage);
  }
  if (filters.minTrust !== '0') {
    params.set('minTrust', filters.minTrust);
  }
  if (filters.onlyMatchingSchedule) {
    params.set('onlyMatch', 'true');
  }
  if (filters.selectedPeriods.length > 0) {
    params.set('periods', filters.selectedPeriods.join(','));
  }
  if (filters.origin) {
    params.set('lat', String(Number(filters.origin.lat.toFixed(6))));
    params.set('lng', String(Number(filters.origin.lng.toFixed(6))));
  }

  const query = params.toString();
  return query ? `/api/jobs?${query}` : '/api/jobs';
}

const AnchorPointModal = dynamic(
  () => import('@/components/Map/AnchorPointModal').then((m) => m.AnchorPointModal),
  { ssr: false }
);

const FILTER_DEBOUNCE_MS = 180;
const GPS_PROXIMITY_DEDUP_KM = 0.1;

const JobListCard = memo(function JobListCard({
  item,
  isSelected,
  onSelect,
}: Readonly<{
  item: MapJobItem;
  isSelected: boolean;
  onSelect: (jobId: string) => void;
}>) {
  const totalShiftCount = item.job.shifts.length;
  const matchingShiftCount =
    totalShiftCount > 0 ? Math.round((item.matchPercent / 100) * totalShiftCount) : 0;

  return (
    <Card p="sm" className={classes.selectableCard} mod={{ selected: isSelected }}>
      <Stack gap={6}>
        <Group justify="space-between" wrap="nowrap">
          <Badge size="xs" color={JOB_STATUS_META[item.job.status].color}>
            {JOB_STATUS_META[item.job.status].label}
          </Badge>
          <Badge
            size="xs"
            color={matchingShiftCount > 0 ? 'success' : 'danger'}
            leftSection={<IconClockCheck size={12} />}
          >
            {matchingShiftCount}/{totalShiftCount} ca khớp lịch
          </Badge>
        </Group>

        <UnstyledButton
          onClick={() => onSelect(item.job.id)}
          ta="left"
          className={classes.titleButton}
        >
          <Text size="sm" fw={700}>
            {item.job.title}
          </Text>
        </UnstyledButton>

        <Group justify="space-between" wrap="wrap" gap="xs">
          <Text size="xs" c="dimmed">
            {item.company.name}
          </Text>
          <Text size="xs" fw={700} c="success" className="app-tabular">
            {formatVnd(item.job.hourlyWageVnd)}/giờ
          </Text>
        </Group>

        <Group justify="space-between" align="center" wrap="wrap">
          <Group gap="xs">
            {item.distanceKm !== null ? (
              <Badge
                size="xs"
                variant="outline"
                color="neutral"
                leftSection={<IconMapPin size={11} />}
              >
                {item.distanceKm.toFixed(1)} km
              </Badge>
            ) : null}
            {item.job.duplicateCount > 1 ? (
              <Badge size="xs" color="brand" variant="light">
                Gộp {item.job.duplicateCount} nguồn
              </Badge>
            ) : null}
          </Group>
          <Button
            component={Link}
            href={`/jobs/${item.job.id}`}
            size="xs"
            variant={isSelected ? 'filled' : 'light'}
          >
            Chi tiết
          </Button>
        </Group>
      </Stack>
    </Card>
  );
});

export function JobsMapView({
  initialItems,
  anchorPoint: initialAnchorPoint,
  dedupeStats: initialDedupeStats,
  initialSyncedAt,
  highlightJobId,
}: Readonly<JobsMapViewProps>) {
  const [items, setItems] = useState<MapJobItem[]>(initialItems);
  const [anchorPoint, setAnchorPoint] = useState<StudentAnchorPoint | null>(initialAnchorPoint);
  const [dedupeStats, setDedupeStats] = useState<DedupeStats>(initialDedupeStats);
  const [syncedAt, setSyncedAt] = useState<string>(initialSyncedAt);
  const [onlyMatchingSchedule, setOnlyMatchingSchedule] = useState(false);
  const [radiusKm, setRadiusKm] = useState<string>('10');
  const [minWage, setMinWage] = useState<string>('0');
  const [minTrust, setMinTrust] = useState<string>('0');
  const [selectedPeriods, setSelectedPeriods] = useState<ShiftPeriod[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(highlightJobId ?? null);
  const [isFetching, setIsFetching] = useState(false);
  const [savingAnchor, setSavingAnchor] = useState(false);
  const [filtersOpened, { toggle: toggleFilters }] = useDisclosure(false);
  const [anchorModalOpened, { open: openAnchorModalRaw, close: closeAnchorModal }] =
    useDisclosure(false);
  const [hasOpenedAnchorModal, setHasOpenedAnchorModal] = useState(false);

  const openAnchorModal = useCallback(() => {
    setHasOpenedAnchorModal(true);
    openAnchorModalRaw();
  }, [openAnchorModalRaw]);

  const handleLocationError = useCallback((error: ClientLocationError) => {
    notifications.show({
      title: error.title,
      message: error.message,
      color:
        error.code === 'permission_denied' || error.code === 'unsupported' ? 'warning' : 'danger',
    });
  }, []);

  const {
    locationSource,
    gpsPosition,
    isLocating,
    locateRevision,
    isOutsideHanoi,
    requestLocation,
    useAnchorZone: switchToAnchorPoint,
  } = useClientLocation({ onError: handleLocationError });

  const activeOrigin = useMemo(
    () =>
      locationSource === 'gps' && gpsPosition
        ? { lat: gpsPosition.lat, lng: gpsPosition.lng }
        : null,
    [locationSource, gpsPosition]
  );

  const initialUrl = useMemo(
    () =>
      buildJobsApiUrl({
        radiusKm: '10',
        minWage: '0',
        minTrust: '0',
        onlyMatchingSchedule: false,
        selectedPeriods: [],
        origin: null,
      }),
    []
  );
  const lastFetchedUrlRef = useRef<string>(initialUrl);
  const lastOriginKeyRef = useRef<string>('');
  const abortControllerRef = useRef<AbortController | null>(null);
  const filterDebounceRef = useRef<number | null>(null);
  const hasUserChangedFilterRef = useRef(false);

  const fetchFilteredJobs = useCallback(
    async (filters: JobsFilterState, options?: { notifyOnSuccess?: boolean }) => {
      if (filterDebounceRef.current !== null) {
        window.clearTimeout(filterDebounceRef.current);
        filterDebounceRef.current = null;
      }
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsFetching(true);
      try {
        const url = buildJobsApiUrl(filters);
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          throw new Error('Không thể tải danh sách việc làm từ máy chủ.');
        }

        const data = (await response.json()) as JobsApiResponse;
        if (controller.signal.aborted) {
          return;
        }

        setItems(data.items);
        setAnchorPoint(data.anchorPoint);
        setDedupeStats(data.dedupeStats);
        setSyncedAt(data.syncedAt);

        if (options?.notifyOnSuccess) {
          const dedupeNote =
            data.dedupeStats.mergedDuplicatesCount > 0
              ? ` • Đã gộp ${data.dedupeStats.mergedDuplicatesCount} tin trùng`
              : '';
          notifications.show({
            title: 'Đã đồng bộ dữ liệu việc làm',
            message: `Cập nhật ${data.items.length} tin tuyển dụng lúc ${formatTimeVi(data.syncedAt)}${dedupeNote}.`,
            color: 'success',
          });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        if (controller.signal.aborted) {
          return;
        }
        notifications.show({
          title: 'Đồng bộ dữ liệu thất bại',
          message:
            error instanceof Error
              ? error.message
              : 'Không thể cập nhật danh sách việc làm. Vui lòng thử lại.',
          color: 'danger',
        });
      } finally {
        if (abortControllerRef.current === controller) {
          setIsFetching(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const nextFilters: JobsFilterState = {
      radiusKm,
      minWage,
      minTrust,
      onlyMatchingSchedule,
      selectedPeriods,
      origin: activeOrigin,
    };
    const nextUrl = buildJobsApiUrl(nextFilters);
    const nextOriginKey = activeOrigin ? `${activeOrigin.lat},${activeOrigin.lng}` : '';
    const originChanged = nextOriginKey !== lastOriginKeyRef.current;
    lastOriginKeyRef.current = nextOriginKey;

    if (nextUrl === lastFetchedUrlRef.current) {
      return;
    }

    const isDefaultFilters =
      minWage === '0' && minTrust === '0' && !onlyMatchingSchedule && selectedPeriods.length === 0;

    // Skip redundant post-SSR /api/jobs refetch when initial GPS is within 100m of SSR anchorPoint
    if (
      !hasUserChangedFilterRef.current &&
      isDefaultFilters &&
      radiusKm === '10' &&
      activeOrigin &&
      initialAnchorPoint &&
      haversineDistanceKm(
        activeOrigin.lat,
        activeOrigin.lng,
        initialAnchorPoint.lat,
        initialAnchorPoint.lng
      ) < GPS_PROXIMITY_DEDUP_KM
    ) {
      lastFetchedUrlRef.current = nextUrl;
      setItems((prev) =>
        prev
          .map((entry) => ({
            ...entry,
            distanceKm: haversineDistanceKm(
              activeOrigin.lat,
              activeOrigin.lng,
              entry.company.lat,
              entry.company.lng
            ),
          }))
          .sort((a, b) =>
            b.matchPercent !== a.matchPercent
              ? b.matchPercent - a.matchPercent
              : (a.distanceKm ?? Number.POSITIVE_INFINITY) -
                (b.distanceKm ?? Number.POSITIVE_INFINITY)
          )
      );
      return;
    }

    hasUserChangedFilterRef.current = true;
    lastFetchedUrlRef.current = nextUrl;

    if (filterDebounceRef.current !== null) {
      window.clearTimeout(filterDebounceRef.current);
      filterDebounceRef.current = null;
    }

    if (originChanged) {
      void fetchFilteredJobs(nextFilters);
      return;
    }

    filterDebounceRef.current = window.setTimeout(() => {
      filterDebounceRef.current = null;
      void fetchFilteredJobs(nextFilters);
    }, FILTER_DEBOUNCE_MS);
  }, [
    fetchFilteredJobs,
    radiusKm,
    minWage,
    minTrust,
    onlyMatchingSchedule,
    selectedPeriods,
    activeOrigin,
    initialAnchorPoint,
  ]);

  useEffect(
    () => () => {
      if (filterDebounceRef.current !== null) {
        window.clearTimeout(filterDebounceRef.current);
      }
      abortControllerRef.current?.abort();
    },
    []
  );

  const handleSaveAnchorPoint = async (next: StudentAnchorPoint): Promise<boolean> => {
    setSavingAnchor(true);
    try {
      const result = await updateProfileAction({ anchorPoint: next });
      if (!result.ok) {
        notifications.show({
          title: 'Không thể lưu điểm neo',
          message: result.error,
          color: 'danger',
        });
        return false;
      }

      const savedAnchor = result.data.anchorPoint ?? next;
      setAnchorPoint(savedAnchor);
      closeAnchorModal();

      const nextFilters: JobsFilterState = {
        radiusKm,
        minWage,
        minTrust,
        onlyMatchingSchedule,
        selectedPeriods,
        origin: null,
      };
      lastFetchedUrlRef.current = buildJobsApiUrl(nextFilters);
      lastOriginKeyRef.current = '';
      if (locationSource === 'gps') {
        switchToAnchorPoint();
      }
      void fetchFilteredJobs(nextFilters);

      notifications.show({
        title: 'Đã cập nhật điểm neo',
        message: `Tâm tìm việc đã chuyển về "${savedAnchor.label}".`,
        color: 'success',
      });
      return true;
    } catch {
      notifications.show({
        title: 'Không thể lưu điểm neo',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
      return false;
    } finally {
      setSavingAnchor(false);
    }
  };

  const handleClearAnchorPoint = async (): Promise<boolean> => {
    setSavingAnchor(true);
    try {
      const result = await updateProfileAction({ anchorPoint: null });
      if (!result.ok) {
        notifications.show({
          title: 'Không thể xóa điểm neo',
          message: result.error,
          color: 'danger',
        });
        return false;
      }

      setAnchorPoint(null);
      closeAnchorModal();

      const nextFilters: JobsFilterState = {
        radiusKm,
        minWage,
        minTrust,
        onlyMatchingSchedule,
        selectedPeriods,
        origin: activeOrigin,
      };
      lastFetchedUrlRef.current = buildJobsApiUrl(nextFilters);
      void fetchFilteredJobs(nextFilters);

      notifications.show({
        title: 'Đã xóa điểm neo',
        message: 'Bản đồ đang hiển thị toàn bộ việc làm tại Hà Nội.',
        color: 'success',
      });
      return true;
    } catch {
      notifications.show({
        title: 'Không thể xóa điểm neo',
        message: 'Đã có lỗi kết nối. Vui lòng thử lại.',
        color: 'danger',
      });
      return false;
    } finally {
      setSavingAnchor(false);
    }
  };

  const handleManualRefresh = () => {
    void fetchFilteredJobs(
      {
        radiusKm,
        minWage,
        minTrust,
        onlyMatchingSchedule,
        selectedPeriods,
        origin: activeOrigin,
      },
      { notifyOnSuccess: true }
    );
  };

  const isAnchorOutsideHanoi =
    locationSource === 'anchor' &&
    anchorPoint !== null &&
    !isWithinHanoiBounds(anchorPoint.lat, anchorPoint.lng);
  const isAnchorEmpty = locationSource === 'anchor' && anchorPoint === null;

  const activeItem = items.find((item) => item.job.id === selectedJobId) ?? items[0] ?? null;
  const refreshTooltip =
    dedupeStats.mergedDuplicatesCount > 0
      ? `Đồng bộ dữ liệu mới (cập nhật lúc ${formatTimeVi(syncedAt)} • gộp ${dedupeStats.mergedDuplicatesCount} tin trùng)`
      : `Đồng bộ dữ liệu mới (cập nhật lúc ${formatTimeVi(syncedAt)})`;

  return (
    <Grid gap="md">
      <Grid.Col span={{ base: 12, md: 7 }}>
        <Stack gap="xs" className={classes.leftPanel}>
          {isOutsideHanoi ? (
            <Alert
              color="warning"
              variant="light"
              icon={<IconAlertTriangle size={18} />}
              title="Vị trí GPS ngoài khu vực Hà Nội"
            >
              <Stack gap="xs">
                <Text size="xs">
                  Vị trí hiện tại của bạn nằm ngoài khu vực Hà Nội (nơi tập trung dữ liệu việc làm).
                </Text>
                <Group gap="xs" wrap="wrap">
                  {anchorPoint ? (
                    <Button
                      size="compact-xs"
                      variant="filled"
                      color="brand"
                      onClick={switchToAnchorPoint}
                    >
                      Dùng điểm neo
                    </Button>
                  ) : null}
                  {radiusKm !== '0' ? (
                    <Button
                      size="compact-xs"
                      variant="light"
                      color="neutral"
                      onClick={() => setRadiusKm('0')}
                    >
                      Xem toàn Hà Nội
                    </Button>
                  ) : null}
                </Group>
              </Stack>
            </Alert>
          ) : null}
          {isAnchorEmpty ? (
            <Alert
              color="brand"
              variant="light"
              icon={<IconMapPin size={18} />}
              title="Chưa thiết lập điểm neo tìm việc"
            >
              <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                <Text size="xs">
                  Đặt điểm neo (trường học hoặc phòng trọ) để tính khoảng cách và lọc việc theo bán
                  kính.
                </Text>
                <Button size="compact-xs" variant="filled" color="brand" onClick={openAnchorModal}>
                  Đặt điểm neo
                </Button>
              </Group>
            </Alert>
          ) : null}
          {isAnchorOutsideHanoi ? (
            <Alert
              color="warning"
              variant="light"
              icon={<IconAlertTriangle size={18} />}
              title="Điểm neo nằm ngoài khu vực Hà Nội"
            >
              <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                <Text size="xs">
                  Dữ liệu việc làm hiện tập trung ở Hà Nội. Bạn có thể đổi điểm neo hoặc xem toàn Hà
                  Nội.
                </Text>
                <Group gap="xs">
                  <Button
                    size="compact-xs"
                    variant="filled"
                    color="brand"
                    onClick={openAnchorModal}
                  >
                    Đổi điểm neo
                  </Button>
                  {radiusKm !== '0' ? (
                    <Button
                      size="compact-xs"
                      variant="light"
                      color="neutral"
                      onClick={() => setRadiusKm('0')}
                    >
                      Xem toàn Hà Nội
                    </Button>
                  ) : null}
                </Group>
              </Group>
            </Alert>
          ) : null}
          <Box className={classes.mapSlot}>
            <JobOpenMapDynamic
              center={anchorPoint}
              radiusKm={Number(radiusKm) > 0 ? Number(radiusKm) : null}
              items={items}
              selectedJobId={activeItem?.job.id ?? null}
              onSelectJob={setSelectedJobId}
              gpsPosition={gpsPosition}
              locationSource={locationSource}
              isLocating={isLocating}
              locateRevision={locateRevision}
              onLocateClick={() => requestLocation()}
              onSwitchToAnchor={switchToAnchorPoint}
              onEditAnchor={openAnchorModal}
            />
          </Box>
        </Stack>
      </Grid.Col>

      <Grid.Col span={{ base: 12, md: 5 }}>
        <Stack gap="sm" className={classes.rightPanel}>
          {activeItem ? (
            <Card p="sm" className={classes.detailCard}>
              <Stack gap={6}>
                <Group justify="space-between" wrap="wrap" gap="xs">
                  <Badge size="xs" color={JOB_STATUS_META[activeItem.job.status].color}>
                    {JOB_STATUS_META[activeItem.job.status].label}
                  </Badge>
                  <Group gap="xs">
                    {activeItem.job.duplicateCount > 1 ? (
                      <Badge size="xs" color="brand" variant="outline">
                        Gộp từ {activeItem.job.duplicateCount} nguồn
                      </Badge>
                    ) : null}
                    <Badge size="xs" color={activeItem.matchPercent > 0 ? 'success' : 'neutral'}>
                      Khớp {activeItem.matchPercent}% lịch rảnh
                    </Badge>
                  </Group>
                </Group>

                <Title order={2} size="h5" lineClamp={1}>
                  {activeItem.job.title}
                </Title>

                <Text size="xs" fw={600} c="brand" lineClamp={1}>
                  {activeItem.company.name}
                </Text>

                <Group gap="xs" wrap="nowrap">
                  <Text size="xs" fw={700} c="success" className="app-tabular">
                    {formatVnd(activeItem.job.hourlyWageVnd)}/giờ
                  </Text>
                  <Text size="xs" c="dimmed" className="app-tabular" lineClamp={1}>
                    {activeItem.distanceKm !== null
                      ? `• Cách ${activeItem.distanceKm.toFixed(1)} km • ${activeItem.company.address}`
                      : `• ${activeItem.company.address}`}
                  </Text>
                </Group>

                <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                  <TrustBadge company={activeItem.company} compact />
                  <Button
                    component={Link}
                    href={`/jobs/${activeItem.job.id}`}
                    size="xs"
                    rightSection={<IconArrowRight size={14} />}
                  >
                    Chi tiết
                  </Button>
                </Group>
              </Stack>
            </Card>
          ) : (
            <Card p="sm">
              <Text size="xs" c="dimmed" ta="center">
                Không có công việc nào khớp bộ lọc hiện tại. Hãy nới rộng bán kính hoặc tắt bớt điều
                kiện lọc.
              </Text>
            </Card>
          )}

          <Group
            justify="space-between"
            align="center"
            wrap="nowrap"
            gap="xs"
            className={classes.listHeader}
          >
            <Title order={2} size="h4">
              Danh sách việc làm ({items.length})
            </Title>

            <Group gap="xs" wrap="nowrap">
              <Popover
                opened={filtersOpened}
                onChange={(opened) => {
                  if (opened !== filtersOpened) {
                    toggleFilters();
                  }
                }}
                width={460}
                position="bottom-end"
                withArrow
                trapFocus
                shadow="md"
              >
                <Popover.Target>
                  <ActionIcon
                    variant="light"
                    color="brand"
                    aria-label={filtersOpened ? 'Đóng bộ lọc' : 'Mở bộ lọc'}
                    aria-expanded={filtersOpened}
                    onClick={toggleFilters}
                  >
                    <IconFilter size={17} />
                  </ActionIcon>
                </Popover.Target>
                <Popover.Dropdown>
                  <Stack gap="sm">
                    <Switch
                      label="Chỉ hiện việc khớp lịch rảnh"
                      checked={onlyMatchingSchedule}
                      onChange={(e) => setOnlyMatchingSchedule(e.currentTarget.checked)}
                      color="success"
                    />

                    <Grid gap="xs">
                      <Grid.Col span={{ base: 12, sm: 4 }}>
                        <Select
                          label="Bán kính"
                          value={radiusKm}
                          onChange={(v) => setRadiusKm(v ?? '0')}
                          withCheckIcon={false}
                          classNames={{ option: classes.filterSelectOption }}
                          data={[
                            { value: '2', label: '≤ 2 km' },
                            { value: '5', label: '≤ 5 km' },
                            { value: '10', label: '≤ 10 km' },
                            { value: '0', label: 'Toàn Hà Nội' },
                          ]}
                          allowDeselect={false}
                        />
                      </Grid.Col>
                      <Grid.Col span={{ base: 12, sm: 4 }}>
                        <Select
                          label="Lương tối thiểu"
                          value={minWage}
                          onChange={(v) => setMinWage(v ?? '0')}
                          withCheckIcon={false}
                          classNames={{ option: classes.filterSelectOption }}
                          data={[
                            { value: '0', label: 'Tất cả' },
                            { value: '25000', label: '≥ 25.000đ/h' },
                            { value: '30000', label: '≥ 30.000đ/h' },
                            { value: '40000', label: '≥ 40.000đ/h' },
                          ]}
                          allowDeselect={false}
                        />
                      </Grid.Col>
                      <Grid.Col span={{ base: 12, sm: 4 }}>
                        <Select
                          label="Điểm uy tín"
                          value={minTrust}
                          onChange={(v) => setMinTrust(v ?? '0')}
                          withCheckIcon={false}
                          classNames={{ option: classes.filterSelectOption }}
                          data={[
                            { value: '0', label: 'Tất cả' },
                            { value: '3.5', label: '≥ 3.5 ★' },
                            { value: '4.5', label: '≥ 4.5 ★' },
                          ]}
                          allowDeselect={false}
                        />
                      </Grid.Col>
                    </Grid>

                    <Stack gap={6}>
                      <Text size="xs" fw={600} c="dimmed">
                        Ca làm việc
                      </Text>
                      <Chip.Group
                        multiple
                        value={selectedPeriods}
                        onChange={(vals) => setSelectedPeriods(vals as ShiftPeriod[])}
                      >
                        <Group gap="xs" wrap="wrap">
                          {(
                            [
                              { value: 'morning', label: 'Ca Sáng' },
                              { value: 'afternoon', label: 'Ca Chiều' },
                              { value: 'evening', label: 'Ca Tối' },
                              { value: 'weekend', label: 'Cuối tuần' },
                            ] as const
                          ).map((shift) => (
                            <Chip
                              key={shift.value}
                              value={shift.value}
                              size="xs"
                              variant="light"
                              color="brand"
                              radius="md"
                              classNames={{
                                iconWrapper: classes.shiftChipIcon,
                                label: classes.shiftChipLabel,
                              }}
                            >
                              {shift.label}
                            </Chip>
                          ))}
                        </Group>
                      </Chip.Group>
                    </Stack>
                  </Stack>
                </Popover.Dropdown>
              </Popover>

              <Tooltip label={refreshTooltip}>
                <ActionIcon
                  variant="light"
                  color="brand"
                  loading={isFetching}
                  aria-label="Đồng bộ dữ liệu mới"
                  onClick={handleManualRefresh}
                >
                  <IconRefresh size={17} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>

          <ScrollArea className={classes.jobListScroll} type="auto" offsetScrollbars="y">
            <Stack gap="sm">
              {items.map((item) => (
                <JobListCard
                  key={item.job.id}
                  item={item}
                  isSelected={activeItem?.job.id === item.job.id}
                  onSelect={setSelectedJobId}
                />
              ))}
            </Stack>
          </ScrollArea>
        </Stack>
      </Grid.Col>

      {hasOpenedAnchorModal || anchorModalOpened ? (
        <AnchorPointModal
          opened={anchorModalOpened}
          onClose={closeAnchorModal}
          initialValue={anchorPoint}
          saving={savingAnchor}
          onSave={handleSaveAnchorPoint}
          onClear={handleClearAnchorPoint}
        />
      ) : null}
    </Grid>
  );
}
