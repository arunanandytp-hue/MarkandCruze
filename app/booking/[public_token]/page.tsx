import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';

import PrintTicketsButton from '../../../components/print-tickets-button';
import Venue from '../../../components/venue';
import { findEvent, uuidPattern } from '../../../lib/event-data';
import { rupees } from '../../../lib/events';
import { privilegedDataClient } from '../../../lib/supabase/data';
import { buildTicketQrPayload } from '../../../lib/tickets';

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
    .select('event_id, booking_ref, name, slots, amount, amount_per_slot, status')
    .eq('public_token', public_token).maybeSingle();

  if (error) throw new Error('Could not load booking');

  if (!booking || booking.status !== 'paid') {
    const refunded = booking?.status === 'refunded' || booking?.status === 'refund_pending';
    return (
      <main className="event-detail-page">
        <div className="shell grid gap-4 py-12">
          <h1 className="text-3xl">{refunded ? 'Booking refunded' : 'Booking is not confirmed'}</h1>
          <p className="text-muted">
            {refunded
              ? 'This payment was captured after the reservation hold expired and the slots filled. A refund has been initiated.'
              : 'If you just paid, return to the event page to verify your payment.'}
          </p>
          <Link className="button w-fit" href="/#events">Browse events</Link>
        </div>
      </main>
    );
  }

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
    const { id, payload } = buildTicketQrPayload({
      bookingRef: booking.booking_ref,
      publicToken: public_token,
      slotIndex: index,
      totalSlots: booking.slots,
      attendeeName: booking.name,
      eventName: event.name,
      when,
      venueName: event.venue_name,
    });

    return { id, qr: await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', width: 384 }) };
  }));

  return (
    <main className="event-detail-page">
      <div className="shell grid gap-8 py-8 sm:py-12">
        <header className="card ticket-pass grid gap-4 p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-block rounded-full bg-gold/15 px-3 py-1 text-xs font-bold tracking-wide text-[#674b13] uppercase">
                Booking confirmed
              </span>
              <h1 className="mt-2 break-words text-3xl tracking-tight sm:text-5xl">{event.name}</h1>
            </div>
            <PrintTicketsButton />
          </div>
          <dl className="grid gap-x-6 gap-y-4 border-t border-[#ded5c8] pt-5 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-1 break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <Link className="no-print w-fit text-sm font-medium text-[#674b13] underline" href={`/events/${event.id}`}>View full event details</Link>
        </header>
        <section className="grid gap-3" aria-labelledby="tickets-heading">
          <h2 id="tickets-heading">Your {booking.slots === 1 ? 'ticket' : 'tickets'}</h2>
          <p className="text-sm text-muted">Each slot has its own QR pass. Keep your codes private and share them only with the people using the tickets.</p>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {tickets.map(({ id, qr }, index) => (
              <li key={id} className="card ticket-pass grid justify-items-center gap-3 p-5 text-center">
                <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold tracking-wide text-[#674b13] uppercase">
                  <span>Mark &amp; Cruze Pass</span>
                  <span>{index + 1} of {booking.slots}</span>
                </div>
                <div className="w-full text-left">
                  <h3 className="truncate text-base">{event.name}</h3>
                  <p className="text-xs text-muted">{booking.name} · <span className="font-mono">{id}</span></p>
                </div>
                <div className="ticket-divider w-full pt-4 grid justify-items-center">
                  <div className="rounded-xl border border-[#ded5c8] bg-white p-2.5 shadow-xs">
                    <Image src={qr} width={184} height={184} unoptimized alt={`Scannable QR for ticket ${id}`} />
                  </div>
                </div>
                <p className="font-mono text-xs text-muted">{id}</p>
              </li>
            ))}
          </ul>
        </section>
        {event.description && (
          <section className="no-print grid gap-3" aria-labelledby="booked-event-about">
            <h2 id="booked-event-about">About the event</h2>
            <p className="max-w-[68ch] whitespace-pre-wrap break-words leading-7 text-muted">{event.description}</p>
          </section>
        )}
        <div className="no-print">
          <Venue event={event} />
        </div>
      </div>
    </main>
  );
}
