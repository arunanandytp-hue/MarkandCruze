import Link from 'next/link';
import DeleteEvent from '../../components/delete-event';
import { listEvents } from '../../lib/event-data';
import { eventDate } from '../../lib/events';
import { requireAdmin } from '../../lib/require-admin';
import { signOut } from './actions';

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { user } = await requireAdmin();
  const { error } = await searchParams;

  const { data: events, error: loadError } = await listEvents();
  return (
    <main className="shell py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ded5c8] pb-6">
        <div>
          <h1 className="text-3xl">Admin dashboard</h1>
          <p className="mt-2 text-muted">Signed in as {user.email}</p>
        </div>
        <form action={signOut}>
          <button className="card min-h-11 px-4 text-sm font-semibold" type="submit">Sign out</button>
        </form>
      </div>
      {error === 'signout' && (
        <p role="alert" className="mt-4 text-gold">Sign-out failed. Please try again.</p>
      )}
      {error === 'bookings' && <p role="alert" className="mt-4 text-gold">This event cannot be deleted because it has booking records, including any confirmed tickets.</p>}
      {error === 'event-images' && <p role="alert" className="mt-4 text-gold">The event change was saved, but some unused images could not be removed from storage.</p>}
      {error === 'delete' && <p role="alert" className="mt-4 text-gold">The event could not be deleted. Check the Supabase setup and try again.</p>}
      <section className="mt-10 grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl">Events</h2>
          <Link className="button" href="/admin/events/new">Create event</Link>
        </div>
        {loadError && <p role="alert">Events could not be loaded.</p>}
        {events?.length === 0 && <p>No events yet.</p>}
        {events?.map((event) => <article key={event.id} className="card flex flex-wrap items-center gap-4 p-4">
          <div className="mr-auto">
            <h3 className="text-lg">{event.name}</h3>
            <p className="text-muted">{eventDate.format(new Date(event.event_date))}</p>
          </div>
          <Link href={`/events/${event.id}`}>View</Link>
          <Link href={`/admin/events/${event.id}/edit`}>Edit</Link>
          <DeleteEvent id={event.id} />
        </article>)}
      </section>
    </main>
  );
}
