import { Map as OpenMap, type StyleSpecification } from '@openmapvn/openmapvn-gl';

export function getOpenMapApiKey(): string {
  return process.env.NEXT_PUBLIC_OPENMAPVN_API_KEY?.trim() ?? '';
}

export function buildFallbackMapStyle(colorScheme: 'light' | 'dark'): StyleSpecification {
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

export function buildMapStyle(colorScheme: 'light' | 'dark'): string | StyleSpecification {
  const apiKey = getOpenMapApiKey();
  if (apiKey) {
    const styleName = colorScheme === 'dark' ? 'night-v1' : 'day-v1';
    return `https://maptiles.openmap.vn/styles/${styleName}/style.json?apikey=${encodeURIComponent(apiKey)}`;
  }

  return buildFallbackMapStyle(colorScheme);
}

export function initOpenMapInstance({
  container,
  style,
  center,
  zoom = 13,
  onStyleLoad,
  onError,
  onFatalError,
}: {
  container: HTMLDivElement;
  style: string | StyleSpecification;
  center: [number, number];
  zoom?: number;
  onStyleLoad?: (map: OpenMap) => void;
  onError: (map: OpenMap) => void;
  onFatalError: () => void;
}): { map: OpenMap; cleanup: () => void } | null {
  try {
    const map = new OpenMap({
      container,
      style,
      center,
      zoom,
    });

    const handleStyleLoad = () => onStyleLoad?.(map);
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

    let resizeObserver: ResizeObserver | null = null;
    let resizeRafId: number | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (typeof requestAnimationFrame !== 'function') {
          map.resize();
          return;
        }
        if (resizeRafId !== null) {
          return;
        }
        resizeRafId = requestAnimationFrame(() => {
          resizeRafId = null;
          map.resize();
        });
      });
      resizeObserver.observe(container);
    }

    return {
      map,
      cleanup: () => {
        if (resizeRafId !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(resizeRafId);
          resizeRafId = null;
        }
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
