import Map from './map';
import { googleMapsDirectionsUrl, googleMapsSearchUrl } from '../lib/maps';
import type { EventRecord } from '../lib/event-data';

export default function Venue({ event }: { event: Pick<EventRecord, 'venue_name' | 'address' | 'lat' | 'lng'> }) {
  const { lat, lng } = event;
  return (
    <section className="grid gap-4">
      <h2 className="text-2xl">{event.venue_name}</h2>
      <p>{event.address}</p>
      <Map point={[lat, lng]} />
      <div className="flex flex-wrap gap-3">
        <a className="button" href={googleMapsSearchUrl(lat, lng)} target="_blank" rel="noreferrer">Open in Google Maps</a>
        <a className="button" href={googleMapsDirectionsUrl(lat, lng)} target="_blank" rel="noreferrer">Get Directions</a>
      </div>
    </section>
  );
}
