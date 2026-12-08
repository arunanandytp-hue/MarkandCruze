'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { eventDate, rupees, type EventCardData } from '../lib/events';

const rotationDelay = 2000;
const reducedMotion = '(prefers-reduced-motion: reduce)';

function subscribeToMotionPreference(callback: () => void) {
  const query = window.matchMedia(reducedMotion);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

function EventPhotos({ event }: { event: EventCardData }) {
  const [photo, setPhoto] = useState(0);
  const count = event.images.length;
  const current = photo % count;

  function movePhoto(offset: number) {
    setPhoto((previous) => (previous + offset + count) % count);
  }

  return (
    <div className="relative order-first min-h-32 bg-black sm:order-none sm:min-h-60"
      role="group" aria-label={`Photos for ${event.name}`}>
      <Link href={`/events/${event.id}`} aria-label={`View ${event.name}`} className="absolute inset-0">
        <Image key={current} src={event.images[current]} alt="" fill unoptimized className="event-photo-enter object-contain" />
      </Link>
      {count > 1 && (
        <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
          <button type="button" className="card size-11 text-xl" aria-label="Previous photo"
            onClick={() => movePhoto(-1)}>‹</button>
          <span className="rounded-full bg-black px-3 py-1 text-sm tabular-nums" role="status">
            Photo {current + 1} of {count}
          </span>
          <button type="button" className="card size-11 text-xl" aria-label="Next photo"
            onClick={() => movePhoto(1)}>›</button>
        </div>
      )}
    </div>
  );
}

export default function EventSlideshow({ events, children }: { events: EventCardData[]; children: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [autoplay, setAutoplay] = useState<boolean | null>(null);
  const [hovering, setHovering] = useState(false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeToMotionPreference, () => window.matchMedia(reducedMotion).matches, () => false,
  );
  const playing = autoplay ?? !prefersReducedMotion;
  const rotating = playing && !hovering && events.length > 1;
  const current = index % events.length;
  const event = events[current];

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setTimeout(() => setIndex((previous) => (previous + 1) % events.length), rotationDelay);
    return () => window.clearTimeout(timer);
  }, [index, events.length, rotating]);

  function move(offset: number) {
    setIndex((previous) => (previous + offset + events.length) % events.length);
  }

  return (
    <section className="shell pt-3" aria-label="Upcoming event slideshow" aria-roledescription="carousel"
      onFocusCapture={(event) => {
        if (event.target !== event.currentTarget.querySelector('[data-rotation-control]')
          && !event.currentTarget.contains(event.relatedTarget)) setAutoplay(false);
      }}>
      <div
        onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
        className="card relative overflow-hidden bg-gradient-to-br from-[#2d210c] to-[#141414]">
        {children}
        <div aria-live={rotating ? 'off' : 'polite'} key={event.id} className="event-slide-enter grid sm:grid-cols-[minmax(0,1fr)_minmax(0,42%)]">
          <div className="flex min-w-0 flex-col items-start justify-center gap-3 p-5 sm:min-h-60 sm:p-8">
            <time dateTime={event.event_date} className="text-sm font-semibold text-gold">
              {eventDate.format(new Date(event.event_date))}
            </time>
            <h2 className="line-clamp-3 break-words text-2xl leading-tight sm:text-4xl">{event.name}</h2>
            <p className="line-clamp-2 text-muted">{event.venue_name}</p>
            <p>{event.price ? `${rupees.format(event.price)} / slot` : 'Free'}{event.slots_left === 0 && ' · Sold out'}</p>
            <Link className="button mt-1" href={`/events/${event.id}`}>View event</Link>
          </div>
          {event.images.length > 0 && <EventPhotos key={event.id} event={event} />}
        </div>
        {rotating && !prefersReducedMotion && (
          <span key={index} aria-hidden="true" className="event-slide-progress pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gold"
            style={{ animationDuration: `${rotationDelay}ms` }} />
        )}
      </div>
      {events.length > 1 && (
        <div className="mt-2 flex items-center justify-between gap-3">
          <button className="card inline-flex size-11 items-center justify-center text-xl" type="button"
            aria-label="Previous event" onClick={() => move(-1)}>‹</button>
          <div className="flex items-center gap-3">
            <p className="text-sm tabular-nums text-muted" aria-live={rotating ? 'off' : 'polite'}>{current + 1} of {events.length}</p>
            <button className="card min-h-11 px-3 text-sm" type="button" data-rotation-control
              onClick={() => setAutoplay(!playing)}>{playing ? 'Pause' : 'Play'}</button>
          </div>
          <button className="card inline-flex size-11 items-center justify-center text-xl" type="button"
            aria-label="Next event" onClick={() => move(1)}>›</button>
        </div>
      )}
    </section>
  );
}
