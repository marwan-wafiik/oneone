import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import Supercluster from 'supercluster';
import type * as GeoJSON from 'geojson';
import {
  Circle as CircleIcon,
  Crosshair,
  Flame,
  Layers,
  Maximize2,
  Minimize2,
  Pentagon,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ApiError,
  fetchMapReports,
  fetchReportDetail,
  updateReportStatus,
} from '../api/client';
import { BBoxCanvasOverlay } from '../components/BBoxCanvasOverlay';
import { GlobalFilterBar } from '../components/GlobalFilterBar';
import { PriorityBadge } from '../components/PriorityBadge';
import { useApp } from '../context/AppContext';
import type {
  CategoryKey,
  MapReportItem,
  PriorityLevel,
  ReportRecord,
  ReportStatus,
} from '../types/smartcity';
import {
  CATEGORIES,
  detectHotspots,
  getDistrictLabel,
  haversineKm,
  isPointInPolygon,
  PRIORITY_LEVELS,
  PRIORITY_META,
  STATUS_META,
} from '../utils/civicLogic';

type DrawMode = 'none' | 'circle' | 'polygon';

interface PointProps {
  report: MapReportItem;
}

interface AreaSelection {
  type: 'circle' | 'polygon';
  center?: { lat: number; lng: number };
  radiusKm?: number;
  vertices?: Array<{ lat: number; lng: number }>;
}

const PriorityCanvasHeatmap: React.FC<{
  visible: boolean;
  items: MapReportItem[];
}> = ({ visible, items }) => {
  const map = useMap();
  const overlayRef = useRef<google.maps.OverlayView | null>(null);
  const itemsRef = useRef<MapReportItem[]>(items);
  itemsRef.current = items;

  useEffect(() => {
    if (!map || !visible || typeof google === 'undefined') {
      if (overlayRef.current) {
        overlayRef.current.setMap(null);
        overlayRef.current = null;
      }
      return;
    }

    class HeatOverlay extends google.maps.OverlayView {
      canvas: HTMLCanvasElement | null = null;

      onAdd() {
        this.canvas = document.createElement('canvas');
        this.canvas.style.position = 'absolute';
        this.canvas.style.pointerEvents = 'none';
        const panes = this.getPanes();
        panes?.overlayLayer.appendChild(this.canvas);
      }

      draw() {
        const projection = this.getProjection();
        const bounds = map?.getBounds();
        if (!projection || !bounds || !this.canvas) return;
        const sw = projection.fromLatLngToDivPixel(bounds.getSouthWest());
        const ne = projection.fromLatLngToDivPixel(bounds.getNorthEast());
        if (!sw || !ne) return;

        const left = Math.min(sw.x, ne.x);
        const top = Math.min(sw.y, ne.y);
        const width = Math.max(1, Math.abs(ne.x - sw.x));
        const height = Math.max(1, Math.abs(sw.y - ne.y));

        this.canvas.style.left = `${left}px`;
        this.canvas.style.top = `${top}px`;
        this.canvas.width = width;
        this.canvas.height = height;

        const ctx = this.canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, width, height);

        const zoom = map?.getZoom() ?? 12;
        const radius = Math.max(18, Math.min(54, zoom * 2.8));

        for (const item of itemsRef.current) {
          const px = projection.fromLatLngToDivPixel(new google.maps.LatLng(item.lat, item.lng));
          if (!px) continue;
          const x = px.x - left;
          const y = px.y - top;
          if (x < -radius || y < -radius || x > width + radius || y > height + radius) continue;

          const w = PRIORITY_META[item.priority]?.weight ?? 2;
          const alpha = Math.min(0.45, 0.14 + w * 0.075);
          const color = PRIORITY_META[item.priority]?.color ?? '#D97706';
          const grad = ctx.createRadialGradient(x, y, 2, x, y, radius);
          grad.addColorStop(0, `${color}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`);
          grad.addColorStop(1, `${color}00`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      onRemove() {
        if (this.canvas?.parentNode) {
          this.canvas.parentNode.removeChild(this.canvas);
        }
        this.canvas = null;
      }
    }

    const overlay = new HeatOverlay();
    overlay.setMap(map);
    overlayRef.current = overlay;

    const listener = map.addListener('idle', () => {
      overlay.draw();
    });

    return () => {
      google.maps.event.removeListener(listener);
      overlay.setMap(null);
      overlayRef.current = null;
    };
  }, [map, visible]);

  useEffect(() => {
    overlayRef.current?.draw();
  }, [items]);

  return null;
};

const HotspotCirclesLayer: React.FC<{
  visible: boolean;
  hotspots: ReturnType<typeof detectHotspots>;
}> = ({ visible, hotspots }) => {
  const map = useMap();
  const circlesRef = useRef<google.maps.Circle[]>([]);

  useEffect(() => {
    circlesRef.current.forEach((c) => c.setMap(null));
    circlesRef.current = [];
    if (!map || !visible || typeof google === 'undefined') return;

    circlesRef.current = hotspots.map(
      (zone) =>
        new google.maps.Circle({
          map,
          center: { lat: zone.lat, lng: zone.lng },
          radius: Math.min(700, 220 + zone.count * 25),
          strokeColor: zone.critical_count > 0 ? '#B91C1C' : '#EA580C',
          strokeOpacity: 0.75,
          strokeWeight: 2,
          fillColor: zone.critical_count > 0 ? '#B91C1C' : '#EA580C',
          fillOpacity: 0.14,
          clickable: false,
        })
    );

    return () => {
      circlesRef.current.forEach((c) => c.setMap(null));
      circlesRef.current = [];
    };
  }, [map, visible, hotspots]);

  return null;
};

const SelectionOverlayShapes: React.FC<{
  selection: AreaSelection | null;
  draftVertices: Array<{ lat: number; lng: number }>;
}> = ({ selection, draftVertices }) => {
  const map = useMap();
  const shapeRef = useRef<google.maps.Circle | google.maps.Polygon | null>(null);
  const draftLineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (shapeRef.current) {
      shapeRef.current.setMap(null);
      shapeRef.current = null;
    }
    if (!map || !selection || typeof google === 'undefined') return;

    if (selection.type === 'circle' && selection.center && selection.radiusKm) {
      shapeRef.current = new google.maps.Circle({
        map,
        center: selection.center,
        radius: selection.radiusKm * 1000,
        strokeColor: '#0F766E',
        strokeWeight: 2,
        fillColor: '#0F766E',
        fillOpacity: 0.14,
        clickable: false,
      });
    } else if (selection.type === 'polygon' && selection.vertices && selection.vertices.length >= 3) {
      shapeRef.current = new google.maps.Polygon({
        map,
        paths: selection.vertices,
        strokeColor: '#0F766E',
        strokeWeight: 2,
        fillColor: '#0F766E',
        fillOpacity: 0.14,
        clickable: false,
      });
    }

    return () => {
      if (shapeRef.current) {
        shapeRef.current.setMap(null);
        shapeRef.current = null;
      }
    };
  }, [map, selection]);

  useEffect(() => {
    if (draftLineRef.current) {
      draftLineRef.current.setMap(null);
      draftLineRef.current = null;
    }
    if (!map || draftVertices.length < 1 || typeof google === 'undefined') return;

    draftLineRef.current = new google.maps.Polyline({
      map,
      path: draftVertices,
      strokeColor: '#0F766E',
      strokeOpacity: 0.9,
      strokeWeight: 2,
      clickable: false,
    });

    return () => {
      if (draftLineRef.current) {
        draftLineRef.current.setMap(null);
        draftLineRef.current = null;
      }
    };
  }, [map, draftVertices]);

  return null;
};

const MapControlsHeader: React.FC<{
  items: MapReportItem[];
  onFlyTo: (lat: number, lng: number, zoom?: number) => void;
}> = ({ items, onFlyTo }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const { lang, t } = useApp();
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const tokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      if (!tokenRef.current) {
        tokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: tokenRef.current,
        includedRegionCodes: ['eg'],
        language: lang,
      })
        .then((res) => {
          if (!cancelled) setSuggestions(res.suggestions || []);
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query, lang]);

  const selectPlace = async (s: google.maps.places.AutocompleteSuggestion) => {
    if (!s.placePrediction) return;
    const place = s.placePrediction.toPlace();
    await place.fetchFields({ fields: ['location'] });
    if (place.location) {
      onFlyTo(place.location.lat(), place.location.lng(), 15);
    }
    setSuggestions([]);
    setQuery('');
    tokenRef.current = null;
  };

  const fitBounds = () => {
    if (!map || items.length === 0 || typeof google === 'undefined') return;
    const bounds = new google.maps.LatLngBounds();
    items.slice(0, 500).forEach((it) => bounds.extend({ lat: it.lat, lng: it.lng }));
    map.fitBounds(bounds, 48);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative flex-1 min-w-[220px]">
        <Search className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('submit_search_place')}
          aria-label={t('submit_search_place')}
          className="w-full ps-9 pe-3 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
        {suggestions.length > 0 && (
          <ul className="absolute z-30 mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg max-h-48 overflow-y-auto">
            {suggestions.map((s) => (
              <li key={s.placePrediction?.placeId || s.placePrediction?.text.text}>
                <button
                  type="button"
                  onClick={() => void selectPlace(s)}
                  className="w-full text-start px-3 py-2 text-xs hover:bg-[var(--bg-subtle)]"
                >
                  {s.placePrediction?.text.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={fitBounds}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
      >
        <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" />
        <span>{t('map_fit_all')}</span>
      </button>
    </div>
  );
};

export const LiveMapPage: React.FC = () => {
  const { filters, lang, theme, t, fmtNum, navigate, selectedReportId, pushToast, refreshToken, triggerRefresh } =
    useApp();

  const [reports, setReports] = useState<MapReportItem[]>([]);
  const [showClusters, setShowClusters] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showHotspots, setShowHotspots] = useState(true);
  const [drawMode, setDrawMode] = useState<DrawMode>('none');
  const [circleCenter, setCircleCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [polyDraft, setPolyDraft] = useState<Array<{ lat: number; lng: number }>>([]);
  const [areaSelection, setAreaSelection] = useState<AreaSelection | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [activeId, setActiveId] = useState<number | null>(selectedReportId);
  const [drawerReport, setDrawerReport] = useState<ReportRecord | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [viewport, setViewport] = useState<{
    bounds: [number, number, number, number];
    zoom: number;
  }>({
    bounds: [31.05, 29.8, 31.6, 30.2],
    zoom: 12,
  });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);

  useEffect(() => {
    let active = true;
    fetchMapReports(filters, 5000)
      .then((res) => {
        if (active) setReports(res.items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [filters, refreshToken]);

  useEffect(() => {
    if (selectedReportId) {
      setActiveId(selectedReportId);
    }
  }, [selectedReportId]);

  useEffect(() => {
    if (!activeId) {
      setDrawerReport(null);
      return;
    }
    let active = true;
    setDrawerLoading(true);
    fetchReportDetail(activeId)
      .then((res) => {
        if (active) {
          setDrawerReport(res);
          mapInstanceRef.current?.panTo({ lat: res.lat, lng: res.lng });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setDrawerLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeId]);

  const hotspots = useMemo(() => detectHotspots(reports, 4), [reports]);

  const clusterIndex = useMemo(() => {
    const sc = new Supercluster<PointProps>({
      radius: 55,
      maxZoom: 16,
      minPoints: 2,
    });
    const features: Array<GeoJSON.Feature<GeoJSON.Point, PointProps>> = reports.map((r) => ({
      type: 'Feature',
      properties: { report: r },
      geometry: {
        type: 'Point',
        coordinates: [r.lng, r.lat],
      },
    }));
    sc.load(features);
    return sc;
  }, [reports]);

  const renderedFeatures = useMemo(() => {
    if (!showClusters) {
      return reports.slice(0, 600).map((r) => ({
        type: 'Feature' as const,
        properties: { report: r },
        geometry: { type: 'Point' as const, coordinates: [r.lng, r.lat] as [number, number] },
      }));
    }
    return clusterIndex.getClusters(viewport.bounds, Math.round(viewport.zoom));
  }, [showClusters, reports, clusterIndex, viewport]);

  const areaInsights = useMemo(() => {
    if (!areaSelection) return null;
    const inside = reports.filter((r) => {
      if (areaSelection.type === 'circle' && areaSelection.center && areaSelection.radiusKm) {
        return haversineKm(areaSelection.center.lat, areaSelection.center.lng, r.lat, r.lng) <= areaSelection.radiusKm;
      }
      if (areaSelection.type === 'polygon' && areaSelection.vertices) {
        return isPointInPolygon({ lat: r.lat, lng: r.lng }, areaSelection.vertices);
      }
      return false;
    });

    const byPriority: Record<PriorityLevel, number> = { Low: 0, Medium: 0, High: 0, Critical: 0 };
    const byCategory = new Map<CategoryKey, number>();
    let openCount = 0;

    for (const r of inside) {
      byPriority[r.priority] = (byPriority[r.priority] ?? 0) + 1;
      byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + 1);
      if (r.status === 'open' || r.status === 'in_progress') openCount += 1;
    }

    let topCat: CategoryKey | null = null;
    let topCatCount = 0;
    byCategory.forEach((cnt, k) => {
      if (cnt > topCatCount) {
        topCatCount = cnt;
        topCat = k;
      }
    });

    return {
      total: inside.length,
      openCount,
      byPriority,
      topCategory: topCat ? CATEGORIES[topCat][lang] : '—',
    };
  }, [areaSelection, reports, lang]);

  const handleMapClick = (lat: number, lng: number) => {
    if (drawMode === 'circle') {
      if (!circleCenter) {
        setCircleCenter({ lat, lng });
      } else {
        const radiusKm = Math.max(0.2, haversineKm(circleCenter.lat, circleCenter.lng, lat, lng));
        setAreaSelection({ type: 'circle', center: circleCenter, radiusKm });
        setCircleCenter(null);
        setDrawMode('none');
      }
      return;
    }
    if (drawMode === 'polygon') {
      setPolyDraft((prev) => [...prev, { lat, lng }]);
    }
  };

  const finishPolygon = () => {
    if (polyDraft.length >= 3) {
      setAreaSelection({ type: 'polygon', vertices: polyDraft });
    }
    setPolyDraft([]);
    setDrawMode('none');
  };

  const handleStatusChange = async (status: ReportStatus) => {
    if (!drawerReport) return;
    try {
      const updated = await updateReportStatus(drawerReport.id, status);
      setDrawerReport(updated);
      triggerRefresh();
      pushToast(
        'success',
        lang === 'ar'
          ? `تم تحديث حالة البلاغ #${updated.id}`
          : `Updated report #${updated.id} status.`
      );
    } catch (err) {
      if (err instanceof ApiError) pushToast('error', err.localized(lang));
    }
  };

  const toggleFullscreen = () => {
    if (!mapContainerRef.current) return;
    if (!document.fullscreenElement) {
      mapContainerRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const flyTo = useCallback((lat: number, lng: number, zoom = 15) => {
    mapInstanceRef.current?.panTo({ lat, lng });
    mapInstanceRef.current?.setZoom(zoom);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('map_title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {lang === 'ar'
              ? `${fmtNum(reports.length)} بلاغ معروض على خريطة Google Maps التفاعلية`
              : `${fmtNum(reports.length)} geo-tagged incidents rendered with interactive clustering, density, and spatial selection`}
          </p>
        </div>
      </div>

      <GlobalFilterBar />

      {/* Map Shell + Side Drawer */}
      <div
        ref={mapContainerRef}
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
      >
        {/* Map Toolbar */}
        <div className="p-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowClusters((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                showClusters
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{t('map_clusters')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                showHeatmap
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>{t('map_heatmap')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHotspots((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                showHotspots
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              <span>{t('map_hotspots')}</span>
            </button>

            <span className="h-4 w-px bg-[var(--border-hairline)] mx-1" aria-hidden="true" />

            <button
              type="button"
              onClick={() => {
                setPolyDraft([]);
                setCircleCenter(null);
                setDrawMode((m) => (m === 'circle' ? 'none' : 'circle'));
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                drawMode === 'circle'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              <CircleIcon className="w-3.5 h-3.5" />
              <span>{t('map_draw_circle')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCircleCenter(null);
                if (drawMode === 'polygon' && polyDraft.length >= 3) {
                  finishPolygon();
                } else {
                  setPolyDraft([]);
                  setDrawMode((m) => (m === 'polygon' ? 'none' : 'polygon'));
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                drawMode === 'polygon'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
              }`}
            >
              <Pentagon className="w-3.5 h-3.5" />
              <span>
                {drawMode === 'polygon' && polyDraft.length >= 3
                  ? lang === 'ar'
                    ? 'إنهاء المضلع'
                    : 'Finish Polygon'
                  : t('map_draw_polygon')}
              </span>
            </button>

            {(areaSelection || drawMode !== 'none') && (
              <button
                type="button"
                onClick={() => {
                  setAreaSelection(null);
                  setCircleCenter(null);
                  setPolyDraft([]);
                  setDrawMode('none');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('map_clear_area')}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{t('map_fullscreen')}</span>
            </button>
          </div>
        </div>

        {/* Drawing Helper Notice */}
        {drawMode !== 'none' && (
          <div className="px-4 py-2 text-xs bg-[var(--accent-soft)] text-[var(--accent)] font-medium border-b border-[var(--border-hairline)]">
            {drawMode === 'circle'
              ? circleCenter
                ? lang === 'ar'
                  ? 'اضغط على نقطة الحافة لتحديد نصف قطر الدائرة.'
                  : 'Click an outer edge point to complete the radius circle.'
                : lang === 'ar'
                ? 'اضغط على مركز الدائرة على الخريطة.'
                : 'Click the circle center on the map.'
              : `${t('map_area_hint')} (${fmtNum(polyDraft.length)} ${lang === 'ar' ? 'نقاط' : 'pts'})`}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Map Viewport */}
          <div className={`${drawerReport || areaInsights ? 'lg:col-span-8' : 'lg:col-span-12'} relative`}>
            <div className="p-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              <MapControlsHeader items={reports} onFlyTo={flyTo} />
            </div>

            <div className="relative h-[540px] w-full">
              <GoogleMap
                key={`live-${theme}`}
                mapId="DEMO_MAP_ID"
                colorScheme={theme === 'dark' ? 'DARK' : 'LIGHT'}
                defaultCenter={{ lat: 30.0444, lng: 31.2357 }}
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={(e) => {
                  if (e.detail.latLng) {
                    handleMapClick(e.detail.latLng.lat, e.detail.latLng.lng);
                  }
                }}
                onDblclick={() => {
                  if (drawMode === 'polygon' && polyDraft.length >= 3) finishPolygon();
                }}
                onIdle={(ev) => {
                  const m = ev.map;
                  mapInstanceRef.current = m;
                  const b = m.getBounds();
                  const z = m.getZoom();
                  if (b && typeof z === 'number') {
                    const sw = b.getSouthWest();
                    const ne = b.getNorthEast();
                    setViewport({
                      bounds: [sw.lng(), sw.lat(), ne.lng(), ne.lat()],
                      zoom: z,
                    });
                  }
                }}
                style={{ width: '100%', height: '100%' }}
              >
                <PriorityCanvasHeatmap visible={showHeatmap} items={reports} />
                <HotspotCirclesLayer visible={showHotspots} hotspots={hotspots} />
                <SelectionOverlayShapes selection={areaSelection} draftVertices={polyDraft} />

                {renderedFeatures.map((feat) => {
                  const [lng, lat] = feat.geometry.coordinates;
                  const props = feat.properties as Record<string, unknown>;
                  if (props.cluster) {
                    const clusterId = props.cluster_id as number;
                    const count = props.point_count as number;
                    return (
                      <AdvancedMarker
                        key={`cluster-${clusterId}`}
                        position={{ lat, lng }}
                        onClick={() => {
                          const expansionZoom = Math.min(
                            17,
                            clusterIndex.getClusterExpansionZoom(clusterId)
                          );
                          flyTo(lat, lng, expansionZoom);
                        }}
                      >
                        <div className="w-9 h-9 rounded-full bg-slate-900 dark:bg-teal-600 text-white border-2 border-white shadow-md flex items-center justify-center text-xs font-bold tabular-nums cursor-pointer hover:scale-105 transition-transform">
                          {count}
                        </div>
                      </AdvancedMarker>
                    );
                  }

                  const item = (feat.properties as PointProps).report;
                  const catColor = CATEGORIES[item.category]?.color ?? '#0F766E';
                  const prioColor = PRIORITY_META[item.priority]?.color ?? '#D97706';
                  const isCritical = item.priority === 'Critical' && item.status !== 'resolved';
                  const isSelected = activeId === item.id;

                  return (
                    <AdvancedMarker
                      key={`rep-${item.id}`}
                      position={{ lat, lng }}
                      onClick={() => setActiveId(item.id)}
                    >
                      <div className="relative flex items-center justify-center cursor-pointer">
                        {isCritical && (
                          <span
                            className="critical-marker-ring absolute w-6 h-6 rounded-full"
                            style={{ backgroundColor: prioColor }}
                            aria-hidden="true"
                          />
                        )}
                        <div
                          className={`relative rounded-full border-2 transition-transform ${
                            isSelected ? 'w-5 h-5 scale-125' : 'w-3.5 h-3.5 hover:scale-125'
                          }`}
                          style={{
                            backgroundColor: catColor,
                            borderColor: prioColor,
                            boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
                          }}
                          title={`#${item.id} ${CATEGORIES[item.category][lang]} · ${PRIORITY_META[item.priority][lang]}`}
                        />
                      </div>
                    </AdvancedMarker>
                  );
                })}
              </GoogleMap>

              {/* Compact Legend HUD */}
              <div className="absolute bottom-3 start-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur px-3 py-2 text-[11px] space-y-1 shadow-md pointer-events-none">
                <div className="flex items-center gap-2 font-mono text-[var(--text-muted)]">
                  <span>Z {fmtNum(Math.round(viewport.zoom))}</span>
                  <span>·</span>
                  <span>
                    {fmtNum(viewport.bounds[1].toFixed(3))}, {fmtNum(viewport.bounds[0].toFixed(3))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {PRIORITY_LEVELS.map((lvl) => (
                    <span key={lvl} className="inline-flex items-center gap-1">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: PRIORITY_META[lvl].color }}
                      />
                      <span>{PRIORITY_META[lvl][lang]}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Context Drawer (Area Insights + Selected Marker Details) */}
          {(drawerReport || areaInsights) && (
            <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-s border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-5 max-h-[600px] overflow-y-auto">
              {areaInsights && (
                <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                      {t('map_area_stats')}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setAreaSelection(null)}
                      aria-label="Close area insights"
                      className="p-1 rounded hover:bg-[var(--bg-subtle)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-[var(--bg-surface)] p-2 border border-[var(--border-hairline)]">
                      <span className="text-[var(--text-muted)] block">
                        {lang === 'ar' ? 'إجمالي البلاغات' : 'Incidents'}
                      </span>
                      <span className="font-mono font-bold text-base tabular-nums">
                        {fmtNum(areaInsights.total)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[var(--bg-surface)] p-2 border border-[var(--border-hairline)]">
                      <span className="text-[var(--text-muted)] block">
                        {lang === 'ar' ? 'مفتوحة / جارية' : 'Active Queue'}
                      </span>
                      <span className="font-mono font-bold text-base tabular-nums">
                        {fmtNum(areaInsights.openCount)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {PRIORITY_LEVELS.map((lvl) => (
                      <span key={lvl} className="font-mono">
                        {PRIORITY_META[lvl][lang]}: {fmtNum(areaInsights.byPriority[lvl])}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {lang === 'ar' ? 'أعلى تصنيف: ' : 'Top Category: '}
                    <strong>{areaInsights.topCategory}</strong>
                  </p>
                </div>
              )}

              {drawerLoading && (
                <p className="text-xs text-[var(--text-muted)]">
                  {lang === 'ar' ? 'جاري تحميل تفاصيل البلاغ...' : 'Loading incident details...'}
                </p>
              )}

              {drawerReport && (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs text-[var(--accent)] font-semibold">
                        #{fmtNum(drawerReport.id)} · {getDistrictLabel(drawerReport.district, lang)}
                      </p>
                      <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                        {CATEGORIES[drawerReport.category][lang]}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveId(null)}
                      aria-label="Close report drawer"
                      className="p-1 rounded-lg hover:bg-[var(--bg-subtle)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {drawerReport.image_path && (
                    <BBoxCanvasOverlay
                      imageUrl={drawerReport.image_path}
                      alt={`Report ${drawerReport.id}`}
                      detections={drawerReport.detections}
                    />
                  )}

                  <p dir="auto" className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {drawerReport.description}
                  </p>

                  <PriorityBadge
                    priority={drawerReport.priority}
                    source={drawerReport.priority_source}
                    showDisclaimer
                  />

                  <div className="text-xs text-[var(--text-muted)] space-y-1">
                    <p>
                      {t('result_nearby')}:{' '}
                      <strong className="font-mono text-[var(--text-primary)]">
                        {fmtNum(drawerReport.nearby_count)}
                      </strong>
                    </p>
                    <p className="font-mono">
                      {drawerReport.lat.toFixed(5)}, {drawerReport.lng.toFixed(5)}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {lang === 'ar' ? 'تحديث الحالة' : 'Update Status'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(STATUS_META) as ReportStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void handleStatusChange(st)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            drawerReport.status === st
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                          }`}
                        >
                          {STATUS_META[st][lang]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('detail', drawerReport.id)}
                    className="w-full px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    {t('result_view_detail')}
                  </button>
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
};
