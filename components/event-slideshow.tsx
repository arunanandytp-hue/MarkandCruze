'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { eventDate, rupees, type EventCardData } from '../lib/events';

const rotationDelay = 4000;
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
    <div className="featured-art relative order-first aspect-[64/27] bg-black md:order-none md:aspect-auto md:min-h-64"
      role="group" aria-label={`Photos for ${event.name}`}>
      <Link href={`/events/${event.id}`} aria-label={`View ${event.name}`} className="absolute inset-0">
        <Image key={current} src={event.images[current]} alt="" fill unoptimized className="event-photo-enter object-cover object-center" />
      </Link>
      {count > 1 && (
        <>
          <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
            <button type="button" className="card photo-control size-11 text-xl" aria-label="Previous photo"
              onClick={() => movePhoto(-1)}>‹</button>
            <button type="button" className="card photo-control size-11 text-xl" aria-label="Next photo"
              onClick={() => movePhoto(1)}>›</button>
          </div>
          <div className="absolute inset-x-12 bottom-0 flex flex-wrap justify-center" role="group" aria-label="Choose a photo">
            {event.images.map((_, index) => (
              <button key={index} type="button" className="grid size-6 shrink-0 place-items-center rounded-full"
                aria-label={`Show photo ${index + 1} of ${count}`} aria-current={index === current ? 'true' : undefined}
                onClick={() => setPhoto(index)}>
                <span className={`size-1.5 rounded-full ring-1 ring-black/70 ${index === current ? 'bg-gold' : 'bg-white/70'}`} />
              </button>
            ))}
          </div>
        </>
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

  return (
    <section className="shell pt-5 sm:pt-7" aria-label="Upcoming event slideshow" aria-roledescription="carousel"
      onFocusCapture={(event) => {
        if (event.target !== event.currentTarget.querySelector('[data-rotation-control]')
          && !event.currentTarget.contains(event.relatedTarget)) setAutoplay(false);
      }}>
      <div
        onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}
        className="featured-frame card relative overflow-hidden">
        {children}
        <div aria-live={rotating ? 'off' : 'polite'} key={event.id} className="event-slide-enter grid md:grid-cols-[minmax(0,1fr)_minmax(0,53%)]">
          <div className="flex min-w-0 flex-col items-start justify-center gap-2 p-4 sm:px-6 lg:px-10 lg:py-5">
            <time dateTime={event.event_date} className="rounded-full border border-gold/25 bg-gold/10 px-3 py-1 text-sm font-semibold text-gold">
              {eventDate.format(new Date(event.event_date))}
            </time>
            <h2 className="break-words text-2xl leading-[1.08] sm:text-3xl lg:text-4xl">{event.name}</h2>
            <p className="line-clamp-2 text-muted">{event.venue_name}</p>
            <p>{event.price ? `${rupees.format(event.price)} / slot` : 'Free'}{event.slots_left === 0 && ' · Sold out'}</p>
            <Link className="button mt-2" href={`/events/${event.id}`}>View event</Link>
          </div>
          {event.images.length > 0 && <EventPhotos key={event.id} event={event} />}
        </div>
        {rotating && !prefersReducedMotion && (
          <span key={index} aria-hidden="true" className="event-slide-progress pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-gold"
            style={{ animationDuration: `${rotationDelay}ms` }} />
        )}
      </div>
      {events.length > 1 && (
        <button className="card sr-only min-h-11 px-3 text-sm focus:not-sr-only" type="button" data-rotation-control
          onClick={() => setAutoplay(!playing)}>{playing ? 'Pause featured events' : 'Play featured events'}</button>
      )}
    </section>
  );
}
