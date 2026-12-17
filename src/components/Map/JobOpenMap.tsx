'use client';

import '@openmapvn/openmapvn-gl/dist/maplibre-gl.css';

import { type ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as OpenMap,
  Marker,
  Popup,
  type GeoJSONSource,
  type StyleSpecification,
} from '@openmapvn/openmapvn-gl';
import {
  IconBolt,
  IconCurrentLocation,
  IconMapPin,
  IconMinus,
  IconPlus,
  IconSparkles,
} from '@tabler/icons-react';
import { createPortal } from 'react-dom';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Paper,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
} from '@mantine/core';
import { JOB_STATUS_META } from '@/domain/jobLogic';
import type {
  ClientGeoPosition,
  JobStatus,
  LocationSource,
  MapJobItem,
  StudentAnchorZone,
} from '@/domain/types';
import { theme } from '@/theme';
import classes from './JobOpenMap.module.css';

export type { MapJobItem };

export interface JobOpenMapProps {
  center: StudentAnchorZone | null;
  radiusKm: number | null;
  items: MapJobItem[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  gpsPosition?: ClientGeoPosition | null;
  locationSource?: LocationSource;
  isLocating?: boolean;
  locateRevision?: number;
  onLocateClick?: () => void;
  onSwitchToAnchor?: () => void;
}

interface ActiveOriginState {
  lat: number;
  lng: number;
  label: string;
  source: LocationSource;
  accuracyMeters: number | null;
}

const MAP_VISIBLE_STATUSES = ['new', 'urgent'] as const;
const RADIUS_SOURCE_ID = 'job-radius-source';
const RADIUS_FILL_LAYER_ID = 'job-radius-fill';
const RADIUS_LINE_LAYER_ID = 'job-radius-line';

const ACCURACY_SOURCE_ID = 'user-accuracy-source';
const ACCURACY_FILL_LAYER_ID = 'user-accuracy-fill';
const ACCURACY_LINE_LAYER_ID = 'user-accuracy-line';
const MIN_ACCURACY_CIRCLE_METERS = 20;
const MAX_ACCURACY_CIRCLE_METERS = 2000;

type PinKind = JobStatus | 'user-gps' | 'user-anchor';

interface MarkerPortalTarget {
  key: string;
  element: HTMLButtonElement;
  kind: PinKind;
}

const PIN_ICON_BY_KIND: Record<
  PinKind,
  ComponentType<{ size?: number; stroke?: number; className?: string }>
> = {
  new: IconSparkles,
  urgent: IconBolt,
  'user-gps': IconCurrentLocation,
  'user-anchor': IconMapPin,
};

function MapPinVisual({ kind, compact = false }: Readonly<{ kind: PinKind; compact?: boolean }>) {
  const Icon = PIN_ICON_BY_KIND[kind];
  return (
    <Box className={classes.pinShape} mod={{ kind, compact }} aria-hidden="true">
      <Icon className={classes.pinIcon} size={compact ? 11 : 13} stroke={2.3} />
    </Box>
  );
}

function getOpenMapApiKey(): string {
  return process.env.NEXT_PUBLIC_OPENMAPVN_API_KEY?.trim() ?? '';
}

function buildFallbackMapStyle(colorScheme: 'light' | 'dark'): StyleSpecification {
  const tilePath = colorScheme === 'dark' ? 'dark_all' : 'rastertiles/voyager';
  return {
    version: 8,
    sources: {
      carto: {
        type: 'raster',
        tiles: [
          `https://a.basemaps.cartocdn.com/${tilePath}/{z}/{x}/{y}.png`,
          `https://b.basemaps.cartocdn.com/${tilePath}/{z}/{x}/{y}.png`,
          `https://c.basemaps.cartocdn.com/${tilePath}/{z}/{x}/{y}.png`,
        ],
        tileSize: 256,
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      },
    },
    layers: [
      {
        id: 'carto-tiles',
        type: 'raster',
        source: 'carto',
        minzoom: 0,
        maxzoom: 19,
      },
    ],
  };
}

function buildMapStyle(colorScheme: 'light' | 'dark'): string | StyleSpecification {
  const apiKey = getOpenMapApiKey();
  if (apiKey) {
    const styleName = colorScheme === 'dark' ? 'night-v1' : 'day-v1';
    return `https://maptiles.openmap.vn/styles/${styleName}/style.json?apikey=${encodeURIComponent(apiKey)}`;
  }

  return buildFallbackMapStyle(colorScheme);
}

function resolveBrandColor(): string {
  const fallback = theme.colors?.brand?.[6] ?? '';
  if (typeof window === 'undefined') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--mantine-color-brand-filled')
    .trim();
  return value || fallback;
}

function resolveAccuracyColor(): string {
  const fallback = resolveBrandColor();
  if (typeof window === 'undefined') {
    return fallback;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--mantine-color-danger-filled')
    .trim();
  return value || fallback;
}

function createCircleFeature(
  lng: number,
  lat: number,
  radiusKm: number
): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  const steps = 64;
  const coords: [number, number][] = [];
  const cosLat = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  const distanceX = radiusKm / (111.32 * cosLat);
  const distanceY = radiusKm / 110.574;

  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * (2 * Math.PI);
    coords.push([lng + distanceX * Math.cos(theta), lat + distanceY * Math.sin(theta)]);
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [coords],
        },
      },
    ],
  };
}

function syncRadiusOverlay(
  map: OpenMap,
  origin: { lat: number; lng: number },
  radiusKm: number | null,
  brandColor: string
) {
  if (!map.isStyleLoaded()) {
    return;
  }

  const data: GeoJSON.FeatureCollection<GeoJSON.Polygon> =
    radiusKm && radiusKm > 0
      ? createCircleFeature(origin.lng, origin.lat, radiusKm)
      : { type: 'FeatureCollection', features: [] };

  const existingSource = map.getSource(RADIUS_SOURCE_ID) as GeoJSONSource | undefined;
  if (existingSource) {
    existingSource.setData(data);
    return;
  }

  map.addSource(RADIUS_SOURCE_ID, { type: 'geojson', data });
  map.addLayer({
    id: RADIUS_FILL_LAYER_ID,
    type: 'fill',
    source: RADIUS_SOURCE_ID,
    paint: {
      'fill-color': brandColor,
      'fill-opacity': 0.08,
    },
  });
  map.addLayer({
    id: RADIUS_LINE_LAYER_ID,
    type: 'line',
    source: RADIUS_SOURCE_ID,
    paint: {
      'line-color': brandColor,
      'line-width': 1.5,
      'line-dasharray': [4, 4],
    },
  });
}

function syncAccuracyOverlay(map: OpenMap, origin: ActiveOriginState, accuracyColor: string) {
  if (!map.isStyleLoaded()) {
    return;
  }

  const shouldRender =
    origin.source === 'gps' &&
    origin.accuracyMeters !== null &&
    origin.accuracyMeters >= MIN_ACCURACY_CIRCLE_METERS &&
    origin.accuracyMeters <= MAX_ACCURACY_CIRCLE_METERS;

  const data: GeoJSON.FeatureCollection<GeoJSON.Polygon> = shouldRender
    ? createCircleFeature(origin.lng, origin.lat, origin.accuracyMeters! / 1000)
    : { type: 'FeatureCollection', features: [] };

  const existingSource = map.getSource(ACCURACY_SOURCE_ID) as GeoJSONSource | undefined;
  if (existingSource) {
    existingSource.setData(data);
    return;
  }

  if (!shouldRender) {
    return;
  }

  map.addSource(ACCURACY_SOURCE_ID, { type: 'geojson', data });
  map.addLayer({
    id: ACCURACY_FILL_LAYER_ID,
    type: 'fill',
    source: ACCURACY_SOURCE_ID,
    paint: {
      'fill-color': accuracyColor,
      'fill-opacity': 0.12,
    },
  });
  map.addLayer({
    id: ACCURACY_LINE_LAYER_ID,
    type: 'line',
    source: ACCURACY_SOURCE_ID,
    paint: {
      'line-color': accuracyColor,
      'line-width': 1,
      'line-opacity': 0.5,
    },
  });
}

function formatJobTooltip(item: MapJobItem): string {
  return `${item.company.name} • ${(item.job.hourlyWageVnd / 1000).toFixed(0)}k/h (${JOB_STATUS_META[item.job.status].label})`;
}

function initOpenMapInstance({
  container,
  style,
  center,
  onStyleLoad,
  onError,
  onFatalError,
}: {
  container: HTMLDivElement;
  style: string | StyleSpecification;
  center: [number, number];
  onStyleLoad: (map: OpenMap) => void;
  onError: (map: OpenMap) => void;
  onFatalError: () => void;
}): { map: OpenMap; cleanup: () => void } | null {
  try {
    const map = new OpenMap({
      container,
      style,
      center,
      zoom: 13,
    });

    const handleStyleLoad = () => onStyleLoad(map);
    const handleMapError = () => onError(map);
    const handleStyleImageMissing = (event: { id: string }) => {
      if (!event.id || map.hasImage(event.id)) {
        return;
      }
      map.addImage(event.id, { width: 1, height: 1, data: new Uint8Array(4) });
    };

    map.on('style.load', handleStyleLoad);
    map.on('error', handleMapError);
    map.on('styleimagemissing', handleStyleImageMissing);

    // Imperatively resize the WebGL canvas on sidebar toggle without triggering React re-renders
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        map.resize();
      });
      resizeObserver.observe(container);
    }

    return {
      map,
      cleanup: () => {
        resizeObserver?.disconnect();
        map.off('style.load', handleStyleLoad);
        map.off('error', handleMapError);
        map.off('styleimagemissing', handleStyleImageMissing);
        map.remove();
      },
    };
  } catch {
    onFatalError();
    return null;
  }
}

export function JobOpenMap({
  center,
  radiusKm,
  items,
  selectedJobId,
  onSelectJob,
  gpsPosition = null,
  locationSource = 'anchor',
  isLocating = false,
  locateRevision = 0,
  onLocateClick,
  onSwitchToAnchor,
}: Readonly<JobOpenMapProps>) {
  const computedColorScheme = useComputedColorScheme('light');
  const visibleItems = items;

  const activeOrigin: ActiveOriginState | null = useMemo(() => {
    if (locationSource === 'gps' && gpsPosition) {
      return {
        lat: gpsPosition.lat,
        lng: gpsPosition.lng,
        label:
          gpsPosition.accuracyMeters !== null
            ? `Vị trí hiện tại (±${gpsPosition.accuracyMeters} m)`
            : 'Vị trí hiện tại',
        source: 'gps',
        accuracyMeters: gpsPosition.accuracyMeters,
      };
    }

    if (!center) {
      return null;
    }

    return {
      lat: center.lat,
      lng: center.lng,
      label: center.label,
      source: 'anchor',
      accuracyMeters: null,
    };
  }, [locationSource, gpsPosition, center]);

  const hasOrigin = activeOrigin !== null;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OpenMap | null>(null);
  const jobMarkersRef = useRef<Marker[]>([]);
  const userMarkerRef = useRef<Marker | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const onSelectJobRef = useRef(onSelectJob);

  const initialColorSchemeRef = useRef(computedColorScheme);
  const mountedColorSchemeRef = useRef(computedColorScheme);
  const latestColorSchemeRef = useRef(computedColorScheme);
  const usingFallbackStyleRef = useRef(!getOpenMapApiKey());
  const selectedJobIdRef = useRef<string | null>(selectedJobId);
  const prevSelectedJobIdRef = useRef<string | null>(selectedJobId);
  const prevLocateRevisionRef = useRef<number>(locateRevision);
  const prevLocationSourceRef = useRef<LocationSource>(activeOrigin?.source ?? 'anchor');
  const latestOverlayRef = useRef<{ origin: ActiveOriginState | null; radiusKm: number | null }>({
    origin: activeOrigin,
    radiusKm,
  });

  const [mapFailed, setMapFailed] = useState(false);
  const [userPortalTarget, setUserPortalTarget] = useState<MarkerPortalTarget | null>(null);
  const [jobPortalTargets, setJobPortalTargets] = useState<MarkerPortalTarget[]>([]);

  useEffect(() => {
    onSelectJobRef.current = onSelectJob;
  }, [onSelectJob]);

  useEffect(() => {
    latestColorSchemeRef.current = computedColorScheme;
  }, [computedColorScheme]);

  useEffect(() => {
    selectedJobIdRef.current = selectedJobId;
  }, [selectedJobId]);

  useEffect(() => {
    latestOverlayRef.current = { origin: activeOrigin, radiusKm };
  }, [activeOrigin, radiusKm]);

  useEffect(() => {
    const el = containerRef.current;
    const startOrigin = latestOverlayRef.current.origin;
    if (!hasOrigin || !startOrigin || !el || mapRef.current) {
      return undefined;
    }

    const instance = initOpenMapInstance({
      container: el,
      style: buildMapStyle(initialColorSchemeRef.current),
      center: [startOrigin.lng, startOrigin.lat],
      onStyleLoad: (map) => {
        const { origin, radiusKm: overlayRadius } = latestOverlayRef.current;
        if (!origin) {
          return;
        }
        syncRadiusOverlay(map, origin, overlayRadius, resolveBrandColor());
        syncAccuracyOverlay(map, origin, resolveAccuracyColor());
      },
      onError: (map) => {
        if (map.isStyleLoaded()) {
          return;
        }
        if (!usingFallbackStyleRef.current) {
          usingFallbackStyleRef.current = true;
          map.setStyle(buildFallbackMapStyle(latestColorSchemeRef.current));
          return;
        }
        setMapFailed(true);
      },
      onFatalError: () => {
        setMapFailed(true);
      },
    });

    if (!instance) {
      return undefined;
    }

    mapRef.current = instance.map;
    popupRef.current = new Popup({
      closeButton: false,
      offset: 14,
      className: classes.mapPopup,
    });

    return () => {
      popupRef.current?.remove();
      popupRef.current = null;
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      for (const marker of jobMarkersRef.current) {
        marker.remove();
      }
      jobMarkersRef.current = [];
      instance.cleanup();
      mapRef.current = null;
    };
  }, [hasOrigin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (mountedColorSchemeRef.current === computedColorScheme) {
      return;
    }
    mountedColorSchemeRef.current = computedColorScheme;
    map.setStyle(
      usingFallbackStyleRef.current
        ? buildFallbackMapStyle(computedColorScheme)
        : buildMapStyle(computedColorScheme)
    );
  }, [computedColorScheme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeOrigin) {
      return;
    }
    syncRadiusOverlay(map, activeOrigin, radiusKm, resolveBrandColor());
    syncAccuracyOverlay(map, activeOrigin, resolveAccuracyColor());
  }, [activeOrigin, radiusKm, computedColorScheme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeOrigin) {
      return;
    }

    const isGps = activeOrigin.source === 'gps';
    const pinKind: PinKind = isGps ? 'user-gps' : 'user-anchor';
    const ariaLabel = isGps ? 'Vị trí hiện tại của bạn (GPS)' : 'Vị trí khu vực neo';
    const popupText = isGps
      ? activeOrigin.accuracyMeters !== null
        ? `Vị trí hiện tại của bạn (GPS • sai số ±${activeOrigin.accuracyMeters} m)`
        : 'Vị trí hiện tại của bạn (GPS)'
      : `Khu vực neo: ${activeOrigin.label}`;

    userMarkerRef.current?.remove();
    const el = document.createElement('button');
    el.type = 'button';
    el.className = classes.userLocationPin;
    el.dataset.source = activeOrigin.source;
    el.setAttribute('aria-label', ariaLabel);
    el.title = popupText;

    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (popupRef.current && mapRef.current) {
        popupRef.current
          .setLngLat([activeOrigin.lng, activeOrigin.lat])
          .setText(popupText)
          .addTo(mapRef.current);
      }
    });

    userMarkerRef.current = new Marker({
      element: el,
      anchor: isGps ? 'center' : 'bottom',
      subpixelPositioning: true,
    })
      .setLngLat([activeOrigin.lng, activeOrigin.lat])
      .addTo(map);
    setUserPortalTarget({ key: `user-${pinKind}`, element: el, kind: pinKind });
  }, [activeOrigin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeOrigin) {
      return;
    }

    if (
      activeOrigin.source === 'gps' &&
      locateRevision > 0 &&
      locateRevision !== prevLocateRevisionRef.current
    ) {
      map.flyTo({
        center: [activeOrigin.lng, activeOrigin.lat],
        zoom: 14.5,
        essential: true,
      });
    } else if (
      prevLocationSourceRef.current === 'gps' &&
      activeOrigin.source === 'anchor' &&
      center
    ) {
      map.flyTo({
        center: [center.lng, center.lat],
        zoom: 13.5,
        essential: true,
      });
    }

    prevLocateRevisionRef.current = locateRevision;
    prevLocationSourceRef.current = activeOrigin.source;
  }, [activeOrigin, locateRevision, center]);

  useEffect(() => {
    const map = mapRef.current;
    if (!hasOrigin || !map) {
      return;
    }

    for (const marker of jobMarkersRef.current) {
      marker.remove();
    }
    jobMarkersRef.current = [];
    const nextPortalTargets: MarkerPortalTarget[] = [];

    for (const item of visibleItems) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = classes.jobPin;
      el.dataset.jobId = item.job.id;
      el.dataset.status = item.job.status;
      el.dataset.selected = item.job.id === selectedJobIdRef.current ? 'true' : 'false';
      const label = formatJobTooltip(item);
      el.setAttribute('aria-label', label);
      el.title = label;

      el.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelectJobRef.current(item.job.id);
        if (popupRef.current && mapRef.current) {
          popupRef.current
            .setLngLat([item.company.lng, item.company.lat])
            .setText(label)
            .addTo(mapRef.current);
        }
      });

      const marker = new Marker({
        element: el,
        anchor: 'center',
        subpixelPositioning: true,
      })
        .setLngLat([item.company.lng, item.company.lat])
        .addTo(map);
      jobMarkersRef.current.push(marker);
      nextPortalTargets.push({ key: item.job.id, element: el, kind: item.job.status });
    }
    setJobPortalTargets(nextPortalTargets);
  }, [visibleItems, hasOrigin]);

  useEffect(() => {
    for (const marker of jobMarkersRef.current) {
      const el = marker.getElement();
      el.dataset.selected = el.dataset.jobId === selectedJobId ? 'true' : 'false';
    }

    const map = mapRef.current;
    if (!map || !selectedJobId || prevSelectedJobIdRef.current === selectedJobId) {
      prevSelectedJobIdRef.current = selectedJobId;
      return;
    }
    prevSelectedJobIdRef.current = selectedJobId;

    const selected = visibleItems.find((item) => item.job.id === selectedJobId);
    if (!selected) {
      return;
    }

    map.panTo([selected.company.lng, selected.company.lat], { duration: 400 });
    popupRef.current
      ?.setLngLat([selected.company.lng, selected.company.lat])
      .setText(formatJobTooltip(selected))
      .addTo(map);
  }, [selectedJobId, visibleItems]);

  const handleZoomIn = () => {
    mapRef.current?.zoomIn();
  };

  const handleZoomOut = () => {
    mapRef.current?.zoomOut();
  };

  const handleLocateButtonClick = () => {
    if (onLocateClick) {
      onLocateClick();
      return;
    }
    if (activeOrigin) {
      mapRef.current?.flyTo({
        center: [activeOrigin.lng, activeOrigin.lat],
        zoom: 14.5,
        essential: true,
      });
    }
  };

  const isGpsActive = activeOrigin?.source === 'gps';
  const activeUserPinKind: PinKind = isGpsActive ? 'user-gps' : 'user-anchor';
  const locateLabel = isGpsActive ? 'Cập nhật vị trí hiện tại' : 'Định vị vị trí hiện tại';

  if (!activeOrigin) {
    return (
      <Stack gap="xs" className={classes.mapRoot}>
        <Paper withBorder p="md" radius="md">
          <Stack gap="sm" align="flex-start">
            <Text size="sm" fw={600}>
              Chưa có dữ liệu Khu vực neo trong cơ sở dữ liệu
            </Text>
            <Text size="xs" c="dimmed">
              Bản đồ chưa có tọa độ mặc định từ cơ sở dữ liệu. Hãy bật định vị GPS để xem việc làm
              quanh vị trí hiện tại của bạn.
            </Text>
            <Button
              size="xs"
              variant="light"
              color="brand"
              loading={isLocating}
              leftSection={<IconCurrentLocation size={14} />}
              onClick={handleLocateButtonClick}
            >
              Dùng vị trí hiện tại
            </Button>
          </Stack>
        </Paper>
      </Stack>
    );
  }

  const legend = (
    <Paper withBorder radius="md" p="sm">
      <Stack gap="xs">
        <Group gap="lg" wrap="wrap" align="center">
          {MAP_VISIBLE_STATUSES.map((statusKey) => (
            <Group key={statusKey} gap="xs" wrap="nowrap">
              <MapPinVisual kind={statusKey} compact />
              <Text size="sm" fw={600}>
                {JOB_STATUS_META[statusKey].label}
              </Text>
            </Group>
          ))}
          <Group gap="xs" wrap="nowrap">
            <MapPinVisual kind={activeUserPinKind} compact />
            <Text size="sm" fw={600}>
              {isGpsActive ? 'Vị trí của bạn' : 'Khu vực neo'}
            </Text>
          </Group>
        </Group>

        <Divider />

        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
          <Group gap="xs" wrap="wrap" align="center">
            <Badge
              size="sm"
              variant="light"
              color={isGpsActive ? 'success' : 'neutral'}
              leftSection={
                isGpsActive ? <IconCurrentLocation size={12} /> : <IconMapPin size={12} />
              }
            >
              {isGpsActive ? 'GPS' : 'Neo'}
            </Badge>
            <Text size="xs" c="dimmed">
              Tâm tìm việc:{' '}
              <Text span fw={600} c="var(--mantine-color-text)">
                {activeOrigin.label}
              </Text>
            </Text>
          </Group>

          {isGpsActive ? (
            center ? (
              <Button
                size="compact-xs"
                variant="light"
                color="neutral"
                leftSection={<IconMapPin size={13} />}
                onClick={onSwitchToAnchor}
              >
                Dùng khu vực neo
              </Button>
            ) : null
          ) : (
            <Button
              size="compact-xs"
              variant="light"
              color="brand"
              loading={isLocating}
              leftSection={<IconCurrentLocation size={13} />}
              onClick={handleLocateButtonClick}
            >
              Dùng vị trí hiện tại
            </Button>
          )}
        </Group>
      </Stack>
    </Paper>
  );

  if (mapFailed) {
    return (
      <Stack gap="xs" className={classes.mapRoot}>
        <Paper withBorder p="md" radius="md">
          <Stack gap="xs">
            <Group justify="space-between" wrap="wrap">
              <Text size="sm" fw={600}>
                Bản đồ ghim việc làm quanh {activeOrigin.label}
              </Text>
              <ButtonFallbackLocate
                label={locateLabel}
                active={isGpsActive}
                loading={isLocating}
                onClick={handleLocateButtonClick}
              />
            </Group>
            <Group gap="xs">
              {visibleItems.map((item) => (
                <UnstyledButton key={item.job.id} onClick={() => onSelectJob(item.job.id)}>
                  <Badge
                    color={JOB_STATUS_META[item.job.status].color}
                    variant={item.job.id === selectedJobId ? 'filled' : 'light'}
                  >
                    {item.company.name}
                    {item.distanceKm !== null ? ` • ${item.distanceKm.toFixed(1)} km` : ''}
                  </Badge>
                </UnstyledButton>
              ))}
            </Group>
          </Stack>
        </Paper>
        {legend}
      </Stack>
    );
  }

  return (
    <Stack gap="xs" className={classes.mapRoot}>
      <Box className={classes.mapWrapper}>
        {/* @openmapvn/openmapvn-gl requires a direct DOM container node to mount WebGL canvas and markers */}
        <Box
          ref={containerRef}
          className={classes.mapContainer}
          aria-label="Bản đồ việc làm thêm tại Hà Nội"
        />
        <ActionIcon.Group
          orientation="vertical"
          className={classes.controlGroup}
          aria-label="Điều khiển bản đồ"
        >
          <Tooltip label="Phóng to bản đồ" position="left">
            <ActionIcon
              variant="default"
              size="md"
              aria-label="Phóng to bản đồ"
              onClick={handleZoomIn}
            >
              <IconPlus size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Thu nhỏ bản đồ" position="left">
            <ActionIcon
              variant="default"
              size="md"
              aria-label="Thu nhỏ bản đồ"
              onClick={handleZoomOut}
            >
              <IconMinus size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={locateLabel} position="left">
            <ActionIcon
              variant={isGpsActive ? 'filled' : 'default'}
              color={isGpsActive ? 'brand' : undefined}
              size="md"
              loading={isLocating}
              aria-label={locateLabel}
              onClick={handleLocateButtonClick}
            >
              <IconCurrentLocation size={16} />
            </ActionIcon>
          </Tooltip>
        </ActionIcon.Group>
      </Box>
      {userPortalTarget
        ? createPortal(
            <MapPinVisual kind={userPortalTarget.kind} />,
            userPortalTarget.element,
            userPortalTarget.key
          )
        : null}
      {jobPortalTargets.map((target) =>
        createPortal(<MapPinVisual kind={target.kind} />, target.element, target.key)
      )}
      {legend}
    </Stack>
  );
}

function ButtonFallbackLocate({
  label,
  active,
  loading,
  onClick,
}: Readonly<{ label: string; active: boolean; loading: boolean; onClick: () => void }>) {
  return (
    <Tooltip label={label}>
      <ActionIcon
        variant={active ? 'filled' : 'light'}
        color="brand"
        size="md"
        loading={loading}
        aria-label={label}
        onClick={onClick}
      >
        <IconCurrentLocation size={16} />
      </ActionIcon>
    </Tooltip>
  );
}
