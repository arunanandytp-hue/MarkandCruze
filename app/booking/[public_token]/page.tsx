import { notFound } from 'next/navigation';
import Link from 'next/link';

import Venue from '../../../components/venue';
import { findEvent, uuidPattern } from '../../../lib/event-data';
import { eventDate } from '../../../lib/events';
import { privilegedDataClient } from '../../../lib/supabase/data';

export const dynamic = 'force-dynamic';

export default async function BookingPage({ params }: { params: Promise<{ public_token: string }> }) {
  const { public_token } = await params;
  const client = privilegedDataClient();
  if (!client || !uuidPattern.test(public_token)) notFound();
  const { data: booking, error } = await client.from('bookings')
    .select('event_id, booking_ref, slots').eq('public_token', public_token).eq('status', 'paid').maybeSingle();
  if (error) throw new Error('Could not load booking');
  if (!booking) return (
    <main className="shell grid gap-4 py-12">
      <h1 className="text-3xl">Booking is not confirmed</h1>
      <p className="text-muted">If you just paid, return to the event page to verify your payment.</p>
      <Link className="w-fit text-gold" href="/#events">Browse events</Link>
    </main>
  );
  const event = await findEvent(booking.event_id);
  if (!event) notFound();
  return (
    <main className="shell grid gap-6 py-12">
      <h1 className="text-4xl">Booking confirmed</h1>
      <p>{event.name} · {eventDate.format(new Date(event.event_date))}</p>
      <p>{booking.booking_ref} · {booking.slots} {booking.slots === 1 ? 'slot' : 'slots'}</p>
      <Venue event={event} />
    </main>
  );
}
