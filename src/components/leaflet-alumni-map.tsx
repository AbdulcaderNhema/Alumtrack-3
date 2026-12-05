import { useEffect, useMemo, useRef, useState } from "react";
import { divIcon, latLngBounds, type DivIcon, type Map as LeafletMap } from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { MAP_VIEWS, type AlumniMapPin, type EmploymentStatus, type MapViewKey } from "@/data/gis";

const TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const LABEL_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const TILE_ATTRIBUTION = "Esri, Maxar, Earthstar Geographics, and the GIS User Community";

const STATUS_BADGE: Record<EmploymentStatus, { badge: string; dot: string }> = {
  Employed: {
    badge: "bg-[#4A6B53]/15 text-[#4A6B53] ring-1 ring-inset ring-[#4A6B53]/30",
    dot: "bg-[#4A6B53]",
  },
  Unemployed: {
    badge: "bg-[#C99A2E]/20 text-[#8A681E] ring-1 ring-inset ring-[#C99A2E]/50",
    dot: "bg-[#C99A2E]",
  },
};

type ZoomTier = "country" | "province" | "city";
type MarkerColor = "employed" | "unemployed" | "mixed";

function markerColor(employedCount: number, unemployedCount: number): MarkerColor {
  if (employedCount > 0 && unemployedCount === 0) return "employed";
  if (unemployedCount > 0 && employedCount === 0) return "unemployed";
  return "mixed";
}

type MapCluster = {
  key: string;
  level: ZoomTier;
  lat: number;
  lng: number;
  pins: AlumniMapPin[];
  country: string;
  province: string;
  city: string;
};

function normalizeLocation(value: string | null | undefined, fallback: string): string {
  const normalized = value?.trim().replace(/\s+/g, " ");
  return normalized || fallback;
}

function normalizedKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function zoomTier(zoom: number): ZoomTier {
  if (zoom <= 4) return "country";
  if (zoom <= 7) return "province";
  return "city";
}

/** Group the currently filtered pins before rendering any marker. */
function buildClusters(pins: AlumniMapPin[], level: ZoomTier): MapCluster[] {
  const groups = new Map<string, MapCluster>();

  for (const pin of pins) {
    const country = normalizeLocation(pin.country, "Unknown country");
    const province = normalizeLocation(pin.region, normalizeLocation(pin.city, country));
    const city = normalizeLocation(pin.city, province);
    const countryKey = normalizedKey(country);
    const provinceKey = normalizedKey(province);
    const cityKey = normalizedKey(city);

    let key: string;
    if (level === "country") key = `country:${countryKey}`;
    else if (level === "province") key = `province:${countryKey}\u0000${provinceKey}`;
    else key = `city:${countryKey}\u0000${provinceKey}\u0000${cityKey}`;

    const existing = groups.get(key);
    if (existing) {
      existing.pins.push(pin);
      continue;
    }

    groups.set(key, {
      key,
      level,
      lat: pin.lat,
      lng: pin.lng,
      pins: [pin],
      country,
      province,
      city,
    });
  }

  for (const cluster of groups.values()) {
    const lat = cluster.pins.reduce((sum, pin) => sum + pin.lat, 0) / cluster.pins.length;
    const lng = cluster.pins.reduce((sum, pin) => sum + pin.lng, 0) / cluster.pins.length;
    cluster.lat = Number.isFinite(lat) ? lat : 0;
    cluster.lng = Number.isFinite(lng) ? lng : 0;
  }

  return [...groups.values()];
}

/** Teardrop marker: green for employed alumni, yellow for unemployed; single pins always say 1. */
function pinIcon(pin: AlumniMapPin): DivIcon {
  const variant: MarkerColor = pin.status === "Employed" ? markerColor(1, 0) : markerColor(0, 1);
  return divIcon({
    className: "alumni-marker",
    html: `<span class="alumni-pin alumni-pin--${variant}"><span>1</span></span>`,
    iconSize: [34, 42],
    iconAnchor: [17, 41],
    popupAnchor: [0, -37],
  });
}

/** Round cluster bubble colored by the employment mix inside the group. */
function clusterIcon(cluster: MapCluster, large = false): DivIcon {
  const size = large ? 48 : 44;
  const employedCount = cluster.pins.filter((pin) => pin.status === "Employed").length;
  const unemployedCount = cluster.pins.length - employedCount;
  const variant = markerColor(employedCount, unemployedCount);
  return divIcon({
    className: "alumni-marker alumni-marker--cluster",
    html: `<span class="alumni-pin alumni-pin--cluster alumni-pin--${variant}"><span>${cluster.pins.length}</span></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function presetFor(key: MapViewKey) {
  return MAP_VIEWS.find((view) => view.key === key) ?? MAP_VIEWS[0]!;
}

/** Keep Leaflet camera commands and filter-driven bounds in one place. */
function MapCamera({
  viewKey,
  viewRequest,
  pins,
}: {
  viewKey: MapViewKey;
  viewRequest: number;
  pins: AlumniMapPin[];
}) {
  const map = useMap();
  const pinKey = pins.map((pin) => pin.id).join("|");
  const lastView = useRef<string | null>(null);
  const lastPins = useRef<string | null>(null);

  useEffect(() => {
    map.invalidateSize();

    const viewId = `${viewKey}:${viewRequest}`;
    if (lastView.current !== viewId) {
      lastView.current = viewId;
      lastPins.current = pinKey;
      const preset = presetFor(viewKey);
      // Quick jumps require the exact requested zoom, not an approximate fitBounds zoom.
      map.flyTo(preset.center, preset.zoom, { duration: 0.45 });
      return;
    }

    if (lastPins.current !== pinKey) {
      lastPins.current = pinKey;
      if (pins.length > 0) {
        map.fitBounds(latLngBounds(pins.map((pin) => [pin.lat, pin.lng] as [number, number])), {
          padding: [48, 48],
          maxZoom: 8,
        });
      }
    }
  }, [map, viewKey, viewRequest, pinKey, pins]);

  return null;
}

/** Re-aggregate clusters after every Leaflet zoom or view reset. */
function MapZoomTracker({ onZoomChange }: { onZoomChange: (zoom: number) => void }) {
  const map = useMap();

  useEffect(() => {
    const updateZoom = () => onZoomChange(map.getZoom());
    updateZoom();
    map.on("zoomend", updateZoom);
    map.on("viewreset", updateZoom);
    return () => {
      map.off("zoomend", updateZoom);
      map.off("viewreset", updateZoom);
    };
  }, [map, onZoomChange]);

  return null;
}

function MapBridge({
  onMapReady,
}: {
  onMapReady?: ((map: LeafletMap | null) => void) | undefined;
}) {
  const map = useMap();

  useEffect(() => {
    onMapReady?.(map);
    return () => onMapReady?.(null);
  }, [map, onMapReady]);

  return null;
}

function StatusPill({ status }: { status: EmploymentStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
        STATUS_BADGE[status].badge
      }`}
    >
      <span className={`size-1.5 rounded-full ${STATUS_BADGE[status].dot}`} />
      {status}
    </span>
  );
}

function PinCard({ pin }: { pin: AlumniMapPin }) {
  return (
    <li className="rounded-md border border-border bg-muted/40 px-2 py-1.5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-semibold leading-tight text-foreground">{pin.name}</span>
        <StatusPill status={pin.status} />
      </div>
      {pin.employmentDetailsPrivate ? (
        <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
          Employment details private
        </p>
      ) : (
        <>
          <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
            <span className="font-semibold text-foreground">Company / Institution:</span>{" "}
            {pin.company ?? (pin.status === "Unemployed" ? "Not employed - open to opportunities" : "Company not specified")}
          </p>
          <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
            <span className="font-semibold text-foreground">Job Title:</span> {pin.role}
          </p>
        </>
      )}
      <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
        <span className="font-semibold text-foreground">Course &amp; Batch Year:</span> {pin.course}
        , Batch {pin.batch}
      </p>
    </li>
  );
}

function clusterTitle(cluster: MapCluster): string {
  const count = cluster.pins.length;
  if (cluster.level === "country") return `${count} alumni in ${cluster.country}`;
  if (cluster.level === "province")
    return `${count} alumni in ${cluster.province}, ${cluster.country}`;
  return `${count} alumni in ${cluster.city}`;
}

function ClusterPopup({ cluster }: { cluster: MapCluster }) {
  const count = cluster.pins.length;
  const employed = cluster.pins.filter((pin) => pin.status === "Employed").length;
  const cityLocation = [cluster.city, cluster.province, cluster.country]
    .filter(Boolean)
    .map((value) => value.toLocaleUpperCase())
    .join(", ");

  return (
    <div className="w-[238px] font-sans">
      <p className="text-sm font-bold leading-snug text-foreground">{clusterTitle(cluster)}</p>
      {cluster.level === "city" && (
        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {cityLocation}
        </p>
      )}
      {cluster.level === "province" && (
        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {cluster.province.toLocaleUpperCase()}, {cluster.country.toLocaleUpperCase()}
        </p>
      )}
      <p className="mt-1 text-[10px] font-semibold">
        <span className="text-success">{employed} employed</span>
        <span className="text-muted-foreground"> · </span>
        <span className="text-highlight-foreground">{count - employed} unemployed</span>
      </p>
      <ul className="mt-2 max-h-52 space-y-2 overflow-y-auto pr-1">
        {cluster.pins.map((pin) => (
          <PinCard key={pin.id} pin={pin} />
        ))}
      </ul>
    </div>
  );
}

type LeafletAlumniMapProps = {
  pins: AlumniMapPin[];
  /** Currently selected preset (controlled by the wrapper). */
  viewKey: MapViewKey;
  /** Incremented for every quick-jump request, including repeated clicks on the active preset. */
  viewRequest: number;
  /** Preset that decides the very first camera position. */
  initialView: MapViewKey;
  /** Tailwind height utilities for the map canvas. */
  heightClassName: string;
  /** Receives the live Leaflet map instance (or null on unmount). */
  onMapReady?: ((map: LeafletMap | null) => void) | undefined;
};

export function LeafletAlumniMap({
  pins,
  viewKey,
  viewRequest,
  initialView,
  heightClassName,
  onMapReady,
}: LeafletAlumniMapProps) {
  const preset = presetFor(initialView);
  const [zoom, setZoom] = useState(preset.zoom);
  const level = zoomTier(zoom);
  const clusters = useMemo(() => buildClusters(pins, level), [pins, level]);

  return (
    <MapContainer
      center={preset.center}
      zoom={preset.zoom}
      minZoom={2}
      maxZoom={17}
      scrollWheelZoom={false}
      zoomControl={false}
      worldCopyJump
      className={`relative z-10 w-full ${heightClassName}`}
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
      <TileLayer url={LABEL_URL} attribution={TILE_ATTRIBUTION} maxZoom={19} />
      <MapCamera viewKey={viewKey} viewRequest={viewRequest} pins={pins} />
      <MapZoomTracker onZoomChange={setZoom} />
      <MapBridge onMapReady={onMapReady} />

      {clusters.map((cluster) => {
        const count = cluster.pins.length;
        const first = cluster.pins[0]!;
        const singleCityPin = cluster.level === "city" && count === 1;
        const label = singleCityPin
          ? `${first.name} — ${first.city}, ${first.country}`
          : `${clusterTitle(cluster)} — ${cluster.province}, ${cluster.country}`;
        const icon = singleCityPin
          ? pinIcon(first)
          : clusterIcon(cluster, cluster.level !== "city");

        return (
          <Marker
            key={cluster.key}
            position={[cluster.lat, cluster.lng]}
            icon={icon}
            zIndexOffset={singleCityPin ? 10 : 20}
            title={label}
            alt={label}
            keyboard
          >
            <Popup maxWidth={280} minWidth={240} autoPan>
              <ClusterPopup cluster={cluster} />
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
