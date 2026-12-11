import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { POST as webhook } from '../app/api/razorpay/webhook/route';
import { sendBookingConfirmationEmail } from '../lib/email';
import { validWebhookSignature } from '../lib/razorpay';

const { client, rpcMock, updateEqMock, selectMaybeSingle } = vi.hoisted(() => ({
  client: { rpc: vi.fn(), from: vi.fn() },
  rpcMock: vi.fn(),
  updateEqMock: vi.fn(),
  selectMaybeSingle: vi.fn(),
}));

vi.mock('../lib/supabase/data', () => ({ privilegedDataClient: () => client }));

const network = vi.fn();
const webhookSecret = 'whsec_test_secret';
const razorpaySecret = 'rzp_test_secret';
const bookingId = '11111111-1111-1111-1111-111111111111';
const eventId = '22222222-2222-2222-2222-222222222222';
const publicToken = '33333333-3333-3333-3333-333333333333';

function signWebhook(body: string, secret = webhookSecret) {
  return createHmac('sha256', secret).update(body).digest('hex');
}

function webhookRequest(payload: object, signature?: string) {
  const raw = JSON.stringify(payload);
  return new Request('https://markandcruze.test/api/razorpay/webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-razorpay-signature': signature ?? signWebhook(raw),
    },
    body: raw,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', network);
  vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'rzp_test_key');
  vi.stubEnv('RAZORPAY_KEY_SECRET', razorpaySecret);
  vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', webhookSecret);
  vi.stubEnv('RESEND_API_KEY', 're_test_key');
  vi.stubEnv('EMAIL_FROM', 'Mark & Cruze <tickets@markandcruze.test>');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://markandcruze.test');

  client.rpc.mockImplementation((fn: string, params?: Record<string, unknown>) => {
    const res = rpcMock(fn, params);
    return {
      single: async () => res,
      maybeSingle: async () => res,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(res).then(resolve),
    };
  });

  client.from.mockImplementation((table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => selectMaybeSingle(table),
      }),
    }),
    update: (fields: object) => ({
      eq: () => ({
        in: async () => updateEqMock(table, fields),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(updateEqMock(table, fields)).then(resolve),
      }),
    }),
  }));

  updateEqMock.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('webhook verification & reconciliation', () => {
  test('validates webhook raw body signature', () => {
    const body = '{"event":"payment.captured"}';
    const sig = signWebhook(body);
    expect(validWebhookSignature(body, sig, webhookSecret)).toBe(true);
    expect(validWebhookSignature(body + ' ', sig, webhookSecret)).toBe(false);
    expect(validWebhookSignature(body, 'invalid', webhookSecret)).toBe(false);
  });

  test('rejects requests with an invalid webhook signature', async () => {
    const response = await webhook(webhookRequest({ event: 'payment.captured' }, '0'.repeat(64)));
    expect(response.status).toBe(400);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  test('confirms payment.captured and sends confirmation email idempotently', async () => {
    const bookingRow = {
      id: bookingId,
      event_id: eventId,
      name: 'Arun Anand',
      email: 'arun@example.com',
      slots: 2,
      amount: 998,
      amount_per_slot: 499,
      booking_ref: 'MC-ABC1234567',
      public_token: publicToken,
      status: 'paid',
      confirmation_sent_at: null,
    };
    rpcMock.mockImplementation((fn: string) => {
      if (fn === 'confirm_event_booking_by_order') return { data: { id: bookingId, public_token: publicToken } };
      if (fn === 'claim_booking_confirmation_email') return { data: bookingRow };
      return { data: null };
    });
    selectMaybeSingle.mockResolvedValue({
      data: {
        name: 'Chennai Marathon',
        event_date: '2027-02-01T06:00:00+05:30',
        venue_name: 'Marina Beach',
        address: 'Chennai',
        gates_open: 'Gates open at 5 AM',
      },
    });
    network.mockResolvedValueOnce(Response.json({ id: 'email_123' }));

    const response = await webhook(webhookRequest({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: 'pay_1', order_id: 'order_1', amount: 99800, currency: 'INR', status: 'captured', captured: true },
        },
      },
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reconciled: 'confirmed' });
    expect(network).toHaveBeenCalledTimes(1);
    const [url, init] = network.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers['Idempotency-Key']).toBe(`booking-confirm-${bookingId}`);
    expect(rpcMock).toHaveBeenCalledWith('complete_booking_confirmation_email', expect.objectContaining({
      p_booking_id: bookingId,
      p_email_id: 'email_123',
    }));
  });

  test('initiates an automatic Razorpay refund on late_payment_capacity', async () => {
    rpcMock.mockImplementation((fn: string) => {
      if (fn === 'confirm_event_booking_by_order') return { error: { code: 'P0001', message: 'late_payment_capacity' } };
      return { data: null };
    });
    selectMaybeSingle.mockResolvedValue({
      data: {
        id: bookingId,
        public_token: publicToken,
        name: 'Arun Anand',
        email: 'arun@example.com',
        amount: 500,
        booking_ref: 'MC-LATE123',
        status: 'expired',
        razorpay_refund_id: null,
      },
    });
    network
      .mockResolvedValueOnce(Response.json({ id: 'rfnd_1', payment_id: 'pay_late', amount: 50000, currency: 'INR', status: 'processed' }))
      .mockResolvedValueOnce(Response.json({ id: 'email_refund_1' }));

    const response = await webhook(webhookRequest({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: { id: 'pay_late', order_id: 'order_late', amount: 50000, currency: 'INR', status: 'captured', captured: true },
        },
      },
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reconciled: 'refund_handled' });
    expect(network.mock.calls[0][0]).toBe('https://api.razorpay.com/v1/payments/pay_late/refund');
    expect(updateEqMock).toHaveBeenCalledWith('bookings', expect.objectContaining({
      status: 'refunded',
      razorpay_refund_id: 'rfnd_1',
    }));
  });
});

describe('confirmation email claims and retries', () => {
  test('releases claim on Resend failure and uses unique key on force resend', async () => {
    const bookingRow = {
      id: bookingId,
      event_id: eventId,
      name: 'Arun Anand',
      email: 'arun@example.com',
      slots: 1,
      amount: 0,
      amount_per_slot: 0,
      booking_ref: 'MC-FREE123',
      public_token: publicToken,
      status: 'paid',
      confirmation_sent_at: null,
    };
    rpcMock.mockImplementation((fn: string) => {
      if (fn === 'claim_booking_confirmation_email') return { data: bookingRow };
      return { data: null };
    });
    selectMaybeSingle.mockResolvedValue({
      data: { name: 'Free Run', event_date: '2027-02-01T06:00:00Z', venue_name: 'Park', address: 'Chennai', gates_open: null },
    });
    network.mockResolvedValueOnce(new Response('Resend down', { status: 500 }));

    const failed = await sendBookingConfirmationEmail({ bookingId });
    expect(failed.sent).toBe(false);
    expect(rpcMock).toHaveBeenCalledWith('fail_booking_confirmation_email', expect.objectContaining({
      p_booking_id: bookingId,
    }));

    network.mockResolvedValueOnce(Response.json({ id: 'email_resend_1' }));
    const resent = await sendBookingConfirmationEmail({ bookingId, force: true });
    expect(resent.sent).toBe(true);
    expect(network.mock.calls[1][1].headers['Idempotency-Key']).toMatch(new RegExp(`^booking-resend-${bookingId}-`));
  });
});
