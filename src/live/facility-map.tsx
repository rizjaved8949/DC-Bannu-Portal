import { useEffect } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { divIcon, latLngBounds } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Institution } from "@/lib/workspace/contracts";
export interface LocatedInstitution {
  institution: Institution;
  lat: number;
  lng: number;
}
const schoolIcon = divIcon({
  className: "live-map-pin is-school",
  html: '<span aria-hidden="true">S</span>',
  iconSize: [30, 30],
  iconAnchor: [15, 30],
});
const healthIcon = divIcon({
  className: "live-map-pin is-health",
  html: '<span aria-hidden="true">H</span>',
  iconSize: [30, 30],
  iconAnchor: [15, 30],
});
function Fit({ points }: { points: LocatedInstitution[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length)
      map.fitBounds(latLngBounds(points.map((p) => [p.lat, p.lng])), {
        padding: [35, 35],
        maxZoom: 14,
      });
  }, [map, points]);
  return null;
}
export default function FacilityMap({
  points,
  onOpen,
}: {
  points: LocatedInstitution[];
  onOpen: (i: Institution) => void;
}) {
  const first = points[0];
  if (!first) return null;
  return (
    <MapContainer
      className="live-facility-map"
      center={[first.lat, first.lng]}
      zoom={12}
      scrollWheelZoom={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        referrerPolicy="origin"
      />
      <Fit points={points} />
      {points.map((p) => (
        <Marker
          key={p.institution.id}
          position={[p.lat, p.lng]}
          title={p.institution.name}
          alt={p.institution.name}
          icon={p.institution.kind === "school" ? schoolIcon : healthIcon}
        >
          <Popup>
            <strong>{p.institution.name}</strong>
            <p>
              {p.institution.kind === "school" ? "School" : "Health facility"} ·{" "}
              {p.institution.tehsil ?? "Area not recorded"}
            </p>
            <button type="button" onClick={() => onOpen(p.institution)}>
              View uploaded details
            </button>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
