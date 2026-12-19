'use client';

import '@openmapvn/openmapvn-gl/dist/maplibre-gl.css';

import { useEffect, useRef, useState } from 'react';
import { type Map as OpenMap, Marker } from '@openmapvn/openmapvn-gl';
import { IconMapPin, IconMinus, IconPlus } from '@tabler/icons-react';
import { createPortal } from 'react-dom';
import {
  ActionIcon,
  Box,
  Paper,
  Stack,
  Text,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core';
import { HANOI_DEFAULT_CENTER } from '@/domain/constants';
import {
  buildFallbackMapStyle,
  buildMapStyle,
  getOpenMapApiKey,
  initOpenMapInstance,
} from './mapStyle';
import classes from './AnchorPointPickerMap.module.css';

export interface AnchorPointPickerMapProps {
  selectedPoint: { lat: number; lng: number } | null;
  flyToRevision?: number;
  onPickCoordinates: (coords: { lat: number; lng: number }) => void;
}

export function AnchorPointPickerMap({
  selectedPoint,
  flyToRevision = 0,
  onPickCoordinates,
}: Readonly<AnchorPointPickerMapProps>) {
  const computedColorScheme = useComputedColorScheme('light');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<OpenMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const onPickRef = useRef(onPickCoordinates);
  const initialColorSchemeRef = useRef(computedColorScheme);
  const mountedColorSchemeRef = useRef(computedColorScheme);
  const latestColorSchemeRef = useRef(computedColorScheme);
  const usingFallbackStyleRef = useRef(!getOpenMapApiKey());
  const initialPointRef = useRef(selectedPoint);
  const prevFlyRevisionRef = useRef(flyToRevision);

  const [mapFailed, setMapFailed] = useState(false);
  const [markerEl, setMarkerEl] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    onPickRef.current = onPickCoordinates;
  }, [onPickCoordinates]);

  useEffect(() => {
    latestColorSchemeRef.current = computedColorScheme;
  }, [computedColorScheme]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) {
      return undefined;
    }

    const startPoint = initialPointRef.current;
    const startCenter: [number, number] = startPoint
      ? [startPoint.lng, startPoint.lat]
      : [HANOI_DEFAULT_CENTER.lng, HANOI_DEFAULT_CENTER.lat];

    const instance = initOpenMapInstance({
      container: el,
      style: buildMapStyle(initialColorSchemeRef.current),
      center: startCenter,
      zoom: startPoint ? 15 : 12.5,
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

    const handleMapClick = (event: { lngLat: { lat: number; lng: number } }) => {
      onPickRef.current({
        lat: Number(event.lngLat.lat.toFixed(6)),
        lng: Number(event.lngLat.lng.toFixed(6)),
      });
    };

    instance.map.on('click', handleMapClick);

    return () => {
      instance.map.off('click', handleMapClick);
      markerRef.current?.remove();
      markerRef.current = null;
      setMarkerEl(null);
      instance.cleanup();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || mountedColorSchemeRef.current === computedColorScheme) {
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

    if (!selectedPoint) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    if (!markerRef.current) {
      const el = document.createElement('div');
      el.className = classes.pinButton;
      el.setAttribute('aria-label', 'Ghim điểm neo có thể kéo thả');

      const marker = new Marker({
        element: el,
        anchor: 'bottom',
        draggable: true,
        subpixelPositioning: true,
      })
        .setLngLat([selectedPoint.lng, selectedPoint.lat])
        .addTo(map);

      marker.on('dragend', () => {
        const nextLngLat = marker.getLngLat();
        onPickRef.current({
          lat: Number(nextLngLat.lat.toFixed(6)),
          lng: Number(nextLngLat.lng.toFixed(6)),
        });
      });

      markerRef.current = marker;
      setMarkerEl(el);
    } else {
      markerRef.current.setLngLat([selectedPoint.lng, selectedPoint.lat]);
    }
  }, [selectedPoint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPoint || flyToRevision === prevFlyRevisionRef.current) {
      prevFlyRevisionRef.current = flyToRevision;
      return;
    }
    prevFlyRevisionRef.current = flyToRevision;
    map.flyTo({
      center: [selectedPoint.lng, selectedPoint.lat],
      zoom: 15,
      essential: true,
    });
  }, [selectedPoint, flyToRevision]);

  if (mapFailed) {
    return (
      <Paper withBorder radius="md" p="md">
        <Stack gap={4}>
          <Text size="sm" fw={600}>
            Không thể hiển thị bản đồ tương tác
          </Text>
          <Text size="xs" c="dimmed">
            Bạn vẫn có thể dùng ô Tìm địa chỉ hoặc nút Lấy vị trí GPS hiện tại phía trên để chọn
            điểm neo.
          </Text>
        </Stack>
      </Paper>
    );
  }

  return (
    <Box className={classes.wrapper}>
      {/* @openmapvn/openmapvn-gl requires a direct DOM node to mount the interactive picker canvas */}
      <Box ref={containerRef} className={classes.mapContainer} aria-label="Bản đồ chọn điểm neo" />
      <ActionIcon.Group
        orientation="vertical"
        className={classes.controlGroup}
        aria-label="Điều khiển bản đồ chọn điểm neo"
      >
        <Tooltip label="Phóng to" position="left">
          <ActionIcon
            variant="default"
            size="sm"
            aria-label="Phóng to bản đồ chọn điểm neo"
            onClick={() => mapRef.current?.zoomIn()}
          >
            <IconPlus size={14} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Thu nhỏ" position="left">
          <ActionIcon
            variant="default"
            size="sm"
            aria-label="Thu nhỏ bản đồ chọn điểm neo"
            onClick={() => mapRef.current?.zoomOut()}
          >
            <IconMinus size={14} />
          </ActionIcon>
        </Tooltip>
      </ActionIcon.Group>
      {selectedPoint && markerEl
        ? createPortal(
            <Box className={classes.pinShape} aria-hidden="true">
              <IconMapPin className={classes.pinIcon} size={14} stroke={2.3} />
            </Box>,
            markerEl
          )
        : null}
    </Box>
  );
}
