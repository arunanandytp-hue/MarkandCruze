import { rupees } from './events';
import { privilegedDataClient } from './supabase/data';

export function emailSettings() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  return apiKey && from ? { apiKey, from } : null;
}

export function siteOrigin(fallbackOrigin?: string) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Ignore malformed env value and fall back.
    }
  }
  return fallbackOrigin || 'http://localhost:3000';
}

const emailDateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type BookingEmailRow = {
  id: string;
  event_id: string;
  name: string;
  email: string;
  slots: number;
  amount: number;
  amount_per_slot: number;
  booking_ref: string;
  public_token: string;
  status: string;
  confirmation_sent_at: string | null;
};

type EventEmailRow = {
  name: string;
  event_date: string;
  venue_name: string;
  address: string;
  gates_open: string | null;
};

async function sendResendEmail(
  settings: NonNullable<ReturnType<typeof emailSettings>>,
  payload: { to: string; subject: string; html: string; text: string },
  idempotencyKey?: string,
) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: settings.from,
      to: [payload.to],
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Resend error (${response.status})${detail ? `: ${detail.slice(0, 160)}` : ''}`);
  }
  const data = (await response.json().catch(() => ({}))) as { id?: string };
  return data.id ?? null;
}

export async function sendBookingConfirmationEmail(options: {
  bookingId: string;
  force?: boolean;
  requestOrigin?: string;
}): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  const settings = emailSettings();
  const client = privilegedDataClient();
  if (!settings || !client) {
    return { sent: false, skipped: true, error: 'Email delivery is not configured.' };
  }

  const claimId = crypto.randomUUID();
  let booking: BookingEmailRow | null = null;
  let usedClaimRpc = false;

  const { data: claimed, error: claimError } = await client
    .rpc('claim_booking_confirmation_email', {
      p_booking_id: options.bookingId,
      p_claim_id: claimId,
      p_force: Boolean(options.force),
    })
    .maybeSingle<BookingEmailRow>();

  if (!claimError) {
    usedClaimRpc = true;
    booking = claimed;
    if (!booking) return { sent: false, skipped: true };
  } else if (claimError.code === 'PGRST202' || claimError.code === '42883') {
    const { data: fallbackRow } = await client
      .from('bookings')
      .select('id, event_id, name, email, slots, amount, amount_per_slot, booking_ref, public_token, status, confirmation_sent_at')
      .eq('id', options.bookingId)
      .eq('status', 'paid')
      .maybeSingle<BookingEmailRow>();
    if (!fallbackRow || (!options.force && fallbackRow.confirmation_sent_at)) {
      return { sent: false, skipped: true };
    }
    booking = fallbackRow;
  } else {
    return { sent: false, error: 'Could not claim confirmation email.' };
  }

  try {
    const { data: event, error: eventError } = await client
      .from('events')
      .select('name, event_date, venue_name, address, gates_open')
      .eq('id', booking.event_id)
      .maybeSingle<EventEmailRow>();

    if (eventError || !event) throw new Error('Event details unavailable for confirmation email.');

    const origin = siteOrigin(options.requestOrigin);
    const ticketUrl = `${origin}/booking/${encodeURIComponent(booking.public_token)}`;
    const when = `${emailDateTime.format(new Date(event.event_date))} IST`;
    const total = booking.amount > 0 ? rupees.format(booking.amount) : 'Free';
    const perSlot = booking.amount_per_slot > 0 ? rupees.format(booking.amount_per_slot) : 'Free';
    const venue = [event.venue_name, event.address].filter(Boolean).join(' · ');

    const subject = `Booking confirmed: ${event.name} (${booking.booking_ref})`;
    const text = [
      `Hi ${booking.name},`,
      '',
      `Your booking for ${event.name} is confirmed.`,
      '',
      `Booking reference: ${booking.booking_ref}`,
      `Date and time: ${when}`,
      `Venue: ${venue}`,
      ...(event.gates_open ? [`Gates open: ${event.gates_open}`] : []),
      `Slots: ${booking.slots} (${perSlot} per slot)`,
      `Total paid: ${total}`,
      '',
      `View your scannable QR ${booking.slots === 1 ? 'ticket' : 'tickets'}:`,
      ticketUrl,
      '',
      'Keep your ticket link private and share it only with attendees using the slots.',
      '',
      'Mark & Cruze',
    ].join('\n');

    const html = `
      <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#f6f1e9; color:#171511; padding:24px;">
        <div style="max-width:560px; margin:0 auto; background:#fffaf4; border:1px solid #ded5c8; border-radius:16px; padding:24px;">
          <p style="margin:0 0 8px; font-size:13px; font-weight:700; color:#674b13; text-transform:uppercase; letter-spacing:0.04em;">Booking confirmed</p>
          <h1 style="margin:0 0 16px; font-size:24px; line-height:1.2;">${escapeHtml(event.name)}</h1>
          <p style="margin:0 0 16px; color:#59534b;">Hi ${escapeHtml(booking.name)}, your booking with Mark &amp; Cruze is confirmed.</p>
          <table style="width:100%; border-collapse:collapse; margin:0 0 20px; font-size:14px;">
            <tr><td style="padding:6px 0; color:#59534b;">Booking reference</td><td style="padding:6px 0; font-weight:700; text-align:right;">${escapeHtml(booking.booking_ref)}</td></tr>
            <tr><td style="padding:6px 0; color:#59534b;">Date &amp; time</td><td style="padding:6px 0; font-weight:600; text-align:right;">${escapeHtml(when)}</td></tr>
            <tr><td style="padding:6px 0; color:#59534b;">Venue</td><td style="padding:6px 0; font-weight:600; text-align:right;">${escapeHtml(venue)}</td></tr>
            ${event.gates_open ? `<tr><td style="padding:6px 0; color:#59534b;">Gates open</td><td style="padding:6px 0; font-weight:600; text-align:right;">${escapeHtml(event.gates_open)}</td></tr>` : ''}
            <tr><td style="padding:6px 0; color:#59534b;">Slots</td><td style="padding:6px 0; font-weight:600; text-align:right;">${booking.slots} × ${escapeHtml(perSlot)}</td></tr>
            <tr><td style="padding:6px 0; color:#59534b;">Total paid</td><td style="padding:6px 0; font-weight:700; text-align:right;">${escapeHtml(total)}</td></tr>
          </table>
          <a href="${escapeHtml(ticketUrl)}" style="display:inline-block; background:#e8b923; color:#0a0a0a; font-weight:700; text-decoration:none; padding:12px 20px; border-radius:8px;">View QR ${booking.slots === 1 ? 'ticket' : 'tickets'}</a>
          <p style="margin:20px 0 0; font-size:12px; color:#59534b;">Keep your ticket link private and share it only with people using the tickets.</p>
        </div>
      </div>
    `.trim();

    const idempotencyKey = options.force
      ? `booking-resend-${booking.id}-${claimId}`
      : `booking-confirm-${booking.id}`;
    const emailId = await sendResendEmail(settings, { to: booking.email, subject, html, text }, idempotencyKey);

    if (usedClaimRpc) {
      await client.rpc('complete_booking_confirmation_email', {
        p_booking_id: booking.id,
        p_claim_id: claimId,
        p_email_id: emailId,
      });
    } else {
      await client
        .from('bookings')
        .update({ confirmation_sent_at: new Date().toISOString() })
        .eq('id', booking.id);
    }

    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Email delivery failed.';
    if (usedClaimRpc) {
      await client.rpc('fail_booking_confirmation_email', {
        p_booking_id: booking.id,
        p_claim_id: claimId,
        p_error: message,
      });
    }
    console.error('Could not send confirmation email', message);
    return { sent: false, error: message };
  }
}

export async function sendRefundNotificationEmail(input: {
  to: string;
  name: string;
  bookingRef: string;
  amountRupees: number;
  refundId: string;
}) {
  const settings = emailSettings();
  if (!settings) return;
  try {
    const amountText = rupees.format(input.amountRupees);
    await sendResendEmail(
      settings,
      {
        to: input.to,
        subject: `Refund initiated for booking ${input.bookingRef}`,
        text: [
          `Hi ${input.name},`,
          '',
          `Your payment of ${amountText} for booking ${input.bookingRef} was captured after the 15-minute reservation window expired and the remaining slots were filled.`,
          `We have automatically initiated a full refund (${input.refundId}).`,
          'Depending on your bank or UPI provider, refunds usually settle within 5–7 business days.',
          '',
          'Mark & Cruze',
        ].join('\n'),
        html: `<p>Hi ${escapeHtml(input.name)},</p><p>Your payment of <strong>${escapeHtml(amountText)}</strong> for booking <strong>${escapeHtml(input.bookingRef)}</strong> was captured after the 15-minute hold expired and the event slots filled.</p><p>We have automatically initiated a full refund (reference: <code>${escapeHtml(input.refundId)}</code>). Refunds typically reflect in 5–7 business days.</p><p>Mark &amp; Cruze</p>`,
      },
      `booking-refund-${input.refundId}`,
    );
  } catch (error) {
    console.error('Could not send refund notification email', error);
  }
}
