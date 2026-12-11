import Image from 'next/image';
import Link from 'next/link';
import DeleteEvent from '../../components/delete-event';
import { listEventsWithSlots } from '../../lib/event-data';
import { eventCover } from '../../lib/event-details';
import { eventDate, filterAdminEvents, rupees } from '../../lib/events';
import { requireAdmin } from '../../lib/require-admin';
import { signOut } from './actions';

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; q?: string; window?: string }>;
}) {
  const { user } = await requireAdmin();
  const { error, q, window: windowFilter } = await searchParams;

  const { data: events, error: loadError } = await listEventsWithSlots();
  const query = typeof q === 'string' ? q : '';
  const selectedWindow = windowFilter === 'past' || windowFilter === 'all' ? windowFilter : 'upcoming';
  const filtered = filterAdminEvents(events ?? [], selectedWindow, query);

  return (
    <main className="shell py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ded5c8] pb-6">
        <div>
          <h1 className="text-3xl">Admin dashboard</h1>
          <p className="mt-2 text-sm text-muted">Signed in as {user.email}</p>
        </div>
        <form action={signOut}>
          <button className="card min-h-11 px-4 text-sm font-semibold hover:border-[#9a6c19]" type="submit">Sign out</button>
        </form>
      </div>
      {error === 'signout' && (
        <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">Sign-out failed. Please try again.</p>
      )}
      {error === 'bookings' && <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">This event cannot be deleted because it has booking records, including any confirmed tickets.</p>}
      {error === 'event-images' && <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">The event change was saved, but some unused images could not be removed from storage.</p>}
      {error === 'delete' && <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">The event could not be deleted. Check the Supabase setup and try again.</p>}
      <section className="mt-10 grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-2xl">Events</h2>
            <span className="text-sm font-medium text-muted">{filtered.length} shown</span>
          </div>
          <Link className="button" href="/admin/events/new">Create event</Link>
        </div>
        <form className="card flex flex-wrap items-end gap-3 p-4">
          <label className="grid min-w-48 flex-1 gap-1 text-sm font-medium">
            Search events
            <input className="discovery-field" name="q" type="search" defaultValue={q ?? ''} placeholder="Search name or venue" />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Show
            <select className="discovery-field" name="window" defaultValue={selectedWindow}>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
              <option value="all">All events</option>
            </select>
          </label>
          <button className="button" type="submit">Apply</button>
        </form>
        {Boolean(loadError) && <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">Events could not be loaded.</p>}
        {!loadError && filtered.length === 0 && <p className="card p-6 text-muted">No matching events.</p>}
        {filtered.map((event) => {
          const cover = eventCover(event);
          return (
            <article key={event.id} className="card flex flex-wrap items-center gap-4 p-4">
              <div className={`relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg sm:w-28 ${cover ? '' : 'bg-black'}`}>
                <Image src={cover ?? '/logo.png'} alt="" fill sizes="112px" className={cover ? 'object-cover' : 'object-contain p-2'} />
              </div>
              <div className="mr-auto min-w-0 flex-1">
                <h3 className="break-words text-lg">{event.name}</h3>
                <p className="mt-0.5 text-sm text-muted">
                  {eventDate.format(new Date(event.event_date))} · {event.venue_name} · {event.price ? rupees.format(event.price) : 'Free'}
                  {event.slots_left !== null ? ` · ${event.slots_left} slots left` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link className="card px-3 py-2 text-sm font-semibold text-[#674b13] hover:border-[#9a6c19]" href={`/admin/events/${event.id}/bookings`}>Bookings</Link>
                <Link className="card px-3 py-2 text-sm font-medium hover:border-[#9a6c19]" href={`/events/${event.id}`}>View</Link>
                <Link className="card px-3 py-2 text-sm font-medium hover:border-[#9a6c19]" href={`/admin/events/${event.id}/edit`}>Edit</Link>
                <DeleteEvent id={event.id} />
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
