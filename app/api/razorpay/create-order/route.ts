import { BOOKING_CUTOFF_HOURS, validateBookingInput, type CheckoutOrder } from '../../../../lib/booking';
import { sendBookingConfirmationEmail } from '../../../../lib/email';
import { uuidPattern } from '../../../../lib/event-data';
import { checkBookingRateLimit } from '../../../../lib/rate-limit';
import { createRazorpayOrder, razorpaySettings } from '../../../../lib/razorpay';
import { privilegedDataClient } from '../../../../lib/supabase/data';

const reservationErrors: Record<string, [string, number]> = {
  event_not_found: ['This event could not be found.', 404],
  booking_closed: ['Booking closed. Bookings close one hour before the event.', 409],
  insufficient_slots: ['Not enough slots are available. Select fewer slots or refresh the event page.', 409],
  invalid_slots: ['Select between 1 and 10 slots.', 400],
  payments_unconfigured: ['Payments are not configured yet', 503],
};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (typeof body?.company === 'string' && body.company.trim() !== '') {
    return Response.json({ error: 'Could not process booking request.' }, { status: 400 });
  }
  if (typeof body?.eventId !== 'string' || !uuidPattern.test(body.eventId)) {
    return Response.json({ error: 'Select a valid event.' }, { status: 400 });
  }
  const input = validateBookingInput(body);
  if (!input.data) return Response.json({ error: input.error }, { status: 400 });

  const client = privilegedDataClient();
  if (!client) return Response.json({ error: 'Booking is temporarily unavailable.' }, { status: 503 });

  const { name, email, phone, slots } = input.data;
  const rateLimit = await checkBookingRateLimit(request, email);
  if (!rateLimit.allowed) {
    return Response.json({ error: 'Too many booking attempts. Please wait a few minutes and try again.' }, { status: 429 });
  }

  const settings = razorpaySettings();
  const { data: booking, error } = await client.rpc('reserve_event_booking', {
    p_event_id: body.eventId,
    p_name: name,
    p_email: email,
    p_phone: phone,
    p_slots: slots,
    p_cutoff_hours: BOOKING_CUTOFF_HOURS,
    p_payments_configured: Boolean(settings),
  }).single<{ id: string; amount: number; public_token: string; booking_ref: string; created_at: string }>();

  if (error || !booking) {
    const known = error?.code === 'P0001' && Object.hasOwn(reservationErrors, error.message)
      ? reservationErrors[error.message] : undefined;
    if (known) {
      const [message, status] = known;
      return Response.json({ error: message }, { status });
    }

    const reference = crypto.randomUUID();
    console.error(`Booking reservation RPC failed [${reference}] code=${error?.code || 'no_result'}`);
    const missingRpc = error?.code === 'PGRST202' || error?.code === '42883';
    const message = missingRpc
      ? 'Online booking is temporarily unavailable because the booking database setup is incomplete.'
      : 'Could not reserve slots. Please try again.';
    return Response.json({ error: `${message} Reference: ${reference}` }, { status: 503 });
  }

  const requestOrigin = new URL(request.url).origin;
  if (booking.amount === 0) {
    await sendBookingConfirmationEmail({ bookingId: booking.id, requestOrigin });
    return Response.json({ public_token: booking.public_token });
  }

  try {
    if (!settings) throw new Error('Payments are not configured yet');
    const amount = booking.amount * 100;
    const order = await createRazorpayOrder(settings, amount, booking.booking_ref, {
      booking_token: booking.public_token,
      event_id: body.eventId,
    });
    if (!order.id || order.amount !== amount || order.currency !== 'INR') throw new Error('Invalid order response.');
    const { data, error: saveError } = await client.from('bookings').update({ razorpay_order_id: order.id })
      .eq('id', booking.id).eq('status', 'pending').select('id').maybeSingle();
    if (saveError || !data) throw new Error('Could not store the order.');
    return Response.json({
      orderId: order.id, amount, currency: 'INR', keyId: settings.keyId,
      bookingToken: booking.public_token,
      expiresAt: Date.parse(booking.created_at) + 15 * 60 * 1000,
      prefill: { name, email, contact: phone },
    } satisfies CheckoutOrder);
  } catch {
    await client.from('bookings').update({ status: 'failed' }).eq('id', booking.id).eq('status', 'pending');
    return Response.json({ error: 'Could not start payment. Please try again.' }, { status: 502 });
  }
}
