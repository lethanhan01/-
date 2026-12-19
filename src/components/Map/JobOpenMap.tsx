'use client';

import '@openmapvn/openmapvn-gl/dist/maplibre-gl.css';

import { type ComponentType, useEffect, useMemo, useRef, useState } from 'react';
import { Map as OpenMap, Marker, Popup, type GeoJSONSource } from '@openmapvn/openmapvn-gl';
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
import { HANOI_DEFAULT_CENTER } from '@/domain/constants';
import { JOB_STATUS_META } from '@/domain/jobLogic';
import type {
  ClientGeoPosition,
  JobStatus,
  LocationSource,
  MapJobItem,
  StudentAnchorPoint,
} from '@/domain/types';
import { theme } from '@/theme';
import {
  buildFallbackMapStyle,
  buildMapStyle,
  getOpenMapApiKey,
  initOpenMapInstance,
} from './mapStyle';
import classes from './JobOpenMap.module.css';

export type { MapJobItem };

export interface JobOpenMapProps {
  center: StudentAnchorPoint | null;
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
  onEditAnchor?: () => void;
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

interface JobMarkerEntry {
  marker: Marker;
  element: HTMLButtonElement;
  portalTarget: MarkerPortalTarget;
  lat: number;
  lng: number;
  label: string;
  kind: JobStatus;
}

interface UserMarkerEntry {
  marker: Marker;
  element: HTMLButtonElement;
  kind: PinKind;
  lat: number;
  lng: number;
  popupText: string;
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
  origin: { lat: number; lng: number } | null,
  radiusKm: number | null,
  brandColor: string
) {
  if (!map.isStyleLoaded()) {
    return;
  }

  const data: GeoJSON.FeatureCollection<GeoJSON.Polygon> =
    origin && radiusKm && radiusKm > 0
      ? createCircleFeature(origin.lng, origin.lat, radiusKm)
      : { type: 'FeatureCollection', features: [] };

  const existingSource = map.getSource(RADIUS_SOURCE_ID) as GeoJSONSource | undefined;
  if (existingSource) {
    existingSource.setData(data);
    return;
  }

  if (!origin) {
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

function syncAccuracyOverlay(
  map: OpenMap,
  origin: ActiveOriginState | null,
  accuracyColor: string
) {
  if (!map.isStyleLoaded()) {
    return;
  }

  const shouldRender =
    origin !== null &&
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
  onEditAnchor,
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

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OpenMap | null>(null);
  const jobMarkersRef = useRef<Map<string, JobMarkerEntry>>(new Map());
  const userMarkerRef = useRef<UserMarkerEntry | null>(null);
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
  const prevAnchorKeyRef = useRef<string | null>(center ? `${center.lat},${center.lng}` : null);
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
    if (!el || mapRef.current) {
      return undefined;
    }

    const startOrigin = latestOverlayRef.current.origin;
    const startCenter: [number, number] = startOrigin
      ? [startOrigin.lng, startOrigin.lat]
      : [HANOI_DEFAULT_CENTER.lng, HANOI_DEFAULT_CENTER.lat];

    const instance = initOpenMapInstance({
      container: el,
      style: buildMapStyle(initialColorSchemeRef.current),
      center: startCenter,
      zoom: startOrigin ? 13 : 12,
      onStyleLoad: (map) => {
        const { origin, radiusKm: overlayRadius } = latestOverlayRef.current;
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

    const jobMarkers = jobMarkersRef.current;

    return () => {
      popupRef.current?.remove();
      popupRef.current = null;
      userMarkerRef.current?.marker.remove();
      userMarkerRef.current = null;
      for (const entry of jobMarkers.values()) {
        entry.marker.remove();
      }
      jobMarkers.clear();
      instance.cleanup();
      mapRef.current = null;
    };
  }, []);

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
    if (!map) {
      return;
    }
    syncRadiusOverlay(map, activeOrigin, radiusKm, resolveBrandColor());
    syncAccuracyOverlay(map, activeOrigin, resolveAccuracyColor());
  }, [activeOrigin, radiusKm, computedColorScheme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (!activeOrigin) {
      if (userMarkerRef.current) {
        userMarkerRef.current.marker.remove();
        userMarkerRef.current = null;
        setUserPortalTarget(null);
      }
      return;
    }

    const isGps = activeOrigin.source === 'gps';
    const pinKind: PinKind = isGps ? 'user-gps' : 'user-anchor';
    const ariaLabel = isGps ? 'Vị trí hiện tại của bạn (GPS)' : 'Vị trí điểm neo';
    const popupText = isGps
      ? activeOrigin.accuracyMeters !== null
        ? `Vị trí hiện tại của bạn (GPS • sai số ±${activeOrigin.accuracyMeters} m)`
        : 'Vị trí hiện tại của bạn (GPS)'
      : `Điểm neo: ${activeOrigin.label}`;

    const existing = userMarkerRef.current;
    if (existing && existing.kind === pinKind) {
      existing.lat = activeOrigin.lat;
      existing.lng = activeOrigin.lng;
      existing.popupText = popupText;
      existing.element.dataset.source = activeOrigin.source;
      existing.element.setAttribute('aria-label', ariaLabel);
      existing.element.title = popupText;
      existing.marker.setLngLat([activeOrigin.lng, activeOrigin.lat]);
      return;
    }

    existing?.marker.remove();

    const el = document.createElement('button');
    el.type = 'button';
    el.className = classes.userLocationPin;
    el.dataset.source = activeOrigin.source;
    el.setAttribute('aria-label', ariaLabel);
    el.title = popupText;

    const entry: UserMarkerEntry = {
      marker: new Marker({
        element: el,
        anchor: isGps ? 'center' : 'bottom',
        subpixelPositioning: true,
      }),
      element: el,
      kind: pinKind,
      lat: activeOrigin.lat,
      lng: activeOrigin.lng,
      popupText,
    };

    el.addEventListener('click', (event) => {
      event.stopPropagation();
      if (popupRef.current && mapRef.current) {
        popupRef.current
          .setLngLat([entry.lng, entry.lat])
          .setText(entry.popupText)
          .addTo(mapRef.current);
      }
    });

    entry.marker.setLngLat([activeOrigin.lng, activeOrigin.lat]).addTo(map);
    userMarkerRef.current = entry;
    setUserPortalTarget({ key: `user-${pinKind}`, element: el, kind: pinKind });
  }, [activeOrigin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const currentAnchorKey = center ? `${center.lat},${center.lng}` : null;

    if (
      activeOrigin?.source === 'gps' &&
      locateRevision > 0 &&
      locateRevision !== prevLocateRevisionRef.current
    ) {
      map.flyTo({
        center: [activeOrigin.lng, activeOrigin.lat],
        zoom: 14.5,
        essential: true,
      });
    } else if (
      activeOrigin?.source === 'anchor' &&
      center &&
      (prevLocationSourceRef.current === 'gps' || currentAnchorKey !== prevAnchorKeyRef.current)
    ) {
      map.flyTo({
        center: [center.lng, center.lat],
        zoom: 13.5,
        essential: true,
      });
    }

    prevLocateRevisionRef.current = locateRevision;
    prevLocationSourceRef.current = activeOrigin?.source ?? 'anchor';
    prevAnchorKeyRef.current = currentAnchorKey;
  }, [activeOrigin, locateRevision, center]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const existingMap = jobMarkersRef.current;
    const nextIds = new Set(visibleItems.map((item) => item.job.id));
    let portalsChanged = false;

    for (const [jobId, entry] of existingMap) {
      if (!nextIds.has(jobId)) {
        entry.marker.remove();
        existingMap.delete(jobId);
        portalsChanged = true;
      }
    }

    const nextPortalTargets: MarkerPortalTarget[] = [];

    for (const item of visibleItems) {
      const label = formatJobTooltip(item);
      const existing = existingMap.get(item.job.id);

      if (existing) {
        if (existing.lat !== item.company.lat || existing.lng !== item.company.lng) {
          existing.lat = item.company.lat;
          existing.lng = item.company.lng;
          existing.marker.setLngLat([item.company.lng, item.company.lat]);
        }
        if (existing.label !== label) {
          existing.label = label;
          existing.element.setAttribute('aria-label', label);
          existing.element.title = label;
        }
        if (existing.kind !== item.job.status) {
          existing.kind = item.job.status;
          existing.element.dataset.status = item.job.status;
          existing.portalTarget = {
            key: item.job.id,
            element: existing.element,
            kind: item.job.status,
          };
          portalsChanged = true;
        }
        existing.element.dataset.selected =
          item.job.id === selectedJobIdRef.current ? 'true' : 'false';
        nextPortalTargets.push(existing.portalTarget);
        continue;
      }

      const el = document.createElement('button');
      el.type = 'button';
      el.className = classes.jobPin;
      el.dataset.jobId = item.job.id;
      el.dataset.status = item.job.status;
      el.dataset.selected = item.job.id === selectedJobIdRef.current ? 'true' : 'false';
      el.setAttribute('aria-label', label);
      el.title = label;

      const marker = new Marker({
        element: el,
        anchor: 'center',
        subpixelPositioning: true,
      })
        .setLngLat([item.company.lng, item.company.lat])
        .addTo(map);

      const portalTarget: MarkerPortalTarget = {
        key: item.job.id,
        element: el,
        kind: item.job.status,
      };
      const entry: JobMarkerEntry = {
        marker,
        element: el,
        portalTarget,
        lat: item.company.lat,
        lng: item.company.lng,
        label,
        kind: item.job.status,
      };

      el.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelectJobRef.current(item.job.id);
        if (popupRef.current && mapRef.current) {
          popupRef.current
            .setLngLat([entry.lng, entry.lat])
            .setText(entry.label)
            .addTo(mapRef.current);
        }
      });

      existingMap.set(item.job.id, entry);
      nextPortalTargets.push(portalTarget);
      portalsChanged = true;
    }

    if (portalsChanged) {
      setJobPortalTargets(nextPortalTargets);
    }
  }, [visibleItems]);

  useEffect(() => {
    for (const entry of jobMarkersRef.current.values()) {
      entry.element.dataset.selected =
        entry.element.dataset.jobId === selectedJobId ? 'true' : 'false';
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
  const fallbackAreaTitle = activeOrigin ? activeOrigin.label : 'Hà Nội';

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
              {isGpsActive ? 'Vị trí của bạn' : 'Điểm neo'}
            </Text>
          </Group>
        </Group>

        <Divider />

        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
          <Group gap="xs" wrap="wrap" align="center">
            <Badge
              size="sm"
              variant="light"
              color={isGpsActive ? 'success' : center ? 'neutral' : 'warning'}
              leftSection={
                isGpsActive ? <IconCurrentLocation size={12} /> : <IconMapPin size={12} />
              }
            >
              {isGpsActive ? 'GPS' : center ? 'Neo' : 'Chưa đặt điểm neo'}
            </Badge>
            <Text size="xs" c="dimmed">
              {activeOrigin ? (
                <>
                  Tâm tìm việc:{' '}
                  <Text span fw={600} c="var(--mantine-color-text)">
                    {activeOrigin.label}
                  </Text>
                </>
              ) : (
                'Đang xem toàn Hà Nội'
              )}
            </Text>
          </Group>

          <Group gap="xs" wrap="wrap">
            {onEditAnchor ? (
              <Button
                size="compact-xs"
                variant={center ? 'default' : 'filled'}
                color="brand"
                leftSection={<IconMapPin size={13} />}
                onClick={onEditAnchor}
              >
                {center ? 'Đổi điểm neo' : 'Đặt điểm neo'}
              </Button>
            ) : null}

            {isGpsActive ? (
              center ? (
                <Button
                  size="compact-xs"
                  variant="light"
                  color="neutral"
                  leftSection={<IconMapPin size={13} />}
                  onClick={onSwitchToAnchor}
                >
                  Dùng điểm neo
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
                Bản đồ ghim việc làm quanh {fallbackAreaTitle}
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
      {activeOrigin && userPortalTarget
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
