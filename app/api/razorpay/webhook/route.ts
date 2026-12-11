import { handleLatePaymentRefund } from '../../../../lib/booking-settlement';
import { sendBookingConfirmationEmail } from '../../../../lib/email';
import { razorpaySettings, razorpayWebhookSecret, validWebhookSignature } from '../../../../lib/razorpay';
import { privilegedDataClient } from '../../../../lib/supabase/data';

type WebhookPayload = {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        captured?: boolean;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        status?: string;
      };
    };
  };
};

export async function POST(request: Request) {
  const webhookSecret = razorpayWebhookSecret();
  const settings = razorpaySettings();
  const client = privilegedDataClient();
  if (!webhookSecret || !settings || !client) {
    return Response.json({ error: 'Webhook is not configured.' }, { status: 503 });
  }

  const signature = request.headers.get('x-razorpay-signature')?.trim() ?? '';
  const rawBody = await request.text();
  if (!signature || !validWebhookSignature(rawBody, signature, webhookSecret)) {
    return Response.json({ error: 'Invalid webhook signature.' }, { status: 400 });
  }

  let body: WebhookPayload;
  try {
    body = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return Response.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  }

  const eventName = body.event;
  const requestOrigin = new URL(request.url).origin;

  if (eventName === 'payment.captured') {
    const payment = body.payload?.payment?.entity;
    if (
      !payment
      || typeof payment.id !== 'string'
      || typeof payment.order_id !== 'string'
      || payment.currency !== 'INR'
      || typeof payment.amount !== 'number'
      || (payment.status !== 'captured' && !payment.captured)
    ) {
      return Response.json({ ignored: true });
    }

    const { data: confirmed, error: confirmError } = await client
      .rpc('confirm_event_booking_by_order', {
        p_order_id: payment.order_id,
        p_payment_id: payment.id,
        p_amount_paise: payment.amount,
      })
      .single<{ id: string; public_token: string }>();

    if (confirmError) {
      if (confirmError.message === 'booking_not_found' || confirmError.message === 'payment_mismatch') {
        return Response.json({ ignored: true });
      }
      if (confirmError.message === 'late_payment_capacity') {
        const { data: expiredBooking } = await client
          .from('bookings')
          .select('public_token')
          .eq('razorpay_order_id', payment.order_id)
          .maybeSingle<{ public_token: string }>();

        if (expiredBooking) {
          await handleLatePaymentRefund({
            settings,
            client,
            paymentId: payment.id,
            bookingToken: expiredBooking.public_token,
            amountPaise: payment.amount,
          });
        }
        return Response.json({ reconciled: 'refund_handled' });
      }
      if (confirmError.message === 'booking_refunded') {
        return Response.json({ ignored: true });
      }
      console.error('Webhook confirm_event_booking_by_order failed', confirmError.message);
      return Response.json({ error: 'Could not reconcile payment.' }, { status: 503 });
    }

    if (confirmed?.id) {
      await sendBookingConfirmationEmail({ bookingId: confirmed.id, requestOrigin });
    }
    return Response.json({ reconciled: 'confirmed' });
  }

  if (eventName === 'refund.processed' || eventName === 'refund.created') {
    const refund = body.payload?.refund?.entity;
    if (refund?.id && refund.payment_id) {
      await client
        .from('bookings')
        .update({
          status: 'refunded',
          razorpay_refund_id: refund.id,
          refunded_at: new Date().toISOString(),
        })
        .eq('razorpay_payment_id', refund.payment_id)
        .in('status', ['paid', 'refund_pending', 'pending', 'expired']);
    }
    return Response.json({ reconciled: 'refund_recorded' });
  }

  return Response.json({ ignored: true });
}
