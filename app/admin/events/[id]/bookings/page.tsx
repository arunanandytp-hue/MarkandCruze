import Link from 'next/link';
import { notFound } from 'next/navigation';
import ConfirmSubmit from '../../../../../components/confirm-submit';
import TicketCheckIn from '../../../../../components/ticket-check-in';
import { bookingAvailability } from '../../../../../lib/booking-data';
import { findEvent } from '../../../../../lib/event-data';
import { eventDate, rupees } from '../../../../../lib/events';
import { requireAdmin } from '../../../../../lib/require-admin';
import { privilegedDataClient } from '../../../../../lib/supabase/data';
import { refundBookingAction, resendBookingEmailAction } from '../../actions';

const notices: Record<string, { text: string; ok: boolean }> = {
  'email-sent': { text: 'Confirmation email sent.', ok: true },
  'email-failed': { text: 'Could not send confirmation email. Check Resend settings or error details below.', ok: false },
  refunded: { text: 'Full refund initiated and recorded.', ok: true },
  'refund-failed': { text: 'Could not initiate refund via Razorpay.', ok: false },
  'refund-unavailable': { text: 'This booking is not eligible for a refund.', ok: false },
  invalid: { text: 'Invalid booking selection.', ok: false },
};

const statuses = ['all', 'paid', 'pending', 'expired', 'failed', 'refund_pending', 'refunded'] as const;

type BookingRow = {
  id: string;
  booking_ref: string;
  public_token: string;
  name: string;
  email: string;
  phone: string;
  slots: number;
  amount: number;
  status: string;
  razorpay_payment_id: string | null;
  razorpay_refund_id: string | null;
  confirmation_sent_at: string | null;
  last_email_error?: string | null;
  checked_in_slots?: number | null;
  created_at: string;
};

export default async function EventBookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; q?: string; notice?: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const { status: rawStatus, q: rawQ, notice } = await searchParams;
  const event = await findEvent(id);
  if (!event) notFound();

  const client = privilegedDataClient();
  if (!client) throw new Error('Database service role is not configured.');

  // Expire any stale holds best-effort so status badges are current.
  await client.rpc('expire_stale_pending_bookings').then(undefined, () => {});

  const { data: rows, error } = await client
    .from('bookings')
    .select('*')
    .eq('event_id', id)
    .order('created_at', { ascending: false })
    .returns<BookingRow[]>();

  if (error) throw new Error('Could not load bookings.');

  const allRows = rows ?? [];
  const slotsLeft = event.total_slots === null ? null : await bookingAvailability(id).catch(() => null);
  const paidRows = allRows.filter((b) => b.status === 'paid');
  const confirmedSlots = paidRows.reduce((sum, b) => sum + b.slots, 0);
  const checkedInTotal = paidRows.reduce((sum, b) => sum + (b.checked_in_slots ?? 0), 0);
  const totalRevenue = paidRows.reduce((sum, b) => sum + b.amount, 0);
  const attentionCount = allRows.filter((b) => b.status === 'refund_pending').length;

  const statusFilter = statuses.includes((rawStatus ?? 'all') as (typeof statuses)[number]) ? (rawStatus ?? 'all') : 'all';
  const query = typeof rawQ === 'string' ? rawQ.trim().toLowerCase() : '';

  const filtered = allRows.filter((b) => {
    if (statusFilter !== 'all' && b.status !== statusFilter) return false;
    if (!query) return true;
    return [b.booking_ref, b.name, b.email, b.phone, b.razorpay_payment_id ?? '']
      .join(' ')
      .toLowerCase()
      .includes(query);
  });

  const banner = notice && Object.hasOwn(notices, notice) ? notices[notice] : null;

  return (
    <main className="shell grid gap-6 py-8 sm:py-12">
      <header className="grid gap-3 border-b border-[#ded5c8] pb-6">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-muted">
          <Link href="/admin">Admin</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{event.name}</span>
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl">{event.name} — Bookings</h1>
            <p className="mt-1 text-sm text-muted">{eventDate.format(new Date(event.event_date))} · {event.venue_name}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link className="card px-4 py-2 text-sm font-semibold" href={`/admin/events/${id}/edit`}>Edit event</Link>
            <Link className="card px-4 py-2 text-sm font-semibold" href={`/events/${id}`}>Public page</Link>
            <a className="button" href={`/admin/events/${id}/bookings/export`}>Export CSV</a>
          </div>
        </div>
      </header>

      {banner && (
        <p role="alert" className={`rounded-lg p-3 text-sm font-medium ${banner.ok ? 'bg-emerald-100 text-emerald-950' : 'bg-red-100 text-red-900'}`}>
          {banner.text}
        </p>
      )}
      {attentionCount > 0 && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">
          {attentionCount} {attentionCount === 1 ? 'booking requires' : 'bookings require'} immediate refund attention.
        </p>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Booking metrics">
        <div className="card p-4">
          <p className="text-sm text-muted">Confirmed slots</p>
          <p className="mt-1 text-2xl font-bold">{confirmedSlots}{event.total_slots !== null ? ` / ${event.total_slots}` : ''}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-muted">Slots left</p>
          <p className="mt-1 text-2xl font-bold">{slotsLeft === null ? 'Unlimited' : slotsLeft}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-muted">Confirmed revenue</p>
          <p className="mt-1 text-2xl font-bold">{rupees.format(totalRevenue)}</p>
        </div>
        <div className="card p-4">
          <p className="text-sm text-muted">Checked in</p>
          <p className="mt-1 text-2xl font-bold">{checkedInTotal} / {confirmedSlots}</p>
        </div>
      </section>

      <TicketCheckIn eventId={id} />

      <section className="grid gap-4" aria-labelledby="bookings-list-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="bookings-list-heading" className="text-2xl">Bookings ({filtered.length})</h2>
          <form className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">
              Search
              <input className="discovery-field" name="q" type="search" defaultValue={rawQ ?? ''} placeholder="Ref, name, email, phone" />
            </label>
            <label className="grid gap-1 text-sm">
              Status
              <select className="discovery-field" name="status" defaultValue={statusFilter}>
                {statuses.map((s) => <option key={s} value={s}>{s === 'all' ? 'All statuses' : s}</option>)}
              </select>
            </label>
            <button className="button" type="submit">Filter</button>
          </form>
        </div>

        {filtered.length === 0 ? (
          <p className="card p-6 text-muted">No bookings match this filter.</p>
        ) : (
          <ul className="grid gap-3">
            {filtered.map((b) => (
              <li key={b.id} className="card grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="grid gap-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold">{b.booking_ref}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      b.status === 'paid' ? 'bg-emerald-100 text-emerald-950'
                        : b.status === 'refund_pending' || b.status === 'failed' ? 'bg-red-100 text-red-900'
                        : 'bg-black/5 text-muted'
                    }`}>
                      {b.status}
                    </span>
                    <span className="text-sm font-semibold">{b.slots} {b.slots === 1 ? 'slot' : 'slots'} · {b.amount > 0 ? rupees.format(b.amount) : 'Free'}</span>
                    {b.status === 'paid' && (
                      <span className="text-xs text-muted">Checked in: {b.checked_in_slots ?? 0}/{b.slots}</span>
                    )}
                  </div>
                  <p className="font-medium break-words">{b.name} · <span className="text-muted">{b.email} · {b.phone}</span></p>
                  <p className="text-xs text-muted">
                    Created {new Date(b.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                    {b.razorpay_payment_id && ` · Payment ${b.razorpay_payment_id}`}
                    {b.razorpay_refund_id && ` · Refund ${b.razorpay_refund_id}`}
                    {b.confirmation_sent_at ? ' · Email sent' : b.last_email_error ? ` · Email error: ${b.last_email_error}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {b.status === 'paid' && (
                    <>
                      <Link className="card px-3 py-2 text-sm font-medium" href={`/booking/${b.public_token}`}>Ticket</Link>
                      <form action={resendBookingEmailAction.bind(null, b.id, id)}>
                        <button type="submit" className="card px-3 py-2 text-sm font-medium">Resend email</button>
                      </form>
                    </>
                  )}
                  {(b.status === 'paid' || b.status === 'refund_pending') && b.amount > 0 && b.razorpay_payment_id && (
                    <form action={refundBookingAction.bind(null, b.id, id)}>
                      <ConfirmSubmit
                        label="Refund"
                        confirmMessage={`Issue a full Razorpay refund of ${rupees.format(b.amount)} for ${b.booking_ref}?`}
                        className="card px-3 py-2 text-sm font-medium text-red-900"
                      />
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
