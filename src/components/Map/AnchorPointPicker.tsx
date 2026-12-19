'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconCheck,
  IconCurrentLocation,
  IconMapPin,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { isWithinHanoiBounds } from '@/domain/jobLogic';
import type { StudentAnchorPoint } from '@/domain/types';
import { AnchorPointPickerMapDynamic } from './AnchorPointPickerMapDynamic';
import classes from './AnchorPointPicker.module.css';

interface GeocodeSearchItem {
  label: string;
  displayName: string;
  lat: number;
  lng: number;
}

export interface AnchorPointPickerProps {
  initialValue: StudentAnchorPoint | null;
  saving?: boolean;
  onSave: (next: StudentAnchorPoint) => Promise<boolean> | boolean;
  onClear?: () => Promise<boolean> | boolean;
  onCancel?: () => void;
}

export function AnchorPointPicker({
  initialValue,
  saving = false,
  onSave,
  onClear,
  onCancel,
}: Readonly<AnchorPointPickerProps>) {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    initialValue ? { lat: initialValue.lat, lng: initialValue.lng } : null
  );
  const [label, setLabel] = useState<string>(initialValue?.label ?? '');
  const [labelError, setLabelError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeSearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [isReversing, setIsReversing] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [flyToRevision, setFlyToRevision] = useState(0);

  const userEditedLabelRef = useRef<boolean>(Boolean(initialValue?.label?.trim()));
  const searchAbortRef = useRef<AbortController | null>(null);
  const reverseAbortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      searchAbortRef.current?.abort();
      reverseAbortRef.current?.abort();
    },
    []
  );

  const runReverseGeocode = useCallback(async (lat: number, lng: number) => {
    reverseAbortRef.current?.abort();
    const controller = new AbortController();
    reverseAbortRef.current = controller;

    setIsReversing(true);
    try {
      const response = await fetch(
        `/api/geocode?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`,
        { signal: controller.signal }
      );
      if (!response.ok || controller.signal.aborted) {
        return;
      }
      const data = (await response.json()) as {
        result?: { label: string; displayName: string } | null;
      };
      if (controller.signal.aborted || userEditedLabelRef.current) {
        return;
      }
      const suggested = data.result?.label?.trim();
      if (suggested) {
        setLabel(suggested);
        setLabelError(null);
      }
    } catch {
      // Fallback smoothly to manual label entry
    } finally {
      if (reverseAbortRef.current === controller) {
        setIsReversing(false);
      }
    }
  }, []);

  const handlePickFromMap = useCallback(
    (nextCoords: { lat: number; lng: number }) => {
      setCoords(nextCoords);
      setLabelError(null);
      if (!userEditedLabelRef.current) {
        void runReverseGeocode(nextCoords.lat, nextCoords.lng);
      }
    },
    [runReverseGeocode]
  );

  const handleSearch = useCallback(async () => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchMessage('Nhập ít nhất 2 ký tự để tìm kiếm địa chỉ hoặc tên trường.');
      setSearchResults([]);
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setIsSearching(true);
    setSearchMessage(null);
    try {
      const response = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        return;
      }

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setSearchResults([]);
        setSearchMessage(
          body?.error || 'Không thể tìm địa chỉ lúc này. Bạn vẫn có thể chấm trực tiếp trên bản đồ.'
        );
        return;
      }

      const data = (await response.json()) as { results?: GeocodeSearchItem[] };
      if (controller.signal.aborted) {
        return;
      }

      const nextResults = data.results ?? [];
      setSearchResults(nextResults);
      if (nextResults.length === 0) {
        setSearchMessage(
          'Không tìm thấy địa chỉ phù hợp. Hãy thử từ khóa khác hoặc chấm trực tiếp trên bản đồ.'
        );
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setSearchResults([]);
      setSearchMessage('Không thể kết nối dịch vụ tìm địa chỉ. Bạn vẫn có thể chấm trên bản đồ.');
    } finally {
      if (searchAbortRef.current === controller) {
        setIsSearching(false);
      }
    }
  }, [searchQuery]);

  const handleSelectSearchResult = (item: GeocodeSearchItem) => {
    reverseAbortRef.current?.abort();
    setCoords({ lat: item.lat, lng: item.lng });
    setFlyToRevision((prev) => prev + 1);
    setSearchResults([]);
    setSearchMessage(null);
    setLabelError(null);
    if (!userEditedLabelRef.current) {
      setLabel(item.label);
    }
  };

  const handleLocateGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      notifications.show({
        title: 'Trình duyệt không hỗ trợ định vị',
        message: 'Hãy chấm trực tiếp trên bản đồ hoặc dùng ô tìm địa chỉ.',
        color: 'warning',
      });
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextCoords = {
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        };
        setIsLocating(false);
        setCoords(nextCoords);
        setFlyToRevision((prev) => prev + 1);
        setLabelError(null);
        if (!userEditedLabelRef.current) {
          void runReverseGeocode(nextCoords.lat, nextCoords.lng);
        }
      },
      (geoError) => {
        setIsLocating(false);
        notifications.show({
          title: 'Không thể lấy vị trí GPS',
          message:
            geoError.code === 1
              ? 'Bạn đã từ chối quyền vị trí. Hãy bật lại quyền Vị trí hoặc chấm trên bản đồ.'
              : 'Không xác định được tọa độ GPS lúc này. Bạn có thể chấm trực tiếp trên bản đồ.',
          color: geoError.code === 1 ? 'warning' : 'danger',
        });
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 }
    );
  };

  const handleLabelChange = (nextValue: string) => {
    setLabel(nextValue);
    setLabelError(null);
    userEditedLabelRef.current = nextValue.trim().length > 0;
  };

  const handleSubmit = async () => {
    if (!coords) {
      setLabelError('Vui lòng chọn một vị trí trên bản đồ, tìm địa chỉ hoặc lấy GPS hiện tại.');
      return;
    }
    const trimmedLabel = label.trim();
    if (trimmedLabel.length === 0) {
      setLabelError('Vui lòng nhập tên hiển thị cho điểm neo.');
      return;
    }
    if (trimmedLabel.length > 160) {
      setLabelError('Tên điểm neo tối đa 160 ký tự.');
      return;
    }

    await onSave({
      label: trimmedLabel,
      lat: coords.lat,
      lng: coords.lng,
    });
  };

  const isOutsideHanoi = coords !== null && !isWithinHanoiBounds(coords.lat, coords.lng);

  return (
    <Stack gap="sm">
      <Group align="flex-end" gap="xs" wrap="nowrap">
        <TextInput
          flex={1}
          label="Tìm địa chỉ hoặc tên trường"
          placeholder="VD: Đại học Kinh tế Quốc dân, 144 Xuân Thủy..."
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void handleSearch();
            }
          }}
          leftSection={<IconSearch size={15} />}
          disabled={saving}
        />
        <ActionIcon
          size="lg"
          variant="filled"
          color="brand"
          loading={isSearching}
          disabled={saving}
          aria-label="Tìm địa chỉ"
          onClick={() => {
            void handleSearch();
          }}
        >
          <IconSearch size={16} />
        </ActionIcon>
      </Group>

      {searchMessage ? (
        <Text size="xs" c="dimmed">
          {searchMessage}
        </Text>
      ) : null}

      {searchResults.length > 0 ? (
        <Paper withBorder radius="sm" p={4} className={classes.resultsList}>
          <Stack gap={2}>
            {searchResults.map((item) => (
              <UnstyledButton
                key={`${item.lat}-${item.lng}-${item.displayName}`}
                className={classes.resultItem}
                onClick={() => handleSelectSearchResult(item)}
              >
                <Text size="xs" fw={600} lineClamp={1}>
                  {item.label}
                </Text>
                <Text size="xs" c="dimmed" lineClamp={1}>
                  {item.displayName}
                </Text>
              </UnstyledButton>
            ))}
          </Stack>
        </Paper>
      ) : null}

      <Group justify="space-between" align="center" wrap="wrap" gap="xs">
        <Text size="xs" c="dimmed">
          Nhấn trực tiếp lên bản đồ hoặc kéo ghim đỏ để chỉnh chính xác vị trí điểm neo.
        </Text>
        <Button
          size="xs"
          variant="light"
          color="brand"
          loading={isLocating}
          disabled={saving}
          leftSection={<IconCurrentLocation size={14} />}
          onClick={handleLocateGps}
        >
          Lấy vị trí GPS hiện tại
        </Button>
      </Group>

      <AnchorPointPickerMapDynamic
        selectedPoint={coords}
        flyToRevision={flyToRevision}
        onPickCoordinates={handlePickFromMap}
      />

      {coords ? (
        <Group gap="xs" wrap="wrap" align="center">
          <Badge
            size="sm"
            variant="light"
            color="neutral"
            leftSection={<IconMapPin size={12} />}
            className="app-tabular"
          >
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
          </Badge>
          {isReversing ? (
            <Group gap={6} wrap="nowrap">
              <Loader size="xs" />
              <Text size="xs" c="dimmed">
                Đang gợi ý tên địa điểm...
              </Text>
            </Group>
          ) : null}
        </Group>
      ) : null}

      {isOutsideHanoi ? (
        <Alert
          color="warning"
          variant="light"
          icon={<IconAlertTriangle size={16} />}
          title="Điểm neo nằm ngoài khu vực Hà Nội"
        >
          <Text size="xs">
            Dữ liệu việc làm hiện tập trung chủ yếu tại Hà Nội. Bạn vẫn có thể lưu điểm neo này và
            chọn bán kính “Toàn Hà Nội” khi tìm việc.
          </Text>
        </Alert>
      ) : null}

      <TextInput
        withAsterisk
        label="Tên hiển thị điểm neo"
        placeholder="VD: Cổng trường, Phòng trọ Ngõ Tự Do..."
        value={label}
        onChange={(event) => handleLabelChange(event.currentTarget.value)}
        error={labelError}
        disabled={saving}
        maxLength={160}
      />

      <Group justify="space-between" wrap="wrap" gap="xs" mt="xs">
        <Group gap="xs">
          {initialValue && onClear ? (
            <Button
              size="sm"
              variant="subtle"
              color="danger"
              disabled={saving}
              leftSection={<IconTrash size={15} />}
              onClick={() => {
                void onClear();
              }}
            >
              Xóa điểm neo
            </Button>
          ) : null}
        </Group>

        <Group gap="xs">
          {onCancel ? (
            <Button size="sm" variant="default" disabled={saving} onClick={onCancel}>
              Hủy
            </Button>
          ) : null}
          <Button
            size="sm"
            color="brand"
            loading={saving}
            disabled={!coords}
            leftSection={<IconCheck size={15} />}
            onClick={() => {
              void handleSubmit();
            }}
          >
            Lưu điểm neo
          </Button>
        </Group>
      </Group>
    </Stack>
  );
}
