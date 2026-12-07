import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CAIRO_DISTRICTS } from '../utils/civicLogic';

interface GoogleMapLocationPickerProps {
  lat: number;
  lng: number;
  onChange: (coords: { lat: number; lng: number; address?: string; district?: string }) => void;
  heightClass?: string;
}

const PickerInner: React.FC<GoogleMapLocationPickerProps> = ({ lat, lng, onChange }) => {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const { lang, t, pushToast } = useApp();

  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = searchInput.trim();
    if (!trimmed) {
      lastKeyRef.current = null;
      setSuggestions([]);
      setSearchError(null);
      return;
    }
    const key = `${trimmed}::${lang}`;
    if (lastKeyRef.current === key) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastKeyRef.current = key;
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        includedRegionCodes: ['eg'],
        language: lang,
      })
        .then((res) => {
          if (!cancelled) {
            setSuggestions(res.suggestions || []);
            setSearchError(null);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setSuggestions([]);
            setSearchError(err instanceof Error ? err.message : 'Search failed');
            if (String(err).includes('RESOURCE_EXHAUSTED') || String(err).includes('429')) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchInput, lang]);

  const handleSelectSuggestion = useCallback(
    async (s: google.maps.places.AutocompleteSuggestion) => {
      if (!s.placePrediction) return;
      try {
        const place = s.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['location', 'formattedAddress', 'displayName'],
        });
        if (place.location) {
          const nextLat = place.location.lat();
          const nextLng = place.location.lng();
          map?.panTo({ lat: nextLat, lng: nextLng });
          map?.setZoom(15);
          onChange({
            lat: Number(nextLat.toFixed(6)),
            lng: Number(nextLng.toFixed(6)),
            address: place.formattedAddress || place.displayName || s.placePrediction.text.text,
          });
        }
        setSuggestions([]);
        setSearchInput('');
        sessionTokenRef.current = null;
      } catch (err) {
        console.error('Place fetchFields error:', err);
      }
    },
    [map, onChange]
  );

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      pushToast(
        'error',
        lang === 'ar' ? 'المتصفح لا يدعم تحديد الموقع.' : 'Geolocation is not supported.'
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        map?.panTo({ lat: nextLat, lng: nextLng });
        map?.setZoom(15);
        onChange({ lat: nextLat, lng: nextLng });
      },
      () => {
        pushToast(
          'error',
          lang === 'ar'
            ? 'تعذر الحصول على موقعك الحالي. يمكنك النقر على الخريطة.'
            : 'Unable to retrieve your current location. Click the map to place a pin.'
        );
      }
    );
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('submit_search_place')}
            aria-label={t('submit_search_place')}
            className="w-full ps-9 pe-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
          {suggestions.length > 0 && (
            <ul className="absolute z-20 mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg max-h-56 overflow-y-auto">
              {suggestions.map((s) => {
                const pred = s.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(s)}
                      className="w-full text-start px-3 py-2 text-xs hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      {pred.text.text}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {searchError && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{searchError}</p>
          )}
        </div>

        <button
          type="button"
          onClick={handleLocateMe}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
        >
          <Crosshair className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{t('submit_use_location')}</span>
        </button>
      </div>

      {/* Quick district jump chips */}
      <div className="flex flex-wrap gap-1.5">
        {CAIRO_DISTRICTS.slice(0, 6).map((d) => (
          <button
            key={d.en}
            type="button"
            onClick={() => {
              map?.panTo({ lat: d.lat, lng: d.lng });
              map?.setZoom(14);
              onChange({ lat: d.lat, lng: d.lng, district: d.en, address: `${d.en}, Cairo` });
            }}
            className="px-2.5 py-1 rounded-md text-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] whitespace-nowrap"
          >
            {lang === 'ar' ? d.ar : d.en}
          </button>
        ))}
      </div>
    </div>
  );
};

export const GoogleMapLocationPicker: React.FC<GoogleMapLocationPickerProps> = ({
  lat,
  lng,
  onChange,
  heightClass = 'h-72',
}) => {
  const { theme } = useApp();

  return (
    <div className="space-y-2.5">
      <PickerInner lat={lat} lng={lng} onChange={onChange} />
      <div className={`w-full ${heightClass} rounded-xl overflow-hidden border border-[var(--border-hairline)]`}>
        <GoogleMap
          key={`picker-${theme}`}
          mapId="DEMO_MAP_ID"
          colorScheme={theme === 'dark' ? 'DARK' : 'LIGHT'}
          defaultCenter={{ lat, lng }}
          defaultZoom={13}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(e) => {
            if (e.detail.latLng) {
              onChange({
                lat: Number(e.detail.latLng.lat.toFixed(6)),
                lng: Number(e.detail.latLng.lng.toFixed(6)),
              });
            }
          }}
          style={{ width: '100%', height: '100%' }}
        >
          <AdvancedMarker
            position={{ lat, lng }}
            draggable
            onDragEnd={(e) => {
              if (e.latLng) {
                onChange({
                  lat: Number(e.latLng.lat().toFixed(6)),
                  lng: Number(e.latLng.lng().toFixed(6)),
                });
              }
            }}
          >
            <Pin background="#0F766E" borderColor="#0D5E58" glyphColor="#FFFFFF" />
          </AdvancedMarker>
        </GoogleMap>
      </div>
    </div>
  );
};
