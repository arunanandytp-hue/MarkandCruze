import { sendRefundNotificationEmail } from './email';
import { createRazorpayRefund, razorpaySettings } from './razorpay';
import type { privilegedDataClient } from './supabase/data';

type Client = NonNullable<ReturnType<typeof privilegedDataClient>>;
type Settings = NonNullable<ReturnType<typeof razorpaySettings>>;

export async function handleLatePaymentRefund(options: {
  settings: Settings;
  client: Client;
  paymentId: string;
  bookingToken: string;
  amountPaise: number;
}): Promise<{ refunded: boolean; refundId?: string }> {
  const { settings, client, paymentId, bookingToken, amountPaise } = options;

  const { data: booking } = await client
    .from('bookings')
    .select('id, name, email, amount, booking_ref, status, razorpay_refund_id')
    .eq('public_token', bookingToken)
    .maybeSingle<{
      id: string;
      name: string;
      email: string;
      amount: number;
      booking_ref: string;
      status: string;
      razorpay_refund_id: string | null;
    }>();

  if (!booking) return { refunded: false };
  if (booking.status === 'refunded' && booking.razorpay_refund_id) {
    return { refunded: true, refundId: booking.razorpay_refund_id };
  }

  await client
    .from('bookings')
    .update({
      status: 'refund_pending',
      razorpay_payment_id: paymentId,
      refund_reason: 'late_payment_capacity',
    })
    .eq('id', booking.id)
    .in('status', ['pending', 'expired', 'refund_pending']);

  try {
    const refund = await createRazorpayRefund(settings, paymentId, amountPaise, {
      reason: 'late_payment_capacity',
      booking_token: bookingToken,
    });
    await client
      .from('bookings')
      .update({
        status: 'refunded',
        razorpay_refund_id: refund.id,
        refunded_at: new Date().toISOString(),
        refund_reason: 'late_payment_capacity',
      })
      .eq('id', booking.id);

    await sendRefundNotificationEmail({
      to: booking.email,
      name: booking.name,
      bookingRef: booking.booking_ref,
      amountRupees: booking.amount,
      refundId: refund.id,
    });

    return { refunded: true, refundId: refund.id };
  } catch (error) {
    console.error('Automatic refund failed for late capture', paymentId, error);
    return { refunded: false };
  }
}
