import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';

import Venue from '../../../components/venue';
import { findEvent, uuidPattern } from '../../../lib/event-data';
import { rupees } from '../../../lib/events';
import { privilegedDataClient } from '../../../lib/supabase/data';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your booking | Mark & Cruze',
  robots: { index: false, follow: false },
  // Identify the site to map tile servers without sending the booking URL.
  referrer: 'strict-origin',
};

const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

export default async function BookingPage({ params }: { params: Promise<{ public_token: string }> }) {
  const { public_token } = await params;
  const client = privilegedDataClient();
  if (!client || !uuidPattern.test(public_token)) notFound();

  const { data: booking, error } = await client.from('bookings')
    .select('event_id, booking_ref, name, slots, amount, amount_per_slot')
    .eq('public_token', public_token).eq('status', 'paid').maybeSingle();

  if (error) throw new Error('Could not load booking');

  if (!booking) return (
    <main className="event-detail-page">
      <div className="shell grid gap-4 py-12">
        <h1 className="text-3xl">Booking is not confirmed</h1>
        <p className="text-muted">If you just paid, return to the event page to verify your payment.</p>
        <Link className="button w-fit" href="/#events">Browse events</Link>
      </div>
    </main>
  );

  const event = await findEvent(booking.event_id);
  if (!event) notFound();

  const when = dateTime.format(new Date(event.event_date)) + ' IST';
  const fields = [
    ['Booked by', booking.name],
    ['Booking reference', booking.booking_ref],
    ['Event date and time', when],
    ['Venue', [event.venue_name, event.address].filter(Boolean).join(' · ')],
    ['Slots booked', booking.slots],
    ['Price per slot', booking.amount_per_slot ? rupees.format(booking.amount_per_slot) : 'Free'],
    ['Total paid', rupees.format(booking.amount)],
    ...(event.gates_open ? [['Gates open', event.gates_open]] : []),
  ];

  const tickets = await Promise.all(Array.from({ length: booking.slots }, async (_, index) => {
    const id = booking.booking_ref + '-' + String(index + 1).padStart(2, '0');
    const payload = [
      'Mark & Cruze',
      'Ticket: ' + id,
      'Booked by: ' + booking.name.replace(/\s+/g, ' '),
      'Event: ' + event.name.replace(/\s+/g, ' '),
      'Date and time: ' + when,
      'Venue: ' + event.venue_name.replace(/\s+/g, ' '),
      'Slot: ' + (index + 1) + ' of ' + booking.slots,
    ].join('\n');

    return { id, qr: await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', width: 384 }) };
  }));

  return (
    <main className="event-detail-page">
      <div className="shell grid gap-8 py-8 sm:py-12">
        <header className="card grid gap-4 p-5 sm:p-8">
          <div>
            <p className="mb-2 text-sm font-semibold text-[#674b13]">Booking confirmed</p>
            <h1 className="break-words text-3xl tracking-tight sm:text-5xl">{event.name}</h1>
          </div>
          <dl className="grid gap-x-6 gap-y-4 border-t border-[#ded5c8] pt-5 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-1 break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <Link className="w-fit text-sm font-medium underline" href={`/events/${event.id}`}>View full event details</Link>
        </header>
        <section className="grid gap-3" aria-labelledby="tickets-heading">
          <h2 id="tickets-heading">Your {booking.slots === 1 ? 'ticket' : 'tickets'}</h2>
          <p className="text-sm text-muted">Each slot has its own QR code. Keep your codes private and share them only with the people using the tickets.</p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tickets.map(({ id, qr }, index) => (
              <li key={id} className="card grid justify-items-center gap-2 p-5 text-center">
                <h3>Ticket {index + 1} of {booking.slots}</h3>
                <p className="text-sm text-muted">{id}</p>
                <Image src={qr} width={192} height={192} unoptimized alt={`Scannable QR for ticket ${id}`} />
              </li>
            ))}
          </ul>
        </section>
        {event.description && (
          <section className="grid gap-3" aria-labelledby="booked-event-about">
            <h2 id="booked-event-about">About the event</h2>
            <p className="max-w-[68ch] whitespace-pre-wrap break-words leading-7 text-muted">{event.description}</p>
          </section>
        )}
        <Venue event={event} />
      </div>
    </main>
  );
}
