'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isWithinHanoiBounds } from '@/domain/jobLogic';
import type { ClientGeoPosition, LocationSource } from '@/domain/types';

export const CLIENT_LOCATION_STORAGE_KEY = 'parttime-jobs:client-location-v1';

export type ClientLocationErrorCode =
  'unsupported' | 'permission_denied' | 'position_unavailable' | 'timeout';

export interface ClientLocationError {
  code: ClientLocationErrorCode;
  title: string;
  message: string;
}

export interface UseClientLocationOptions {
  onError?: (error: ClientLocationError) => void;
}

export interface UseClientLocationResult {
  locationSource: LocationSource;
  gpsPosition: ClientGeoPosition | null;
  isLocating: boolean;
  locateRevision: number;
  isOutsideHanoi: boolean;
  lastError: ClientLocationError | null;
  requestLocation: (options?: { silent?: boolean }) => void;
  useAnchorZone: () => void;
}

interface StoredLocationPreference {
  source: LocationSource;
  position: ClientGeoPosition | null;
}

const GEOLOCATION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 10_000,
  maximumAge: 30_000,
};

function buildLocationError(code: ClientLocationErrorCode): ClientLocationError {
  switch (code) {
    case 'unsupported':
      return {
        code,
        title: 'Trình duyệt không hỗ trợ định vị',
        message:
          'Thiết bị hoặc kết nối hiện tại không hỗ trợ truy cập vị trí (cần kết nối HTTPS). Hệ thống đang giữ nguyên Khu vực neo.',
      };
    case 'permission_denied':
      return {
        code,
        title: 'Chưa cấp quyền truy cập vị trí',
        message:
          'Bạn đã từ chối quyền vị trí. Hãy nhấn vào biểu tượng ổ khóa trên thanh địa chỉ trình duyệt để bật lại quyền Vị trí rồi thử lại.',
      };
    case 'position_unavailable':
      return {
        code,
        title: 'Không thể xác định vị trí hiện tại',
        message:
          'Thiết bị chưa nhận được tín hiệu GPS hoặc vị trí mạng. Hãy kiểm tra dịch vụ định vị và thử lại.',
      };
    case 'timeout':
      return {
        code,
        title: 'Hết thời gian định vị',
        message:
          'Yêu cầu lấy vị trí mất quá lâu để phản hồi. Vui lòng thử bấm định vị lại sau vài giây.',
      };
  }
}

function mapGeolocationErrorCode(errorCode: number): ClientLocationErrorCode {
  if (errorCode === 1) {
    return 'permission_denied';
  }
  if (errorCode === 3) {
    return 'timeout';
  }
  return 'position_unavailable';
}

function isValidGeoPosition(value: unknown): value is ClientGeoPosition {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  const lat = candidate.lat;
  const lng = candidate.lng;
  const accuracyMeters = candidate.accuracyMeters;
  const capturedAt = candidate.capturedAt;

  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    typeof lng !== 'number' ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return false;
  }

  if (
    accuracyMeters !== null &&
    (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters < 0)
  ) {
    return false;
  }

  return typeof capturedAt === 'string' && capturedAt.length > 0;
}

function readStoredPreference(): StoredLocationPreference | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(CLIENT_LOCATION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    if (record.source !== 'anchor' && record.source !== 'gps') {
      return null;
    }
    const position = isValidGeoPosition(record.position) ? record.position : null;
    if (record.source === 'gps' && !position) {
      return null;
    }
    return { source: record.source, position };
  } catch {
    return null;
  }
}

function writeStoredPreference(pref: StoredLocationPreference): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.sessionStorage.setItem(CLIENT_LOCATION_STORAGE_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage quota or private-mode SecurityError
  }
}

function isGeolocationUnavailable(): boolean {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return true;
  }
  if (
    typeof window !== 'undefined' &&
    window.isSecureContext === false &&
    !['localhost', '127.0.0.1', ''].includes(window.location.hostname)
  ) {
    return true;
  }
  return false;
}

export function useClientLocation(
  options?: Readonly<UseClientLocationOptions>
): UseClientLocationResult {
  const [locationSource, setLocationSource] = useState<LocationSource>('anchor');
  const [gpsPosition, setGpsPosition] = useState<ClientGeoPosition | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locateRevision, setLocateRevision] = useState(0);
  const [lastError, setLastError] = useState<ClientLocationError | null>(null);

  const onErrorRef = useRef(options?.onError);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const latestPositionRef = useRef<ClientGeoPosition | null>(null);

  useEffect(() => {
    onErrorRef.current = options?.onError;
  }, [options?.onError]);

  useEffect(() => {
    latestPositionRef.current = gpsPosition;
  }, [gpsPosition]);

  const requestLocation = useCallback((requestOptions?: { silent?: boolean }) => {
    const silent = requestOptions?.silent ?? false;

    if (isGeolocationUnavailable()) {
      const err = buildLocationError('unsupported');
      setLastError(err);
      setIsLocating(false);
      if (!silent) {
        onErrorRef.current?.(err);
      }
      return;
    }

    const seq = ++requestSeqRef.current;
    setIsLocating(true);
    setLastError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        const nextPosition: ClientGeoPosition = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyMeters:
            typeof position.coords.accuracy === 'number' &&
            Number.isFinite(position.coords.accuracy) &&
            position.coords.accuracy >= 0
              ? Math.round(position.coords.accuracy)
              : null,
          capturedAt: new Date(position.timestamp || Date.now()).toISOString(),
        };

        latestPositionRef.current = nextPosition;
        setGpsPosition(nextPosition);
        setLocationSource('gps');
        setLocateRevision((prev) => prev + 1);
        setIsLocating(false);
        setLastError(null);
        writeStoredPreference({ source: 'gps', position: nextPosition });
      },
      (geoError) => {
        if (!mountedRef.current || requestSeqRef.current !== seq) {
          return;
        }
        const err = buildLocationError(mapGeolocationErrorCode(geoError.code));
        setIsLocating(false);
        setLastError(err);
        if (!silent) {
          onErrorRef.current?.(err);
        }
      },
      GEOLOCATION_OPTIONS
    );
  }, []);

  const useAnchorZone = useCallback(() => {
    requestSeqRef.current += 1;
    setIsLocating(false);
    setLocationSource('anchor');
    setLastError(null);
    writeStoredPreference({ source: 'anchor', position: latestPositionRef.current });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    const mountSeq = requestSeqRef.current;

    void (async () => {
      const stored = readStoredPreference();
      if (cancelled || requestSeqRef.current !== mountSeq) {
        return;
      }

      if (stored) {
        const currentPos = latestPositionRef.current;
        const isSamePosition =
          stored.position !== null &&
          currentPos !== null &&
          currentPos.lat === stored.position.lat &&
          currentPos.lng === stored.position.lng &&
          currentPos.accuracyMeters === stored.position.accuracyMeters &&
          currentPos.capturedAt === stored.position.capturedAt;

        if (stored.position && !isSamePosition) {
          latestPositionRef.current = stored.position;
          setGpsPosition(stored.position);
        }
        if (stored.source === 'gps' && stored.position && !isSamePosition) {
          setLocationSource('gps');
          setLocateRevision((prev) => prev + 1);
        }
        return;
      }

      if (
        typeof navigator === 'undefined' ||
        !navigator.geolocation ||
        !navigator.permissions?.query
      ) {
        return;
      }

      try {
        const status = await navigator.permissions.query({
          name: 'geolocation' as PermissionName,
        });
        if (cancelled || requestSeqRef.current !== mountSeq) {
          return;
        }
        if (status.state === 'granted') {
          requestLocation({ silent: true });
        }
      } catch {
        // Permissions API query is unsupported or rejected; remain on anchor until user clicks
      }
    })();

    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [requestLocation]);

  const isOutsideHanoi = useMemo(
    () =>
      locationSource === 'gps' &&
      gpsPosition !== null &&
      !isWithinHanoiBounds(gpsPosition.lat, gpsPosition.lng),
    [locationSource, gpsPosition]
  );

  return {
    locationSource,
    gpsPosition,
    isLocating,
    locateRevision,
    isOutsideHanoi,
    lastError,
    requestLocation,
    useAnchorZone,
  };
}
