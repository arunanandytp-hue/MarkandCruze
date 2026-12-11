import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { POST as createOrder } from '../app/api/razorpay/create-order/route';
import { POST as verify } from '../app/api/razorpay/verify/route';
import { buildTicketQrPayload, parseTicketInput, verifyTicketSignature } from '../lib/tickets';

const { client, rpcHandler, readBooking, updateBooking } = vi.hoisted(() => ({
  client: { rpc: vi.fn(), from: vi.fn() },
  rpcHandler: vi.fn(),
  readBooking: vi.fn(),
  updateBooking: vi.fn(),
}));

vi.mock('../lib/supabase/data', () => ({ privilegedDataClient: () => client }));

const network = vi.fn();
const token = '11111111-1111-1111-1111-111111111111';
const secret = 'mock-secret';

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', network);
  vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'mock-key');
  vi.stubEnv('RAZORPAY_KEY_SECRET', secret);
  vi.stubEnv('TICKET_SIGNING_SECRET', 'test-ticket-secret');

  client.rpc.mockImplementation((name: string, params?: Record<string, unknown>) => {
    const res = rpcHandler(name, params);
    return {
      single: async () => res,
      maybeSingle: async () => res,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(res).then(resolve),
    };
  });

  client.from.mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle: readBooking }) }),
    update: (fields: object) => ({
      eq: () => ({
        eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'id' } }) }) }),
        in: async () => updateBooking(fields),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(updateBooking(fields)).then(resolve),
      }),
    }),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('signed QR tickets', () => {
  test('builds, parses, and verifies HMAC-signed ticket payloads', () => {
    const built = buildTicketQrPayload({
      bookingRef: 'MC-12345ABCDE',
      publicToken: token,
      slotIndex: 1,
      totalSlots: 3,
      attendeeName: 'Arun Anand',
      eventName: 'Sunrise Run',
      when: '1 Feb 2027, 6:00 AM IST',
      venueName: 'Marina Beach',
    });

    const parsed = parseTicketInput(built.payload);
    expect(parsed).toEqual({
      bookingRef: 'MC-12345ABCDE',
      slotNumber: 2,
      signature: built.sig,
    });
    expect(verifyTicketSignature('MC-12345ABCDE', token, 2, built.sig)).toBe(true);
    expect(verifyTicketSignature('MC-12345ABCDE', token, 1, built.sig)).toBe(false);
    expect(verifyTicketSignature('MC-12345ABCDE', token, 2, '0'.repeat(16))).toBe(false);
  });

  test('parses plain booking references as fallback', () => {
    expect(parseTicketInput('mc-ab12cd34ef')).toEqual({ bookingRef: 'MC-AB12CD34EF' });
    expect(parseTicketInput('MC-AB12CD34EF-03')).toEqual({ bookingRef: 'MC-AB12CD34EF', slotNumber: 3 });
    expect(parseTicketInput('invalid')).toBeNull();
  });
});

describe('create-order abuse protection & verify late-capture refund', () => {
  const validBody = { eventId: token, name: 'Arun Anand', email: 'arun@example.com', phone: '9876543210', slots: 2 };

  test('blocks honeypot submissions without hitting database', async () => {
    const response = await createOrder(new Request('http://localhost/api/razorpay/create-order', {
      method: 'POST',
      body: JSON.stringify({ ...validBody, company: 'Bot Corp' }),
    }));
    expect(response.status).toBe(400);
    expect(rpcHandler).not.toHaveBeenCalled();
  });

  test('returns 429 when rate limit RPC rejects the request', async () => {
    rpcHandler.mockImplementation((name: string) => {
      if (name === 'check_booking_rate_limit') return { data: false, error: null };
      return { data: null };
    });

    const response = await createOrder(new Request('http://localhost/api/razorpay/create-order', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.9' },
      body: JSON.stringify(validBody),
    }));
    expect(response.status).toBe(429);
    expect(rpcHandler).not.toHaveBeenCalledWith('reserve_event_booking', expect.anything());
  });

  test('triggers automatic refund when verify encounters late_payment_capacity', async () => {
    const signature = createHmac('sha256', secret).update('order_abc|pay_abc').digest('hex');
    readBooking
      .mockResolvedValueOnce({ data: { id: 'b1', amount: 500, status: 'pending', razorpay_order_id: 'order_abc', razorpay_payment_id: null } })
      .mockResolvedValueOnce({ data: { id: 'b1', name: 'Arun', email: 'arun@example.com', amount: 500, booking_ref: 'MC-1', status: 'pending', razorpay_refund_id: null } });

    rpcHandler.mockImplementation((name: string) => {
      if (name === 'confirm_event_booking') return { error: { code: 'P0001', message: 'late_payment_capacity' } };
      return { data: null };
    });
    network
      .mockResolvedValueOnce(Response.json({ id: 'pay_abc', order_id: 'order_abc', amount: 50000, currency: 'INR', status: 'captured', captured: true }))
      .mockResolvedValueOnce(Response.json({ id: 'rfnd_auto', payment_id: 'pay_abc', amount: 50000, currency: 'INR', status: 'processed' }));

    const response = await verify(new Request('http://localhost/api/razorpay/verify', {
      method: 'POST',
      body: JSON.stringify({
        razorpay_order_id: 'order_abc',
        razorpay_payment_id: 'pay_abc',
        razorpay_signature: signature,
        bookingToken: token,
      }),
    }));

    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain('full refund has been initiated');
    expect(network.mock.calls[1][0]).toBe('https://api.razorpay.com/v1/payments/pay_abc/refund');
    expect(updateBooking).toHaveBeenCalledWith(expect.objectContaining({ status: 'refunded', razorpay_refund_id: 'rfnd_auto' }));
  });
});
