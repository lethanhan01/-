import { useEffect } from 'react';
import { render, screen, userEvent } from '@test-utils';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMantineColorScheme } from '@mantine/core';
import type { CanonicalJob, Company, MapJobItem } from '@/domain/types';
import { JobOpenMap } from './JobOpenMap';

const mockState = vi.hoisted(() => ({
  mapInitOptions: [] as Array<{
    center: [number, number];
    zoom: number;
    style: string | object;
  }>,
  setStyleCalls: [] as Array<string | object>,
  flyToCalls: [] as Array<{ center: [number, number]; zoom: number }>,
  panToCalls: [] as Array<[number, number]>,
  zoomInCalls: 0,
  zoomOutCalls: 0,
  addSourceCalls: [] as Array<{ id: string; source: object }>,
  sourcesById: new Map<string, { setData: ReturnType<typeof vi.fn> }>(),
  addLayerCalls: [] as Array<{ id: string; type: string }>,
  addImageCalls: [] as Array<{ id: string; image: unknown }>,
  addedImageIds: new Set<string>(),
  popupSetTextCalls: [] as string[],
  markers: [] as Array<{
    element?: HTMLElement;
    anchor?: string;
    subpixelPositioning?: boolean;
    lngLat?: [number, number];
    removed: boolean;
  }>,
  eventHandlers: {} as Record<string, Array<(event?: unknown) => void>>,
  shouldThrowOnMapInit: false,
  isStyleLoaded: false,
}));

vi.mock('@openmapvn/openmapvn-gl', () => {
  class MockMap {
    constructor(options: { center: [number, number]; zoom: number; style: string | object }) {
      if (mockState.shouldThrowOnMapInit) {
        throw new Error('WebGL unavailable');
      }
      mockState.mapInitOptions.push(options);
    }

    addControl = vi.fn();

    on = vi.fn((event: string, handler: (payload?: unknown) => void) => {
      mockState.eventHandlers[event] ??= [];
      mockState.eventHandlers[event].push(handler);
    });

    off = vi.fn((event: string, handler: (payload?: unknown) => void) => {
      if (mockState.eventHandlers[event]) {
        mockState.eventHandlers[event] = mockState.eventHandlers[event].filter(
          (fn) => fn !== handler
        );
      }
    });

    hasImage = vi.fn((id: string) => mockState.addedImageIds.has(id));

    addImage = vi.fn((id: string, image: unknown) => {
      mockState.addedImageIds.add(id);
      mockState.addImageCalls.push({ id, image });
    });

    resize = vi.fn();
    remove = vi.fn();
    isStyleLoaded = vi.fn(() => mockState.isStyleLoaded);

    setStyle = vi.fn((style: string | object) => {
      mockState.setStyleCalls.push(style);
    });

    getSource = vi.fn((id: string) => mockState.sourcesById.get(id));

    addSource = vi.fn((id: string, source: object) => {
      mockState.addSourceCalls.push({ id, source });
      mockState.sourcesById.set(id, { setData: vi.fn() });
    });

    addLayer = vi.fn((layer: { id: string; type: string }) => {
      mockState.addLayerCalls.push(layer);
    });

    flyTo = vi.fn((opts: { center: [number, number]; zoom: number }) => {
      mockState.flyToCalls.push(opts);
    });

    panTo = vi.fn((lngLat: [number, number]) => {
      mockState.panToCalls.push(lngLat);
    });

    zoomIn = vi.fn(() => {
      mockState.zoomInCalls += 1;
    });

    zoomOut = vi.fn(() => {
      mockState.zoomOutCalls += 1;
    });
  }

  class MockPopup {
    setText = vi.fn((text: string) => {
      mockState.popupSetTextCalls.push(text);
      return this;
    });
    setLngLat = vi.fn(() => this);
    addTo = vi.fn(() => this);
    remove = vi.fn();
  }

  class MockMarker {
    private record: {
      element?: HTMLElement;
      anchor?: string;
      subpixelPositioning?: boolean;
      lngLat?: [number, number];
      removed: boolean;
    };

    constructor(opts?: { element?: HTMLElement; anchor?: string; subpixelPositioning?: boolean }) {
      this.record = {
        element: opts?.element,
        anchor: opts?.anchor,
        subpixelPositioning: opts?.subpixelPositioning,
        removed: false,
      };
    }

    getElement = vi.fn(() => {
      if (!this.record.element) {
        throw new Error('Marker missing element');
      }
      return this.record.element;
    });

    setLngLat = vi.fn((lngLat: [number, number]) => {
      this.record.lngLat = lngLat;
      return this;
    });

    setPopup = vi.fn(() => this);

    addTo = vi.fn(() => {
      mockState.markers.push(this.record);
      return this;
    });

    remove = vi.fn(() => {
      this.record.removed = true;
    });
  }

  class MockNavigationControl {}

  return {
    Map: MockMap,
    Marker: MockMarker,
    Popup: MockPopup,
    NavigationControl: MockNavigationControl,
  };
});

function buildSampleItems(): MapJobItem[] {
  const companies: Company[] = [
    {
      id: 'comp-hust-1',
      name: 'Highlands Coffee Tạ Quang Bửu',
      category: 'F&B - Cà phê',
      address: '15 Tạ Quang Bửu, Hai Bà Trưng, Hà Nội',
      district: 'Hai Bà Trưng',
      lat: 21.0049,
      lng: 105.8467,
      trustScore: 4.7,
      reviewCount: 18,
      mapVerified: true,
      businessLicenseCode: '0101234567',
      businessLicenseVerified: true,
      warningFlag: null,
      photos: [],
    },
    {
      id: 'comp-hust-2',
      name: 'Circle K Giải Phóng',
      category: 'Cửa hàng tiện lợi',
      address: '89 Giải Phóng, Hai Bà Trưng, Hà Nội',
      district: 'Hai Bà Trưng',
      lat: 21.0021,
      lng: 105.8412,
      trustScore: 4.4,
      reviewCount: 12,
      mapVerified: true,
      businessLicenseCode: '0109876543',
      businessLicenseVerified: true,
      warningFlag: null,
      photos: [],
    },
  ];

  const statuses: CanonicalJob['status'][] = ['new', 'urgent'];

  return statuses.map((status, idx) => {
    const company = companies[idx];
    const job: CanonicalJob = {
      id: `job-hust-${idx + 1}`,
      dedupeKey: `${company.id}:job-${idx + 1}`,
      companyId: company.id,
      title: idx === 0 ? 'Nhân viên pha chế ca tối' : 'Thu ngân bán thời gian',
      hourlyWageVnd: idx === 0 ? 32000 : 35000,
      payCycle: 'Chuyển khoản hàng tháng',
      shifts: [
        {
          id: `shift-${idx + 1}`,
          label: 'Ca Tối T2-T4-T6 (18:00 - 22:00)',
          days: ['mon', 'wed', 'fri'],
          startHour: 18,
          endHour: 22,
          period: 'evening',
        },
      ],
      description: 'Công việc part-time gần trường Bách Khoa.',
      contractTerms: {
        hasWrittenContract: true,
        depositRequired: false,
        holdIdCard: false,
        probationNote: 'Thử việc 3 buổi hưởng 100% lương.',
      },
      sourceName: 'Sinh viên Bách Khoa chia sẻ',
      status,
      postedAt: '2026-04-01T08:00:00.000Z',
      updatedAt: '2026-04-02T08:00:00.000Z',
      expiresAt: '2026-05-01T08:00:00.000Z',
      editHistory: [],
      mergedSources: ['Sinh viên Bách Khoa chia sẻ'],
      duplicateCount: 1,
    };

    return {
      job,
      company,
      distanceKm: 0.5 + idx * 0.2,
      matchPercent: 100,
    };
  });
}

function ColorSchemeSetter({ scheme }: { scheme: 'light' | 'dark' | 'auto' }) {
  const { setColorScheme } = useMantineColorScheme();
  useEffect(() => {
    setColorScheme(scheme);
  }, [scheme, setColorScheme]);
  return null;
}

describe('JobOpenMap', () => {
  beforeEach(() => {
    mockState.mapInitOptions = [];
    mockState.setStyleCalls = [];
    mockState.flyToCalls = [];
    mockState.panToCalls = [];
    mockState.zoomInCalls = 0;
    mockState.zoomOutCalls = 0;
    mockState.addSourceCalls = [];
    mockState.sourcesById = new Map();
    mockState.addLayerCalls = [];
    mockState.addImageCalls = [];
    mockState.addedImageIds = new Set<string>();
    mockState.popupSetTextCalls = [];
    mockState.markers = [];
    mockState.eventHandlers = {};
    mockState.shouldThrowOnMapInit = false;
    mockState.isStyleLoaded = false;
    vi.unstubAllEnvs();
    vi.stubEnv('NEXT_PUBLIC_OPENMAPVN_API_KEY', '');
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses exact DB center coordinates and renders distinct pin icons/anchors for job statuses and user location', () => {
    const items = buildSampleItems();

    const { container } = render(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
      />
    );

    expect(mockState.mapInitOptions[0]?.center).toEqual([105.8431, 21.0056]);

    // 1 user location marker + 2 job markers (new, urgent)
    expect(mockState.markers).toHaveLength(3);
    for (const marker of mockState.markers) {
      expect(marker.subpixelPositioning).toBe(true);
    }

    const userMarker = mockState.markers.find(
      (m) => m.element?.getAttribute('aria-label') === 'Vị trí điểm neo'
    );
    expect(userMarker?.anchor).toBe('bottom');
    expect(userMarker?.element?.querySelector('[data-kind="user-anchor"] svg')).not.toBeNull();

    const jobMarkers = mockState.markers.filter((m) => m.element?.dataset.status);
    expect(jobMarkers.map((m) => m.element?.dataset.status)).toEqual(['new', 'urgent']);
    for (const marker of jobMarkers) {
      expect(marker.anchor).toBe('center');
      const status = marker.element?.dataset.status;
      expect(marker.element?.querySelector(`[data-kind="${status}"] svg`)).not.toBeNull();
    }

    const compactLegendPins = Array.from(container.querySelectorAll('[data-compact="true"]'));
    expect(compactLegendPins.map((el) => el.getAttribute('data-kind'))).toEqual([
      'new',
      'urgent',
      'user-anchor',
    ]);
    for (const pin of compactLegendPins) {
      expect(pin.querySelector('svg')).not.toBeNull();
    }

    expect(screen.getByText('Đang tuyển')).toBeInTheDocument();
    expect(screen.getByText('Tuyển gấp')).toBeInTheDocument();
    expect(screen.queryByText('Đã cập nhật')).not.toBeInTheDocument();
    expect(screen.queryByText('Sắp hết hạn')).not.toBeInTheDocument();
    expect(screen.getByText('Điểm neo')).toBeInTheDocument();
    expect(screen.getByText(/ĐH Bách khoa Hà Nội/i)).toBeInTheDocument();
  });

  it('renders Hanoi default map with all job markers when center is null, exposes Đặt điểm neo, and transitions smoothly to GPS or a new anchor', async () => {
    const user = userEvent.setup();
    const onLocateClick = vi.fn();
    const onEditAnchor = vi.fn();
    const items = buildSampleItems();

    const { rerender } = render(
      <JobOpenMap
        center={null}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="anchor"
        gpsPosition={null}
        onLocateClick={onLocateClick}
        onEditAnchor={onEditAnchor}
      />
    );

    expect(mockState.mapInitOptions).toHaveLength(1);
    expect(mockState.mapInitOptions[0]?.center).toEqual([105.8542, 21.0285]);
    expect(mockState.mapInitOptions[0]?.zoom).toBe(12);
    expect(mockState.markers.filter((m) => m.element?.dataset.status)).toHaveLength(items.length);
    expect(mockState.markers.filter((m) => m.element?.dataset.source !== undefined)).toHaveLength(
      0
    );
    expect(screen.getByText(/Chưa đặt điểm neo/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Đặt điểm neo/i }));
    expect(onEditAnchor).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Dùng vị trí hiện tại/i }));
    expect(onLocateClick).toHaveBeenCalledTimes(1);

    // Rerender with GPS active and the exact same items reference
    rerender(
      <JobOpenMap
        center={null}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="gps"
        gpsPosition={{
          lat: 21.0056,
          lng: 105.8431,
          accuracyMeters: 50,
          capturedAt: '2026-04-06T08:00:00.000Z',
        }}
        locateRevision={1}
        onLocateClick={onLocateClick}
        onEditAnchor={onEditAnchor}
      />
    );

    expect(mockState.flyToCalls).toContainEqual(
      expect.objectContaining({ center: [105.8431, 21.0056] })
    );

    // Rerender with newly configured anchor point
    rerender(
      <JobOpenMap
        center={{ label: 'Phòng trọ Xuân Thủy', lat: 21.0368, lng: 105.7825 }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="anchor"
        gpsPosition={null}
        locateRevision={1}
        onLocateClick={onLocateClick}
        onEditAnchor={onEditAnchor}
      />
    );

    expect(mockState.flyToCalls).toContainEqual(
      expect.objectContaining({ center: [105.7825, 21.0368] })
    );
    expect(screen.getByRole('button', { name: /Đổi điểm neo/i })).toBeInTheDocument();
  });

  it('calls onSelectJob, preserves marker DOM elements on selection change, and pans map', async () => {
    const user = userEvent.setup();
    const items = buildSampleItems();
    const onSelectJob = vi.fn();

    const { rerender } = render(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={onSelectJob}
      />
    );

    const initialJobMarkerEls = mockState.markers
      .filter((m) => m.element?.dataset.status)
      .map((m) => m.element);
    expect(initialJobMarkerEls).toHaveLength(2);

    const firstPin = initialJobMarkerEls[0];
    if (!firstPin) {
      throw new Error('Missing first job marker element');
    }

    await user.click(firstPin);
    expect(onSelectJob).toHaveBeenCalledWith(items[0].job.id);
    expect(mockState.popupSetTextCalls.at(-1)).toContain(items[0].company.name);

    rerender(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={items[1].job.id}
        onSelectJob={onSelectJob}
      />
    );

    const activeJobMarkers = mockState.markers.filter(
      (m) => !m.removed && m.element?.dataset.status
    );
    expect(activeJobMarkers).toHaveLength(2);
    expect(activeJobMarkers[0]?.element).toBe(firstPin);
    expect(activeJobMarkers[1]?.element?.dataset.selected).toBe('true');
    expect(mockState.panToCalls).toContainEqual([items[1].company.lng, items[1].company.lat]);
  });

  it('renders controlled GPS pulsing marker, accuracy circle on style.load, flyTo transitions, and 1-click switcher callbacks', async () => {
    const user = userEvent.setup();
    const items = buildSampleItems();
    const onLocateClick = vi.fn();
    const onSwitchToAnchor = vi.fn();
    const hustCenter = {
      label: 'ĐH Bách khoa Hà Nội',
      lat: 21.0056,
      lng: 105.8431,
    };

    const { rerender } = render(
      <JobOpenMap
        center={hustCenter}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="anchor"
        gpsPosition={null}
        isLocating={false}
        locateRevision={0}
        onLocateClick={onLocateClick}
        onSwitchToAnchor={onSwitchToAnchor}
      />
    );

    const initialAnchorMarker = mockState.markers.find(
      (m) => m.element?.getAttribute('aria-label') === 'Vị trí điểm neo'
    );
    expect(initialAnchorMarker?.lngLat).toEqual([105.8431, 21.0056]);

    await user.click(screen.getByRole('button', { name: /Phóng to bản đồ/i }));
    await user.click(screen.getByRole('button', { name: /Thu nhỏ bản đồ/i }));
    expect(mockState.zoomInCalls).toBe(1);
    expect(mockState.zoomOutCalls).toBe(1);

    await user.click(screen.getByRole('button', { name: /Định vị vị trí hiện tại/i }));
    expect(onLocateClick).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Dùng vị trí hiện tại/i }));
    expect(onLocateClick).toHaveBeenCalledTimes(2);

    // Transition to GPS mode with 45m accuracy
    rerender(
      <JobOpenMap
        center={hustCenter}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="gps"
        gpsPosition={{
          lat: 21.0285,
          lng: 105.8542,
          accuracyMeters: 45,
          capturedAt: '2026-12-17T10:00:00.000Z',
        }}
        isLocating={false}
        locateRevision={1}
        onLocateClick={onLocateClick}
        onSwitchToAnchor={onSwitchToAnchor}
      />
    );

    const gpsMarkers = mockState.markers.filter(
      (m) => !m.removed && m.element?.getAttribute('aria-label') === 'Vị trí hiện tại của bạn (GPS)'
    );
    expect(gpsMarkers.at(-1)?.lngLat).toEqual([105.8542, 21.0285]);
    expect(gpsMarkers.at(-1)?.anchor).toBe('center');
    expect(gpsMarkers.at(-1)?.element?.querySelector('[data-kind="user-gps"] svg')).not.toBeNull();
    expect(mockState.flyToCalls).toContainEqual(
      expect.objectContaining({ center: [105.8542, 21.0285] })
    );
    expect(screen.getByText(/Vị trí hiện tại \(±45 m\)/i)).toBeInTheDocument();

    // Clicking locate button while already in GPS mode refreshes location
    await user.click(screen.getByRole('button', { name: /Cập nhật vị trí hiện tại/i }));
    expect(onLocateClick).toHaveBeenCalledTimes(3);

    // Style load syncs both radius overlay and GPS accuracy overlay
    mockState.isStyleLoaded = true;
    act(() => {
      for (const handler of mockState.eventHandlers['style.load'] ?? []) {
        handler();
      }
    });
    expect(mockState.addSourceCalls.map((s) => s.id)).toEqual(
      expect.arrayContaining(['job-radius-source', 'user-accuracy-source'])
    );
    expect(mockState.addLayerCalls.map((l) => l.id)).toEqual(
      expect.arrayContaining([
        'job-radius-fill',
        'job-radius-line',
        'user-accuracy-fill',
        'user-accuracy-line',
      ])
    );

    // 1-click switcher back to anchor point
    await user.click(screen.getByRole('button', { name: /Dùng điểm neo/i }));
    expect(onSwitchToAnchor).toHaveBeenCalledTimes(1);

    rerender(
      <JobOpenMap
        center={hustCenter}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="anchor"
        gpsPosition={{
          lat: 21.0285,
          lng: 105.8542,
          accuracyMeters: 45,
          capturedAt: '2026-12-17T10:00:00.000Z',
        }}
        isLocating={false}
        locateRevision={1}
        onLocateClick={onLocateClick}
        onSwitchToAnchor={onSwitchToAnchor}
      />
    );

    expect(mockState.flyToCalls).toContainEqual(
      expect.objectContaining({ center: [105.8431, 21.0056] })
    );
    expect(mockState.sourcesById.get('user-accuracy-source')?.setData).toHaveBeenCalledWith({
      type: 'FeatureCollection',
      features: [],
    });
  });

  it('omits accuracy circle when accuracyMeters is out of [20, 2000] bounds or null', () => {
    const items = buildSampleItems();
    const hustCenter = {
      label: 'ĐH Bách khoa Hà Nội',
      lat: 21.0056,
      lng: 105.8431,
    };

    mockState.isStyleLoaded = true;
    const { rerender } = render(
      <JobOpenMap
        center={hustCenter}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="gps"
        gpsPosition={{
          lat: 21.0285,
          lng: 105.8542,
          accuracyMeters: 15,
          capturedAt: '2026-12-17T10:00:00.000Z',
        }}
      />
    );
    expect(mockState.sourcesById.has('user-accuracy-source')).toBe(false);

    rerender(
      <JobOpenMap
        center={hustCenter}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="gps"
        gpsPosition={{
          lat: 21.0285,
          lng: 105.8542,
          accuracyMeters: 2500,
          capturedAt: '2026-12-17T10:00:00.000Z',
        }}
      />
    );
    expect(mockState.sourcesById.has('user-accuracy-source')).toBe(false);

    rerender(
      <JobOpenMap
        center={hustCenter}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
        locationSource="gps"
        gpsPosition={{
          lat: 21.0285,
          lng: 105.8542,
          accuracyMeters: null,
          capturedAt: '2026-12-17T10:00:00.000Z',
        }}
      />
    );
    expect(mockState.sourcesById.has('user-accuracy-source')).toBe(false);
  });

  it('uses OpenMapVN night-v1 style when API key is set and computed color scheme is dark', () => {
    vi.stubEnv('NEXT_PUBLIC_OPENMAPVN_API_KEY', 'test-openmap-key');
    const items = buildSampleItems();

    render(
      <>
        <ColorSchemeSetter scheme="dark" />
        <JobOpenMap
          center={{
            label: 'ĐH Bách khoa Hà Nội',
            lat: 21.0056,
            lng: 105.8431,
          }}
          radiusKm={5}
          items={items}
          selectedJobId={null}
          onSelectJob={vi.fn()}
        />
      </>
    );

    expect(mockState.setStyleCalls).toContain(
      'https://maptiles.openmap.vn/styles/night-v1/style.json?apikey=test-openmap-key'
    );
  });

  it('syncs radius overlay on style.load and falls back on map style error', () => {
    const items = buildSampleItems();

    render(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
      />
    );

    mockState.isStyleLoaded = true;
    act(() => {
      for (const handler of mockState.eventHandlers['style.load'] ?? []) {
        handler();
      }
    });
    expect(mockState.addSourceCalls).toHaveLength(1);
    expect(mockState.addLayerCalls).toHaveLength(2);

    mockState.isStyleLoaded = false;
    act(() => {
      for (const handler of mockState.eventHandlers.error ?? []) {
        handler();
      }
    });

    expect(screen.getByText(/Bản đồ ghim việc làm quanh ĐH Bách khoa Hà Nội/i)).toBeInTheDocument();
  });

  it('switches to Carto raster fallback before showing badge fallback if OpenMapVN style fails', () => {
    vi.stubEnv('NEXT_PUBLIC_OPENMAPVN_API_KEY', 'invalid-openmap-key');
    const items = buildSampleItems();

    render(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
      />
    );

    mockState.isStyleLoaded = false;
    act(() => {
      for (const handler of mockState.eventHandlers.error ?? []) {
        handler();
      }
    });

    expect(mockState.setStyleCalls.at(-1)).toMatchObject({
      sources: {
        carto: expect.objectContaining({
          type: 'raster',
        }),
      },
    });
    expect(
      screen.queryByText(/Bản đồ ghim việc làm quanh ĐH Bách khoa Hà Nội/i)
    ).not.toBeInTheDocument();

    act(() => {
      for (const handler of mockState.eventHandlers.error ?? []) {
        handler();
      }
    });

    expect(screen.getByText(/Bản đồ ghim việc làm quanh ĐH Bách khoa Hà Nội/i)).toBeInTheDocument();
  });

  it('includes active jobs and preserves legend in WebGL-unavailable fallback mode', () => {
    mockState.shouldThrowOnMapInit = true;
    const items = buildSampleItems();

    render(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
      />
    );

    expect(screen.getByText(/Bản đồ ghim việc làm quanh ĐH Bách khoa Hà Nội/i)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(items[1].company.name, 'i'))).toBeInTheDocument();
    expect(screen.getByText('Điểm neo')).toBeInTheDocument();
    expect(screen.getByText('Đang tuyển')).toBeInTheDocument();
    expect(screen.getByText('Tuyển gấp')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Dùng vị trí hiện tại/i })).toBeInTheDocument();
  });

  it('registers a transparent placeholder once on styleimagemissing and cleans up listener on unmount', () => {
    const items = buildSampleItems();

    const { unmount } = render(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
      />
    );

    const handlers = mockState.eventHandlers.styleimagemissing ?? [];
    expect(handlers.length).toBeGreaterThan(0);

    act(() => {
      for (const handler of handlers) {
        handler({ id: '' });
        handler({ id: 'road_6' });
        handler({ id: 'road_6' });
      }
    });

    expect(mockState.addImageCalls).toHaveLength(1);
    expect(mockState.addImageCalls[0]?.id).toBe('road_6');
    expect(mockState.addImageCalls[0]?.image).toEqual({
      width: 1,
      height: 1,
      data: new Uint8Array(4),
    });

    unmount();
    expect(mockState.eventHandlers.styleimagemissing ?? []).toHaveLength(0);
  });

  it('diffs job markers by job.id on items update, reusing existing DOM button elements without removing unchanged markers', () => {
    const items = buildSampleItems();
    const { rerender } = render(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={items}
        selectedJobId={null}
        onSelectJob={vi.fn()}
      />
    );

    const initialJobMarkers = mockState.markers.filter((m) => m.element?.dataset.jobId);
    expect(initialJobMarkers).toHaveLength(2);
    const firstJobMarkerRecord = initialJobMarkers.find(
      (m) => m.element?.dataset.jobId === items[0].job.id
    );
    const secondJobMarkerRecord = initialJobMarkers.find(
      (m) => m.element?.dataset.jobId === items[1].job.id
    );
    expect(firstJobMarkerRecord?.removed).toBe(false);
    expect(secondJobMarkerRecord?.removed).toBe(false);

    // Rerender keeping items[0] and removing items[1]
    rerender(
      <JobOpenMap
        center={{
          label: 'ĐH Bách khoa Hà Nội',
          lat: 21.0056,
          lng: 105.8431,
        }}
        radiusKm={5}
        items={[items[0]]}
        selectedJobId={null}
        onSelectJob={vi.fn()}
      />
    );

    // items[0] marker was reused in place (not removed), while items[1] was removed
    expect(firstJobMarkerRecord?.removed).toBe(false);
    expect(secondJobMarkerRecord?.removed).toBe(true);
    const totalCreatedJobMarkers = mockState.markers.filter((m) => m.element?.dataset.jobId);
    expect(totalCreatedJobMarkers).toHaveLength(2);
  });
});
