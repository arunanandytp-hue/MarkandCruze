import Image from 'next/image';
import Link from 'next/link';
import { eventDate, rupees, upcomingEvents, type EventCardData } from '../lib/events';

import EventCategories from '../components/event-categories';
import EventSlideshow from '../components/event-slideshow';
import { categories, eventCover, isCategory } from '../lib/event-details';
import { listEvents } from '../lib/event-data';

export const dynamic = 'force-dynamic';

function EventCard({ event }: { event: EventCardData }) {
  const cover = eventCover(event);
  const soldOut = event.slots_left === 0;
  return (
    <article className="event-poster card flex min-w-0 flex-col overflow-hidden">
      <div className="relative aspect-video overflow-hidden bg-black">
        <Image src={cover ?? '/logo.png'} alt={cover ? `${event.name} event cover` : ''} fill
          sizes="208px"
          className={cover ? 'event-poster-image object-cover' : 'object-contain p-5'} />
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        {event.category && <span className="w-fit rounded-full bg-gold/10 px-3 py-1 text-xs text-gold">{categories[event.category].title}</span>}
        <h3 className="break-words text-lg leading-tight">{event.name}</h3>
        <div className="grid gap-0.5 text-sm">
          <time dateTime={event.event_date} className="font-semibold text-gold">{eventDate.format(new Date(event.event_date))}</time>
          <p className="text-muted">{event.venue_name}</p>
        </div>
        <p className="font-semibold">{event.price ? `${rupees.format(event.price)} / slot` : 'Free'}</p>
        {event.slots_left !== null && (
          <p className="text-sm text-muted">{soldOut ? 'Sold out' : `${event.slots_left} slots left`}</p>
        )}
        <Link className="button poster-link mt-auto min-h-10 self-start" href={`/events/${event.id}`}>
          View event
        </Link>
      </div>
    </article>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<{ category?: string | string[] }> }) {
  const requestedCategory = (await searchParams).category;
  const category = isCategory(requestedCategory) ? requestedCategory : undefined;
  const { data, error } = await listEvents();
  const events = upcomingEvents((data ?? []).map((event) => ({ ...event, slots_left: event.total_slots === 0 ? 0 : null })));
  const filtered = upcomingEvents(events, new Date(), category);
  const headline = (
    <header className="featured-brand px-5 py-3.5 sm:px-8 lg:px-10">
      <h1 className="text-2xl leading-tight sm:text-3xl">Beyond Events. We Create Experiences.</h1>
      <p className="mt-2 text-sm text-muted">From the starting line to the last dance, we bring people together.</p>
    </header>
  );
  return (
    <main>
      {events.length > 0 ? <EventSlideshow events={events}>{headline}</EventSlideshow>
        : <section className="shell pt-3">{headline}</section>}
      <section id="events" className="shell scroll-mt-20 py-8 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h2 className="text-[1.6875rem] leading-tight sm:text-4xl">Upcoming Events</h2>
          <nav aria-label="Filter upcoming events by category" className="flex flex-wrap gap-2">
            {[[undefined, 'All'], ...Object.entries(categories).map(([key, value]) => [key, value.filter])].map(([key, label]) => (
              <Link key={label} href={key ? `/?category=${key}#events` : '/#events'}
                aria-current={key === category ? 'true' : undefined}
                className={`rounded-full border px-4 py-2.5 text-sm ${key === category ? 'border-gold bg-gold text-black hover:text-black' : 'border-white/20 bg-white/5 text-muted'}`}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
        {filtered.length > 0 ? (
          <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,10rem),13rem))] gap-4 max-[479px]:grid-cols-2 max-[479px]:gap-3">
            {filtered.map((event) => <EventCard key={event.id} event={event} />)}
          </div>
        ) : (
          <p className="card mt-6 p-8 text-muted">{error ? 'Upcoming events are temporarily unavailable.' : 'No upcoming events in this category yet.'}</p>
        )}
      </section>
      <section className="shell py-8 sm:py-12" aria-labelledby="about-mark-and-cruze">
        <div className="grid gap-6 rounded-2xl border border-white/10 bg-linear-to-br from-[#251c10] via-[#171511] to-[#141414] p-6 sm:p-9 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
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
