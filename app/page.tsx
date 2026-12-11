import Image from 'next/image';
import Link from 'next/link';
import { eventDate, rupees, upcomingEvents, type EventCardData } from '../lib/events';

import EventCategories from '../components/event-categories';
import EventSlideshow from '../components/event-slideshow';
import { categories, eventCover, isCategory } from '../lib/event-details';
import { listEventsWithSlots } from '../lib/event-data';

const discoveryDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });

export const dynamic = 'force-dynamic';

function EventCard({ event, compact }: { event: EventCardData; compact: boolean }) {
  const cover = eventCover(event);
  const soldOut = event.slots_left === 0;
  return (
    <article className="event-poster card flex min-w-0 flex-col overflow-hidden">
      <div className={`relative aspect-video overflow-hidden ${cover ? 'photo-blend' : 'bg-black'}`}>
        <Image src={cover ?? '/logo.png'} alt={cover ? `${event.name} event cover` : ''} fill
          sizes={`(min-width: 1024px) ${compact ? '25vw' : '33vw'}, (min-width: 640px) 50vw, 100vw`}
          className={cover ? 'event-poster-image object-cover' : 'object-contain p-5'} />
        {soldOut && (
          <span className="absolute top-3 right-3 rounded-full bg-black/80 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
            Sold out
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
        {event.category && (
          <span className="w-fit rounded-full border border-gold/25 bg-gold/12 px-3 py-1 text-xs font-semibold text-gold">
            {categories[event.category].title}
          </span>
        )}
        <h3 className="break-words text-xl leading-tight">{event.name}</h3>
        <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-sm">
          <time dateTime={event.event_date} className="font-semibold">{eventDate.format(new Date(event.event_date))}</time>
          <span aria-hidden="true" className="text-muted">·</span>
          <p className="text-muted">{event.venue_name}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="font-bold text-[#171511]">{event.price ? `${rupees.format(event.price)} / slot` : 'Free'}</p>
          {event.slots_left !== null && !soldOut && (
            <span className="rounded-full bg-amber-100/80 px-2.5 py-0.5 text-xs font-semibold text-[#674b13]">
              {event.slots_left} {event.slots_left === 1 ? 'slot' : 'slots'} left
            </span>
          )}
        </div>
        <Link className="button poster-link mt-auto min-h-10 self-start" href={`/events/${event.id}`}>
          View event
        </Link>
      </div>
    </article>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { category: requestedCategory, q, date } = await searchParams;
  const category = isCategory(requestedCategory) ? requestedCategory : undefined;
  const query = typeof q === 'string' ? q.trim().slice(0, 100) : '';
  const selectedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  const { data, error } = await listEventsWithSlots();
  const events = upcomingEvents(data ?? []);
  const normalizedQuery = query.toLocaleLowerCase('en-IN');
  const filtered = events.filter((event) => {
    if (category && event.category !== category) return false;
    const searchable = [event.name, event.venue_name, event.category && categories[event.category].title]
      .filter(Boolean).join(' ').toLocaleLowerCase('en-IN');
    return searchable.includes(normalizedQuery)
      && (!selectedDate || discoveryDate.format(new Date(event.event_date)) === selectedDate);
  });
  const compact = filtered.length > 3;
  return (
    <main className="event-discovery">
      <h1 className={events.length ? 'sr-only' : 'shell py-10 text-3xl'}>Beyond Events. We Create Experiences.</h1>
      {events.length > 0 && <EventSlideshow events={events} />}
      <section id="events" className="discovery-surface w-full scroll-mt-20 px-4 py-8 sm:px-6 sm:py-10 lg:px-10" aria-labelledby="upcoming-events">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="upcoming-events" className="text-3xl tracking-tight sm:text-4xl">Upcoming events</h2>
          <p className="text-sm font-medium text-muted">{filtered.length} {filtered.length === 1 ? 'event' : 'events'}</p>
        </div>
        <form action="/#events" className="card mt-5 grid gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_minmax(0,14rem)_auto]" role="search">
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Search
            <input className="discovery-field" name="q" type="search" defaultValue={query} maxLength={100} placeholder="Search by event or venue" />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Date
            <input className="discovery-field" name="date" type="date" defaultValue={selectedDate} />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Category
            <select className="discovery-field" name="category" defaultValue={category ?? ''}>
              <option value="">All categories</option>
              {Object.entries(categories).map(([key, value]) => <option key={key} value={key}>{value.filter}</option>)}
            </select>
          </label>
          <div className="flex items-end gap-3">
            <button className="button" type="submit">Find events</button>
            {(query || selectedDate || category) && <Link href="/#events" className="py-3 text-sm font-medium underline">Clear</Link>}
          </div>
        </form>
        {filtered.length > 0 ? (
          <div className={`mt-6 grid gap-5 sm:grid-cols-2 ${compact ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
            {filtered.map((event) => <EventCard key={event.id} event={event} compact={compact} />)}
          </div>
        ) : (
          <p className="card mt-6 p-8 text-muted">{error ? 'Upcoming events are temporarily unavailable.' : 'No upcoming events match these filters.'}</p>
        )}
      </section>
      <section className="w-full py-8 sm:py-12" aria-labelledby="about-mark-and-cruze">
        <div className="grid gap-6 border-y border-white/10 bg-linear-to-br from-[#251c10] via-[#171511] to-[#141414] px-4 py-6 sm:px-6 sm:py-9 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10 lg:px-10">
          <div className="grid content-start gap-4 border-b border-gold/25 pb-5 lg:border-r lg:border-b-0 lg:pr-8 lg:pb-0">
            <h2 id="about-mark-and-cruze" className="text-balance text-3xl leading-tight sm:text-4xl">We Bring People Together Through Experiences.</h2>
            <p className="text-sm font-semibold italic leading-relaxed text-gold sm:text-base">One vision. Every experience. Unforgettable moments.</p>
          </div>
          <div className="grid content-center gap-4">
            <p className="text-pretty leading-relaxed text-[#dedad1]">From high-energy sporting events and fitness challenges to gym competitions, marathons, corporate gatherings, and lifestyle celebrations, Mark &amp; Cruze turns ideas into unforgettable experiences.</p>
            <p className="text-pretty leading-relaxed text-muted">We create, plan, and manage events that inspire participation, celebrate talent, build connections, and bring communities together. Whether it&apos;s an adrenaline-filled sporting competition or a celebration worth remembering, we&apos;re here to make every moment count.</p>
          </div>
        </div>
      </section>
      <EventCategories />
    </main>
  );
}
