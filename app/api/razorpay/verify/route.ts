import { handleLatePaymentRefund } from '../../../../lib/booking-settlement';
import { sendBookingConfirmationEmail } from '../../../../lib/email';
import { uuidPattern } from '../../../../lib/event-data';
import { fetchRazorpayPayment, razorpaySettings, validPaymentSignature } from '../../../../lib/razorpay';
import { privilegedDataClient } from '../../../../lib/supabase/data';

type ConfirmedBooking = { id?: string; public_token: string };

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature, bookingToken } = body ?? {};
  if (typeof orderId !== 'string' || !/^order_[a-zA-Z0-9]{1,64}$/.test(orderId)
    || typeof paymentId !== 'string' || !/^pay_[a-zA-Z0-9]{1,64}$/.test(paymentId)
    || typeof signature !== 'string' || typeof bookingToken !== 'string' || !uuidPattern.test(bookingToken)) {
    return Response.json({ error: 'Payment details were incomplete.' }, { status: 400 });
  }
  const settings = razorpaySettings();
  const client = privilegedDataClient();
  if (!settings || !client) return Response.json({ error: 'Payments are not configured yet' }, { status: 503 });

  const { data: booking, error } = await client.from('bookings')
    .select('id, amount, status, razorpay_order_id, razorpay_payment_id').eq('public_token', bookingToken).maybeSingle();
  if (error) return Response.json({ error: 'Could not check the booking. Try verifying again.' }, { status: 503 });
  if (!booking || booking.razorpay_order_id !== orderId || !validPaymentSignature(booking.razorpay_order_id, paymentId, signature, settings.secret)) {
    return Response.json({ error: 'Payment verification failed.' }, { status: 400 });
  }

  const requestOrigin = new URL(request.url).origin;
  if (booking.status === 'paid' && booking.razorpay_payment_id === paymentId) {
    if (booking.id) await sendBookingConfirmationEmail({ bookingId: booking.id, requestOrigin });
    return Response.json({ public_token: bookingToken });
  }
  if (booking.status === 'refunded' || booking.status === 'refund_pending') {
    return Response.json({
      error: 'Payment was captured after your hold expired and the slots were filled. A refund is being processed.',
    }, { status: 409 });
  }
  if (booking.status !== 'pending' && booking.status !== 'expired') {
    return Response.json({ error: 'This booking is no longer available.' }, { status: 409 });
  }

  let payment: Awaited<ReturnType<typeof fetchRazorpayPayment>>;
  try {
    payment = await fetchRazorpayPayment(settings, paymentId);
  } catch {
    return Response.json({ error: 'Could not check the payment. Try verifying again.' }, { status: 502 });
  }
  if (payment.id !== paymentId || payment.order_id !== orderId || payment.currency !== 'INR'
    || payment.amount !== booking.amount * 100) {
    return Response.json({ error: 'Payment details do not match your booking.' }, { status: 409 });
  }
  if (payment.status !== 'captured' || !payment.captured) {
    return Response.json({ error: 'Payment capture is still pending. Try verifying again.' }, { status: 409 });
  }

  const { data: confirmed, error: confirmationError } = await client.rpc('confirm_event_booking', {
    p_token: bookingToken, p_order_id: orderId, p_payment_id: paymentId, p_amount_paise: payment.amount,
  }).single<ConfirmedBooking>();
  if (confirmationError?.message === 'late_payment_capacity') {
    const refund = await handleLatePaymentRefund({
      settings,
      client,
      paymentId,
      bookingToken,
      amountPaise: payment.amount,
    });
    return Response.json({
      error: refund.refunded
        ? 'Payment was captured after your hold expired and the slots are no longer available. A full refund has been initiated automatically.'
        : 'Payment was captured after your hold expired and the slots are no longer available. Contact Mark & Cruze for a refund.',
    }, { status: 409 });
  }
  if (confirmationError?.message === 'booking_refunded') {
    return Response.json({
      error: 'This payment was already queued for a refund because the reservation hold expired.',
    }, { status: 409 });
  }
  if (!confirmed || confirmationError) {
    return Response.json({ error: 'Could not confirm the booking. Try verifying again.' }, { status: 503 });
  }
  if (confirmed.id) {
    await sendBookingConfirmationEmail({ bookingId: confirmed.id, requestOrigin });
  }
  return Response.json({ public_token: confirmed.public_token });
}
