import { createElement, StrictMode, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLIENT_LOCATION_STORAGE_KEY,
  useClientLocation,
  type ClientLocationError,
} from './useClientLocation';

function createGeoPosition(lat: number, lng: number, accuracy = 35): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  };
}

function createGeoError(code: number, message = 'Geolocation error'): GeolocationPositionError {
  return {
    code,
    message,
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  };
}

describe('useClientLocation', () => {
  const originalPermissions = navigator.permissions;

  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: undefined,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: originalPermissions,
    });
    vi.restoreAllMocks();
  });

  it('starts in anchor mode without auto-prompting when permission is prompt and storage is empty', async () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: {
        query: vi.fn().mockResolvedValue({ state: 'prompt' }),
      },
    });

    const { result } = renderHook(() => useClientLocation());

    await waitFor(() => {
      expect(navigator.permissions.query).toHaveBeenCalledWith({ name: 'geolocation' });
    });

    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(result.current.locationSource).toBe('anchor');
    expect(result.current.gpsPosition).toBeNull();
    expect(result.current.isOutsideHanoi).toBe(false);
  });

  it('auto-fetches GPS silently once on mount when browser permission is already granted', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(createGeoPosition(21.0368, 105.7825, 42));
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: {
        query: vi.fn().mockResolvedValue({ state: 'granted' }),
      },
    });

    const onError = vi.fn();
    const { result } = renderHook(() => useClientLocation({ onError }));

    await waitFor(() => {
      expect(result.current.locationSource).toBe('gps');
    });

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(result.current.gpsPosition).toMatchObject({
      lat: 21.0368,
      lng: 105.7825,
      accuracyMeters: 42,
    });
    expect(result.current.isOutsideHanoi).toBe(false);
    expect(onError).not.toHaveBeenCalled();
  });

  it('restores saved GPS state from sessionStorage and respects explicit anchor preference even when permission is granted', async () => {
    window.sessionStorage.setItem(
      CLIENT_LOCATION_STORAGE_KEY,
      JSON.stringify({
        source: 'gps',
        position: {
          lat: 21.0285,
          lng: 105.8542,
          accuracyMeters: 28,
          capturedAt: '2026-12-17T10:00:00.000Z',
        },
      })
    );

    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: {
        query: vi.fn().mockResolvedValue({ state: 'granted' }),
      },
    });

    const { result, unmount } = renderHook(() => useClientLocation());

    await waitFor(() => {
      expect(result.current.locationSource).toBe('gps');
    });
    expect(result.current.gpsPosition?.lat).toBe(21.0285);
    expect(getCurrentPosition).not.toHaveBeenCalled();

    // User switches explicitly to anchor zone; remount must stay on anchor without auto-fetching GPS
    act(() => {
      result.current.useAnchorZone();
    });
    expect(result.current.locationSource).toBe('anchor');
    unmount();

    const remount = renderHook(() => useClientLocation());
    await waitFor(() => {
      expect(remount.result.current.locationSource).toBe('anchor');
    });
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('recovers safely when sessionStorage contains malformed JSON or throws SecurityError', async () => {
    window.sessionStorage.setItem(CLIENT_LOCATION_STORAGE_KEY, '{broken-json');
    const first = renderHook(() => useClientLocation());
    expect(first.result.current.locationSource).toBe('anchor');
    expect(first.result.current.gpsPosition).toBeNull();
    first.unmount();

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    const second = renderHook(() => useClientLocation());
    expect(second.result.current.locationSource).toBe('anchor');
    act(() => {
      second.result.current.useAnchorZone();
    });
    expect(second.result.current.locationSource).toBe('anchor');
  });

  it('classifies unsupported, permission_denied, position_unavailable, and timeout errors and suppresses notifications when silent', () => {
    const errors: ClientLocationError[] = [];
    const onError = vi.fn((err: ClientLocationError) => errors.push(err));

    // 1. Unsupported (navigator.geolocation is undefined)
    const unsupportedHook = renderHook(() => useClientLocation({ onError }));
    act(() => {
      unsupportedHook.result.current.requestLocation();
    });
    expect(errors.at(-1)?.code).toBe('unsupported');
    expect(unsupportedHook.result.current.lastError?.code).toBe('unsupported');
    unsupportedHook.unmount();

    // 2. permission_denied, position_unavailable, timeout
    let nextCode = 1;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((_ok: PositionCallback, errCb?: PositionErrorCallback) => {
          errCb?.(createGeoError(nextCode));
        }),
      },
    });

    const hook = renderHook(() => useClientLocation({ onError }));

    nextCode = 1;
    act(() => hook.result.current.requestLocation());
    expect(errors.at(-1)?.code).toBe('permission_denied');

    nextCode = 2;
    act(() => hook.result.current.requestLocation());
    expect(errors.at(-1)?.code).toBe('position_unavailable');

    nextCode = 3;
    act(() => hook.result.current.requestLocation());
    expect(errors.at(-1)?.code).toBe('timeout');

    // Silent call does not invoke onError
    const countBeforeSilent = onError.mock.calls.length;
    act(() => hook.result.current.requestLocation({ silent: true }));
    expect(onError).toHaveBeenCalledTimes(countBeforeSilent);
  });

  it('ignores stale geolocation callbacks if user switches to anchor before GPS resolves (race condition guard)', () => {
    let resolvePendingSuccess: PositionCallback | null = null;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          resolvePendingSuccess = success;
        }),
      },
    });

    const { result } = renderHook(() => useClientLocation());

    act(() => {
      result.current.requestLocation();
    });
    expect(result.current.isLocating).toBe(true);

    act(() => {
      result.current.useAnchorZone();
    });
    expect(result.current.isLocating).toBe(false);
    expect(result.current.locationSource).toBe('anchor');

    // Stale GPS response arrives late
    act(() => {
      resolvePendingSuccess?.(createGeoPosition(21.0368, 105.7825, 25));
    });

    expect(result.current.locationSource).toBe('anchor');
    expect(result.current.gpsPosition).toBeNull();
  });

  it('flags isOutsideHanoi when active GPS coordinates are outside Hanoi bounds', () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback) => {
          success(createGeoPosition(10.7769, 106.7009, 50));
        }),
      },
    });

    const { result } = renderHook(() => useClientLocation());

    act(() => {
      result.current.requestLocation();
    });

    expect(result.current.locationSource).toBe('gps');
    expect(result.current.isOutsideHanoi).toBe(true);
    expect(result.current.locateRevision).toBe(1);

    act(() => {
      result.current.useAnchorZone();
    });
    expect(result.current.isOutsideHanoi).toBe(false);
  });

  it('restores sessionStorage GPS position only once under React StrictMode double-mount', async () => {
    window.sessionStorage.setItem(
      CLIENT_LOCATION_STORAGE_KEY,
      JSON.stringify({
        source: 'gps',
        position: {
          lat: 21.0285,
          lng: 105.8542,
          accuracyMeters: 28,
          capturedAt: '2026-12-17T10:00:00.000Z',
        },
      })
    );

    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(StrictMode, null, children);
    const { result } = renderHook(() => useClientLocation(), { wrapper });

    await waitFor(() => {
      expect(result.current.locationSource).toBe('gps');
    });
    expect(result.current.locateRevision).toBe(1);
    expect(result.current.gpsPosition?.lat).toBe(21.0285);
  });
});
