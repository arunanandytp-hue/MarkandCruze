'use client';

import { useEffect, useRef, useState } from 'react';
import Map, { type Coordinates } from './map';
import type { EventRecord } from '../lib/event-data';

type Result = { place_id: number; display_name: string; lat: string; lon: string };

export default function LocationPicker({ event }: { event?: EventRecord }) {
  const [lat, setLat] = useState(event?.lat.toString() ?? '');
  const [lng, setLng] = useState(event?.lng.toString() ?? '');
  const [address, setAddress] = useState(event?.address ?? '');
  const [focus, setFocus] = useState<Coordinates>();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [message, setMessage] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const point: Coordinates | undefined = lat.trim() && lng.trim()
    && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? [Number(lat), Number(lng)] : undefined;

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    controller.current?.abort();
  }, []);

  function pick([latitude, longitude]: Coordinates) {
    setLat(String(latitude));
    setLng(String(longitude));
  }

  function search() {
    if (timer.current) clearTimeout(timer.current);
    controller.current?.abort();
    setResults([]);
    if (query.trim().length < 3) {
      setMessage('Enter at least 3 characters.');
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setMessage('Searching…');
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/admin/events/search?' + new URLSearchParams({ q: query }), {
          signal: request.signal,
        });
        const data = await response.json();
        if (request.signal.aborted) return;
        if (!response.ok) {
          setMessage(data.error ?? 'Search is unavailable.');
          return;
        }
        setResults(data);
        setMessage(data.length ? '' : 'No results');
      } catch {
        if (!request.signal.aborted) setMessage('Search is unavailable. You can enter coordinates manually.');
      }
    }, 350);
  }

  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-xl">Venue location</legend>
      <label className="grid gap-1">Search for a venue or address
        <input className="discovery-field" value={query} maxLength={200}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              search();
            }
          }} />
      </label>
      <button type="button" className="button justify-self-start" onClick={search}>Search</button>
      <p role="status">{message}</p>
      {results.length > 0 && <ul className="grid gap-2">
        {results.map((result) => <li key={result.place_id}>
          <button type="button" className="card w-full p-2 text-left" onClick={() => {
            const location: Coordinates = [Number(result.lat), Number(result.lon)];
            pick(location);
            setFocus(location);
            setAddress(result.display_name);
            setResults([]);
          }}>{result.display_name}</button>
        </li>)}
      </ul>}
      <p className="text-muted">Click the map to drop a pin, drag it to adjust, or enter coordinates below.</p>
      <Map point={point} focus={focus} onPick={pick} />
      <label className="grid gap-1">Address
        <input className="discovery-field" name="address" required maxLength={500}
          value={address} onChange={(event) => setAddress(event.target.value)} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">Latitude
          <input className="discovery-field" name="lat" type="number" step="any" min={-90} max={90}
            required value={lat} onChange={(event) => setLat(event.target.value)} onBlur={() => point && setFocus(point)} />
        </label>
        <label className="grid gap-1">Longitude
          <input className="discovery-field" name="lng" type="number" step="any" min={-180} max={180}
            required value={lng} onChange={(event) => setLng(event.target.value)} onBlur={() => point && setFocus(point)} />
        </label>
      </div>
    </fieldset>
  );
}
