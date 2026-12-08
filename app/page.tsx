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
    <article className="card overflow-hidden">
      <div className="relative aspect-video bg-black">
        <Image src={cover ?? '/logo.png'} alt={cover ? `${event.name} event cover` : ''} fill
          sizes="(min-width: 1024px) 300px, (min-width: 480px) 50vw, 100vw"
          className={cover ? 'object-cover' : 'object-contain p-5'} />
      </div>
      <div className="grid gap-2 p-5">
        {event.category && <span className="w-fit rounded-full bg-gold/10 px-3 py-1 text-xs text-gold">{categories[event.category].title}</span>}
        <h3 className="text-xl">{event.name}</h3>
        <p className="text-sm text-muted">{eventDate.format(new Date(event.event_date))} · {event.venue_name}</p>
        <p>{event.price ? `${rupees.format(event.price)} / slot` : 'Free'}</p>
        {event.slots_left !== null && (
          <p className="text-sm text-muted">{soldOut ? 'Sold out' : `${event.slots_left} slots left`}</p>
        )}
        <Link className="button mt-2 justify-self-start" href={`/events/${event.id}`}>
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
    <header className="hero border-b border-white/10 px-5 py-5 sm:px-8">
      <h1 className="text-2xl leading-tight sm:text-3xl">Beyond Events. We Create Experiences.</h1>
      <p className="mt-2 text-sm text-muted">From the starting line to the last dance, we bring people together.</p>
    </header>
  );
  return (
    <main>
      {events.length > 0 ? <EventSlideshow events={events}>{headline}</EventSlideshow>
        : <section className="shell pt-3">{headline}</section>}
      <section id="events" className="shell scroll-mt-20 pb-10 pt-5">
        <h2 className="text-3xl">Upcoming Events</h2>
        <nav aria-label="Filter upcoming events by category" className="mt-4 flex flex-wrap gap-2">
          {[[undefined, 'All'], ...Object.entries(categories).map(([key, value]) => [key, value.filter])].map(([key, label]) => (
            <Link key={label} href={key ? `/?category=${key}#events` : '/#events'}
              aria-current={key === category ? 'true' : undefined}
              className={`rounded-full border px-3 py-2 text-sm ${key === category ? 'border-gold text-gold' : 'border-white/20 text-muted'}`}>
              {label}
            </Link>
          ))}
        </nav>
        {filtered.length > 0 ? (
          <div className="mt-4 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
            {filtered.map((event) => <EventCard key={event.id} event={event} />)}
          </div>
        ) : (
          <p className="card mt-6 p-8 text-muted">{error ? 'Upcoming events are temporarily unavailable.' : 'No upcoming events in this category yet.'}</p>
        )}
      </section>
      <section className="border-y border-white/10 bg-white/[0.025] py-10">
        <div className="shell grid gap-5 lg:grid-cols-2 lg:gap-x-12">
          <h2 className="text-3xl lg:col-span-2">We Bring People Together Through Experiences.</h2>
          <p className="leading-relaxed text-muted">From high-energy sporting events and fitness challenges to gym competitions, marathons, corporate gatherings, and lifestyle celebrations, Mark &amp; Cruze turns ideas into unforgettable experiences.</p>
          <p className="leading-relaxed text-muted">We create, plan, and manage events that inspire participation, celebrate talent, build connections, and bring communities together. Whether it&apos;s an adrenaline-filled sporting competition or a celebration worth remembering, we&apos;re here to make every moment count.</p>
          <p className="font-semibold italic text-gold lg:col-span-2">One vision. Every experience. Unforgettable moments.</p>
        </div>
      </section>
      <EventCategories />
    </main>
  );
}
