import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Car,
  Compass,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Train,
  X,
} from 'lucide-react';

interface MapLatLngLiteral {
  lat: number;
  lng: number;
}

interface MapLatLngLike {
  lat: number | (() => number);
  lng: number | (() => number);
}

interface MapPlacePrediction {
  placeId?: string;
  text: { text: string };
  toPlace: () => {
    id?: string;
    displayName?: string;
    formattedAddress?: string;
    location?: { lat: () => number; lng: () => number } | null;
    viewport?: unknown;
    fetchFields: (opts: { fields: string[] }) => Promise<void>;
  };
}

interface MapAutocompleteSuggestion {
  placePrediction?: MapPlacePrediction;
}

interface MapPolyline {
  getMap: () => unknown;
  setMap: (map: unknown) => void;
  setOptions: (opts: { strokeColor?: string; strokeOpacity?: number; strokeWeight?: number }) => void;
}

interface MapRouteItem {
  distanceMeters?: number;
  durationMillis?: number;
  viewport?: unknown;
  createPolylines: () => MapPolyline[];
}

interface PlacesLibShape {
  AutocompleteSessionToken: new () => object;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions: (req: {
      input: string;
      sessionToken?: object | null;
    }) => Promise<{ suggestions?: MapAutocompleteSuggestion[] }>;
  };
}

interface RoutesLibShape {
  Route: {
    computeRoutes: (req: {
      origin: MapLatLngLiteral;
      destination: MapLatLngLiteral;
      travelMode: TravelModeOption;
      fields: string[];
    }) => Promise<{ routes?: MapRouteItem[] }>;
  };
}

interface GoogleMapsTabProps {
  isDark: boolean;
  onOpenExternal?: (url: string) => void;
}

interface SelectedPlaceInfo {
  id: string;
  name: string;
  address: string;
  location: MapLatLngLiteral;
}

interface RouteSummary {
  distanceText: string;
  durationText: string;
}

type TravelModeOption = 'DRIVING' | 'WALKING' | 'TRANSIT' | 'TWO_WHEELER';

const DEFAULT_MAP_CENTER: MapLatLngLiteral = { lat: 28.6139, lng: 77.209 };

const QUICK_VIEWPORTS: Array<{
  id: string;
  label: string;
  center: MapLatLngLiteral;
  zoom: number;
}> = [
  { id: 'in', label: 'India', center: { lat: 22.9734, lng: 78.6569 }, zoom: 5 },
  { id: 'delhi', label: 'Delhi NCR', center: { lat: 28.6139, lng: 77.209 }, zoom: 11 },
  { id: 'mumbai', label: 'Mumbai', center: { lat: 19.076, lng: 72.8777 }, zoom: 11 },
  { id: 'blr', label: 'Bengaluru', center: { lat: 12.9716, lng: 77.5946 }, zoom: 11 },
  { id: 'global', label: 'World', center: { lat: 25.0, lng: 20.0 }, zoom: 2 },
];

function isQuotaOrAuthError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('QuotaExceeded') ||
    msg.includes('OverQuotaMapError') ||
    msg.includes('429')
  );
}

function serializeLatLngVal(pt: MapLatLngLike | null | undefined): string {
  if (!pt) return '';
  const lat = typeof pt.lat === 'function' ? pt.lat() : pt.lat;
  const lng = typeof pt.lng === 'function' ? pt.lng() : pt.lng;
  return `${lat},${lng}`;
}

function usePlaceAutocomplete(inputString: string) {
  const placesLib = useMapsLibrary('places') as unknown as PlacesLibShape | null;
  const sessionTokenRef = useRef<object | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const [suggestions, setSuggestions] = useState<MapAutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (isQuotaOrAuthError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError(err instanceof Error ? err.message : 'Unable to fetch place suggestions.');
          console.error('Autocomplete request failed:', err);
        });
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setError(null);
    setSuggestions([]);
    setIsLoading(false);
  }, []);

  return {
    placesLib,
    suggestions,
    isLoading,
    error,
    retry,
    resetSession,
  };
}

type ComputeRoutesPromise = Promise<{ routes?: MapRouteItem[] }>;

function RoutePathLayer({
  origin,
  destination,
  travelMode,
  onRouteSummary,
  onRouteError,
}: {
  origin: MapLatLngLiteral | null;
  destination: MapLatLngLiteral | null;
  travelMode: TravelModeOption;
  onRouteSummary: (summary: RouteSummary | null) => void;
  onRouteError: (msg: string | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as RoutesLibShape | null;
  const polylinesRef = useRef<MapPolyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);

  const originLat = origin?.lat ?? null;
  const originLng = origin?.lng ?? null;
  const destLat = destination?.lat ?? null;
  const destLng = destination?.lng ?? null;

  useEffect(() => {
    if (
      !routesLib ||
      !map ||
      originLat === null ||
      originLng === null ||
      destLat === null ||
      destLng === null
    ) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      onRouteSummary(null);
      return;
    }

    const requestKey = `${originLat},${originLng}->${destLat},${destLng}:${travelMode}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    const reusesInFlight = inFlightRef.current?.key === requestKey;
    let activePromise: ComputeRoutesPromise;

    if (reusesInFlight && inFlightRef.current) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      onRouteError(null);

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          onRouteSummary(null);
          onRouteError('No drivable/walkable route found between these points.');
          return;
        }
        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: MapPolyline) => {
          polyline.setOptions({
            strokeColor: '#8055F7',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        const meters = typeof route.distanceMeters === 'number' ? route.distanceMeters : 0;
        const durationMs = typeof route.durationMillis === 'number' ? route.durationMillis : 0;
        const distanceText =
          meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
        const totalMin = Math.max(1, Math.round(durationMs / 60000));
        const hours = Math.floor(totalMin / 60);
        const mins = totalMin % 60;
        const durationText = hours > 0 ? `${hours} hr ${mins} min` : `${totalMin} min`;

        onRouteSummary({ distanceText, durationText });
        onRouteError(null);

        if (route.viewport) {
          (map as unknown as { fitBounds: (bounds: unknown) => void }).fitBounds(route.viewport);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaOrAuthError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onRouteSummary(null);
        onRouteError(err instanceof Error ? err.message : 'Unable to compute route.');
        console.error('Route computation failed:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng, travelMode, onRouteSummary, onRouteError]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function InteractiveMapContent({ isDark, onOpenExternal }: GoogleMapsTabProps) {
  const map = useMap();
  const loadingStatus = useApiLoadingStatus();

  const [searchInput, setSearchInput] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceInfo | null>(null);
  const [myLocation, setMyLocation] = useState<MapLatLngLiteral | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [routeOpen, setRouteOpen] = useState(false);
  const [originPlace, setOriginPlace] = useState<SelectedPlaceInfo | null>(null);
  const [destPlace, setDestPlace] = useState<SelectedPlaceInfo | null>(null);
  const [travelMode, setTravelMode] = useState<TravelModeOption>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const [placeMarkerRef, placeMarker] = useAdvancedMarkerRef();

  const {
    placesLib,
    suggestions,
    isLoading: autocompleteLoading,
    error: autocompleteError,
    retry: retryAutocomplete,
    resetSession,
  } = usePlaceAutocomplete(searchInput);

  useEffect(() => {
    if (loadingStatus === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [loadingStatus]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: MapAutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const place = suggestion.placePrediction.toPlace();
      try {
        await place.fetchFields({
          fields: [
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'svgIconMaskURI',
            'iconBackgroundColor',
          ],
        });
        const loc = place.location;
        if (!loc) return;
        const latLng: MapLatLngLiteral = {
          lat: loc.lat(),
          lng: loc.lng(),
        };
        const info: SelectedPlaceInfo = {
          id: place.id || `${latLng.lat},${latLng.lng}`,
          name: place.displayName || suggestion.placePrediction.text.text,
          address: place.formattedAddress || '',
          location: latLng,
        };
        setSelectedPlace(info);
        setInfoOpen(true);
        setSearchInput(info.name);
        setDropdownOpen(false);
        resetSession();

        if (map) {
          if (place.viewport) {
            (map as unknown as { fitBounds: (bounds: unknown) => void }).fitBounds(place.viewport);
          } else {
            map.setCenter(latLng);
            map.setZoom(14);
          }
        }
      } catch (err: unknown) {
        if (isQuotaOrAuthError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Place detail fetch halted:', err);
      }
    },
    [placesLib, map, resetSession]
  );

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: MapLatLngLiteral = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setLocating(false);
        setMyLocation(coords);
        if (map) {
          map.setCenter(coords);
          map.setZoom(14);
        }
      },
      (err) => {
        setLocating(false);
        setGeoError(err.message || 'Location permission denied.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const externalMapsUrl = useMemo(() => {
    if (originPlace && destPlace) {
      return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
        serializeLatLngVal(originPlace.location)
      )}&destination=${encodeURIComponent(
        serializeLatLngVal(destPlace.location)
      )}&travelmode=${travelMode === 'TWO_WHEELER' ? 'two-wheeler' : travelMode.toLowerCase()}`;
    }
    if (selectedPlace) {
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${selectedPlace.name} ${selectedPlace.address}`.trim()
      )}`;
    }
    return 'https://www.google.com/maps';
  }, [originPlace, destPlace, selectedPlace, travelMode]);

  return (
    <div
      className={`flex-1 min-h-0 h-full flex flex-col overflow-hidden ${
        isDark ? 'bg-[#101629] text-slate-100' : 'bg-[#F4F6FB] text-slate-900'
      }`}
    >
      {/* Top Google Maps Search & Controls Strip */}
      <div
        className={`shrink-0 px-3 sm:px-4 py-2.5 border-b flex flex-wrap items-center gap-2 z-20 ${
          isDark ? 'bg-[#172038] border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="relative flex-1 min-w-[220px]">
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border ${
              isDark
                ? 'bg-[#101629] border-slate-700 text-white'
                : 'bg-slate-100 border-slate-300 text-slate-900'
            }`}
          >
            <Search className="w-4 h-4 text-emerald-500 shrink-0" />
            <input
              type="text"
              value={searchInput}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder="Search Google Maps places, addresses, landmarks..."
              className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm focus:outline-none"
            />
            {autocompleteLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#16C7DF] shrink-0" />}
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  resetSession();
                }}
                aria-label="Clear search"
                className="p-0.5 rounded-full hover:bg-slate-700/40 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {dropdownOpen && (suggestions.length > 0 || autocompleteError) && (
            <div
              className={`absolute left-0 right-0 top-11 z-40 rounded-2xl border shadow-2xl overflow-hidden max-h-72 overflow-y-auto ${
                isDark
                  ? 'bg-[#172038] border-slate-700 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              {autocompleteError && (
                <div className="p-3 text-xs text-red-400 flex items-center justify-between gap-2">
                  <span className="truncate">{autocompleteError}</span>
                  <button
                    type="button"
                    onClick={retryAutocomplete}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#8055F7] text-white font-semibold shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                </div>
              )}
              {suggestions.map((suggestion) => {
                const pred = suggestion.placePrediction;
                if (!pred) return null;
                return (
                  <button
                    key={pred.placeId || pred.text.text}
                    type="button"
                    onClick={() => void handleSelectSuggestion(suggestion)}
                    className={`w-full text-left px-3.5 py-2.5 text-xs flex items-start gap-2.5 border-b last:border-b-0 ${
                      isDark
                        ? 'border-slate-800 hover:bg-slate-800/80'
                        : 'border-slate-100 hover:bg-slate-50'
                    }`}
                  >
                    <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <span className="min-w-0 flex-1 truncate font-medium">{pred.text.text}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={locating}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full m2m-gradient-primary hover:opacity-95 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
          <span>My GPS</span>
        </button>

        <button
          type="button"
          onClick={() => setRouteOpen((p) => !p)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 border ${
            routeOpen
              ? 'bg-emerald-600 border-emerald-500 text-white'
              : isDark
                ? 'border-slate-700 bg-[#101629] hover:bg-slate-800 text-slate-200'
                : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-800'
          }`}
        >
          <Navigation className="w-3.5 h-3.5" />
          <span>Directions</span>
        </button>

        <a
          href={externalMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (onOpenExternal) {
              e.preventDefault();
              onOpenExternal(externalMapsUrl);
            }
          }}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap shrink-0 ${
            isDark
              ? 'border-slate-700 hover:bg-slate-800 text-slate-300'
              : 'border-slate-300 hover:bg-slate-100 text-slate-700'
          }`}
        >
          <span>Google Maps Web</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Quick Camera Regions */}
      <div
        className={`shrink-0 px-3 sm:px-4 py-1.5 border-b flex items-center gap-1.5 overflow-x-auto text-[11px] ${
          isDark ? 'bg-[#101629] border-slate-800' : 'bg-slate-100 border-slate-200'
        }`}
      >
        <span className="opacity-70 font-semibold shrink-0">Jump View:</span>
        {QUICK_VIEWPORTS.map((vp) => (
          <button
            key={vp.id}
            type="button"
            onClick={() => {
              if (map) {
                map.setCenter(vp.center);
                map.setZoom(vp.zoom);
              }
            }}
            className={`px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap shrink-0 ${
              isDark
                ? 'bg-[#202B42] hover:bg-slate-700 text-slate-200'
                : 'bg-white hover:bg-slate-200 text-slate-700 border border-slate-300'
            }`}
          >
            {vp.label}
          </button>
        ))}

        {geoError && <span className="ml-auto text-red-400 truncate">{geoError}</span>}
      </div>

      {/* Directions Planner Bar */}
      {routeOpen && (
        <div
          className={`shrink-0 px-3 sm:px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
            isDark ? 'bg-[#172038] border-slate-800' : 'bg-violet-50/60 border-violet-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 font-bold text-[#8055F7] dark:text-[#16C7DF]">
              <RouteIcon className="w-3.5 h-3.5" />
              <span>Route:</span>
            </span>

            <button
              type="button"
              onClick={() => {
                if (myLocation) {
                  setOriginPlace({
                    id: 'my_gps',
                    name: 'My GPS Location',
                    address: `${myLocation.lat}, ${myLocation.lng}`,
                    location: myLocation,
                  });
                } else if (selectedPlace) {
                  setOriginPlace(selectedPlace);
                } else {
                  handleUseMyLocation();
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-[#202B42] hover:bg-slate-700 text-white font-medium"
            >
              {originPlace ? `From: ${originPlace.name}` : 'Set Origin (GPS / Selected)'}
            </button>

            <button
              type="button"
              onClick={() => {
                if (selectedPlace) {
                  setDestPlace(selectedPlace);
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-[#8055F7] hover:opacity-95 text-white font-medium"
            >
              {destPlace ? `To: ${destPlace.name}` : 'Set Selected Place as Destination'}
            </button>

            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'DRIVING', label: 'Drive', icon: Car },
                  { id: 'TWO_WHEELER', label: '2-Wheel', icon: Navigation },
                  { id: 'WALKING', label: 'Walk', icon: Footprints },
                  { id: 'TRANSIT', label: 'Transit', icon: Train },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setTravelMode(m.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-medium ${
                      travelMode === m.id
                        ? 'bg-emerald-600 text-white'
                        : isDark
                          ? 'bg-[#202B42] text-slate-300'
                          : 'bg-white text-slate-700 border border-slate-300'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {routeSummary && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 font-semibold tabular-nums">
                {routeSummary.distanceText} · {routeSummary.durationText}
              </span>
            )}
            {routeError && <span className="text-red-400">{routeError}</span>}
            {(originPlace || destPlace) && (
              <button
                type="button"
                onClick={() => {
                  setOriginPlace(null);
                  setDestPlace(null);
                  setRouteSummary(null);
                  setRouteError(null);
                }}
                className="px-2 py-1 rounded border border-slate-600/50 text-[11px] hover:bg-slate-800/40"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Map Viewport (Strict explicit height container for CF2 safety) */}
      <div className="flex-1 min-h-[420px] h-full w-full relative">
        {(loadingStatus === APILoadingStatus.FAILED || loadingStatus === APILoadingStatus.AUTH_FAILURE) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-6 bg-[#101629]/90 text-slate-100">
            <div className="max-w-md text-center space-y-3 p-5 rounded-2xl border border-amber-500/40 bg-[#172038]">
              <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
              <p className="text-sm font-bold">Google Maps could not finish loading</p>
              <p className="text-xs text-slate-400">
                Verify your API key referrer permissions or open Google Maps in a direct tab.
              </p>
              <a
                href={externalMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full m2m-gradient-primary text-white text-xs font-semibold"
              >
                <span>Open Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}

        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={DEFAULT_MAP_CENTER}
          defaultZoom={11}
          gestureHandling="greedy"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {myLocation && (
            <AdvancedMarker position={myLocation} title="My Current Location">
              <Pin background="#2563eb" borderColor="#1d4ed8" glyphColor="#ffffff" scale={1.1} />
            </AdvancedMarker>
          )}

          {originPlace && (
            <AdvancedMarker position={originPlace.location} title={`Start: ${originPlace.name}`}>
              <Pin background="#059669" borderColor="#047857" glyphColor="#ffffff" glyphText="A" />
            </AdvancedMarker>
          )}

          {destPlace && (
            <AdvancedMarker position={destPlace.location} title={`Destination: ${destPlace.name}`}>
              <Pin background="#dc2626" borderColor="#b91c1c" glyphColor="#ffffff" glyphText="B" />
            </AdvancedMarker>
          )}

          {selectedPlace && (
            <>
              <AdvancedMarker
                ref={placeMarkerRef}
                position={selectedPlace.location}
                title={selectedPlace.name}
                onClick={() => setInfoOpen(true)}
              >
                <Pin background="#ea4335" borderColor="#b31412" glyphColor="#ffffff" scale={1.2} />
              </AdvancedMarker>

              {infoOpen && placeMarker && (
                <InfoWindow
                  anchor={placeMarker}
                  maxWidth={260}
                  onCloseClick={() => setInfoOpen(false)}
                >
                  <div className="text-slate-900 space-y-1.5 p-0.5 text-xs">
                    <p className="font-bold text-sm">{selectedPlace.name}</p>
                    {selectedPlace.address && (
                      <p className="text-slate-600 leading-snug">{selectedPlace.address}</p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setOriginPlace(selectedPlace);
                          setRouteOpen(true);
                        }}
                        className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold"
                      >
                        Set Origin
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDestPlace(selectedPlace);
                          if (!originPlace && myLocation) {
                            setOriginPlace({
                              id: 'my_gps',
                              name: 'My GPS Location',
                              address: `${myLocation.lat}, ${myLocation.lng}`,
                              location: myLocation,
                            });
                          }
                          setRouteOpen(true);
                        }}
                        className="px-2 py-1 rounded bg-[#8055F7] text-white text-[11px] font-semibold"
                      >
                        Directions Here
                      </button>
                    </div>
                  </div>
                </InfoWindow>
              )}
            </>
          )}

          <RoutePathLayer
            origin={originPlace?.location || null}
            destination={destPlace?.location || null}
            travelMode={travelMode}
            onRouteSummary={setRouteSummary}
            onRouteError={setRouteError}
          />
        </GoogleMap>
      </div>
    </div>
  );
}

export function GoogleMapsTab({ isDark, onOpenExternal }: GoogleMapsTabProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  if (!apiKey) {
    return (
      <div className="flex-1 h-full min-h-[420px] flex items-center justify-center p-6 bg-[#101629] text-slate-100">
        <div className="max-w-md text-center space-y-3 p-6 rounded-2xl border border-slate-800 bg-[#172038]">
          <MapPin className="w-8 h-8 text-rose-500 mx-auto" />
          <h3 className="text-sm font-bold">Google Maps Key Not Configured</h3>
          <p className="text-xs text-slate-400">
            Open Google Maps directly in a browser tab or configure VITE_GOOGLE_MAPS_API_KEY.
          </p>
          <a
            href="https://www.google.com/maps"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full m2m-gradient-primary text-white text-xs font-semibold"
          >
            <span>Open Google Maps</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      language="en"
      region="IN"
      libraries={['places', 'marker', 'routes']}
    >
      <InteractiveMapContent isDark={isDark} onOpenExternal={onOpenExternal} />
    </APIProvider>
  );
}
