'use client';

import 'leaflet/dist/leaflet.css';
import { icon, type LeafletEvent, type LeafletMouseEvent, type Marker as LeafletMarker } from 'leaflet';
import marker from 'leaflet/dist/images/marker-icon.png';
import retina from 'leaflet/dist/images/marker-icon-2x.png';
import shadow from 'leaflet/dist/images/marker-shadow.png';
import { useEffect } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import type { Coordinates } from './map';

const india: Coordinates = [22.5, 79];
const pin = icon({
  iconUrl: marker.src,
  iconRetinaUrl: retina.src,
  shadowUrl: shadow.src,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  shadowSize: [41, 41],
});

function MapControls({ focus, onPick }: { focus?: Coordinates; onPick?: (point: Coordinates) => void }) {
  const map = useMap();
  useMapEvents({
    click({ latlng }: LeafletMouseEvent) {
      const point = latlng.wrap();
      onPick?.([point.lat, point.lng]);
    },
  });
  useEffect(() => {
    if (focus) map.setView(focus, 15);
  }, [focus, map]);
  return null;
}

export default function LeafletMap({ point, focus, onPick }: {
  point?: Coordinates;
  focus?: Coordinates;
  onPick?: (point: Coordinates) => void;
}) {
  return (
    <div className="relative isolate overflow-hidden rounded-lg">
      <MapContainer center={point ?? india} zoom={point ? 15 : 5} scrollWheelZoom={false} className="h-80 w-full">
        <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>' />
        <MapControls focus={focus} onPick={onPick} />
        {point && <Marker position={point} icon={pin} draggable={Boolean(onPick)} eventHandlers={{
          dragend(event: LeafletEvent) {
            const position = (event.target as LeafletMarker).getLatLng().wrap();
            onPick?.([position.lat, position.lng]);
          },
        }} />}
      </MapContainer>
    </div>
  );
}
