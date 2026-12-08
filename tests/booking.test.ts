import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { POST as createOrder } from '../app/api/razorpay/create-order/route';
import { POST as verify } from '../app/api/razorpay/verify/route';
import { isBookingOpen, validateBookingInput } from '../lib/booking';
import { validPaymentSignature } from '../lib/razorpay';

const { client, reserve, confirm, readBooking, saveOrder, flagFailed } = vi.hoisted(() => ({
  client: { rpc: vi.fn(), from: vi.fn() },
  reserve: vi.fn(), confirm: vi.fn(), readBooking: vi.fn(), saveOrder: vi.fn(), flagFailed: vi.fn(),
}));
vi.mock('../lib/supabase/data', () => ({ privilegedDataClient: () => client }));

const network = vi.fn();
const token = '11111111-1111-1111-1111-111111111111';
const secret = 'mock-secret';
const checkout = { razorpay_order_id: 'order_abc', razorpay_payment_id: 'pay_abc', bookingToken: token,
  razorpay_signature: createHmac('sha256', secret).update('order_abc|pay_abc').digest('hex') };
const input = { eventId: token, name: 'Arun Anand', email: 'arun@example.com', phone: '+91 9876543210', slots: 3 };
const held = { id: 'id', amount: 499 * input.slots, public_token: token, booking_ref: 'MC-REF', created_at: '2027-01-01T00:00:00Z' };
const payment = { id: 'pay_abc', order_id: 'order_abc', amount: held.amount * 100, currency: 'INR', status: 'captured', captured: true };
const pending = { amount: held.amount, status: 'pending', razorpay_order_id: 'order_abc', razorpay_payment_id: null };
const post = (body: object) => new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', network);
  vi.stubEnv('NEXT_PUBLIC_RAZORPAY_KEY_ID', 'mock-key');
  vi.stubEnv('RAZORPAY_KEY_SECRET', secret);
  client.rpc.mockImplementation((name) => ({ single: name === 'reserve_event_booking' ? reserve : confirm }));
  client.from.mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle: readBooking }) }),
    update: (fields: object) => ({ eq: () => ({ eq: () => 'status' in fields
      ? flagFailed(fields) : { select: () => ({ maybeSingle: saveOrder }) } }) }),
  });
  reserve.mockResolvedValue({ data: held });
  saveOrder.mockResolvedValue({ data: { id: held.id } });
  readBooking.mockResolvedValue({ data: pending });
  confirm.mockResolvedValue({ data: { public_token: token } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('booking rules', () => {
  test('closes precisely 24 hours before the event', () => {
    const event = '2027-01-02T12:00:00Z';
    expect(isBookingOpen(event, new Date('2026-12-30T12:00:00Z'))).toBe(true);
    expect(isBookingOpen(event, new Date('2027-01-01T11:59:59.999Z'))).toBe(true);
    expect(isBookingOpen(event, new Date('2027-01-01T12:00:00Z'))).toBe(false);
    expect(isBookingOpen(event, new Date('2027-01-01T12:00:01Z'))).toBe(false);
    expect(isBookingOpen(event, new Date('2027-01-03T00:00:00Z'))).toBe(false);
  });

  test.each([{ name: 'A' }, { name: 'a'.repeat(81) }, { email: 'invalid' }, { phone: '1234567890' },
    { slots: 0 }, { slots: 11 }, { slots: 1.5 }, { slots: '3' }])('rejects invalid input %o', (changes) => {
    expect(validateBookingInput({ ...input, ...changes })).toHaveProperty('error');
  });

  test('accepts 1 and 10 slots and normalizes the phone', () => {
    expect(validateBookingInput({ ...input, slots: 1 }).data?.phone).toBe('+919876543210');
    expect(validateBookingInput({ ...input, phone: '9876543210', slots: 10 }).data?.slots).toBe(10);
  });

  test('checks signatures in constant time for valid-length signatures', () => {
    expect(validPaymentSignature('order_abc', 'pay_abc', checkout.razorpay_signature, secret)).toBe(true);
    expect(validPaymentSignature('order_abc', 'pay_changed', checkout.razorpay_signature, secret)).toBe(false);
    expect(validPaymentSignature('order_abc', 'pay_abc', 'malformed', secret)).toBe(false);
  });
});

describe('create order', () => {
  test('charges the database amount in paise and ignores tampered client amount and price', async () => {
    network.mockResolvedValue(Response.json({ id: 'order_abc', amount: held.amount * 100, currency: 'INR' }));
    const response = await createOrder(post({ ...input, amount: 1, price: 1 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ amount: 149700, currency: 'INR', orderId: 'order_abc' });
    expect(client.rpc).toHaveBeenCalledWith('reserve_event_booking', {
      p_event_id: token, p_name: input.name, p_email: input.email, p_phone: '+919876543210',
      p_slots: 3, p_cutoff_hours: 24, p_payments_configured: true,
    });
    expect(JSON.parse(network.mock.calls[0][1].body)).toMatchObject({ amount: 149700, receipt: 'MC-REF' });
  });

  test('returns a free reservation without contacting Razorpay', async () => {
    vi.stubEnv('RAZORPAY_KEY_SECRET', '');
    reserve.mockResolvedValueOnce({ data: { ...held, amount: 0 } });
    expect(await (await createOrder(post(input))).json()).toEqual({ public_token: token });
    expect(network).not.toHaveBeenCalled();
  });

  test.each([
    ['insufficient_slots', 409], ['booking_closed', 409], ['payments_unconfigured', 503],
  ])('surfaces %s from the reservation RPC', async (message, status) => {
    reserve.mockResolvedValueOnce({ error: { code: 'P0001', message } });
    expect((await createOrder(post(input))).status).toBe(status);
    expect(network).not.toHaveBeenCalled();
  });

  test('identifies a missing reservation RPC before calling Razorpay', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      reserve.mockResolvedValueOnce({ error: { code: 'PGRST202', message: 'Could not find the function' } });
      const response = await createOrder(post(input));
      expect(response.status).toBe(503);
      expect((await response.json()).error).toContain('booking database setup is incomplete');
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/Booking reservation RPC failed \[.+\] code=PGRST202/));
      expect(network).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  test('honors last-slot and sold-out results from the capacity RPC', async () => {
    const now = Date.parse('2027-01-01T00:00:00Z');
    const capacity = 5;
    const reservations = [
      { slots: 3, status: 'paid', createdAt: now - 60 * 60_000 },
      { slots: 1, status: 'pending', createdAt: now - 14 * 60_000 },
      { slots: 2, status: 'pending', createdAt: now - 16 * 60_000 },
      { slots: 1, status: 'failed', createdAt: now },
    ];
    // The fake RPC models the database contract. These requests never execute SQL.
    client.rpc.mockImplementation((_name, { p_slots: slots }) => ({
      single: async () => {
        const used = reservations.reduce((sum, row) => sum + (row.status === 'paid'
          || (row.status === 'pending' && row.createdAt > now - 15 * 60_000) ? row.slots : 0), 0);
        if (used + slots > capacity) return { error: { code: 'P0001', message: 'insufficient_slots' } };
        reservations.push({ slots, status: 'paid', createdAt: now });
        return { data: { ...held, amount: 0 } };
      },
    }));
    expect((await createOrder(post({ ...input, slots: 2 }))).status).toBe(409);
    expect(await (await createOrder(post({ ...input, slots: 1 }))).json()).toEqual({ public_token: token });
    expect((await createOrder(post({ ...input, slots: 1 }))).status).toBe(409);
    expect(network).not.toHaveBeenCalled();
  });

  test('releases a pending hold on a provider error', async () => {
    network.mockResolvedValueOnce(new Response(null, { status: 502 }));
    expect((await createOrder(post(input))).status).toBe(502);
    expect(flagFailed).toHaveBeenCalledWith({ status: 'failed' });
  });
});

describe('verify payment', () => {
  test('rejects an amount mismatch before writing to Supabase', async () => {
    network.mockResolvedValueOnce(Response.json({ ...payment, amount: payment.amount - 1 }));
    expect((await verify(post(checkout))).status).toBe(409);
    expect(confirm).not.toHaveBeenCalled();
  });

  test('rejects an uncaptured payment', async () => {
    network.mockResolvedValueOnce(Response.json({ ...payment, captured: false, status: 'authorized' }));
    expect((await verify(post(checkout))).status).toBe(409);
    expect(confirm).not.toHaveBeenCalled();
  });

  test('confirms once and safely returns the same token on repeat verification', async () => {
    network.mockResolvedValueOnce(Response.json(payment));
    expect(await (await verify(post(checkout))).json()).toEqual({ public_token: token });
    readBooking.mockResolvedValueOnce({ data: { ...pending, status: 'paid', razorpay_payment_id: payment.id } });
    expect(await (await verify(post(checkout))).json()).toEqual({ public_token: token });
    expect(network).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  test('rejects a tampered signature even for an already confirmed booking', async () => {
    readBooking.mockResolvedValueOnce({ data: { ...pending, status: 'paid', razorpay_payment_id: payment.id } });
    expect((await verify(post({ ...checkout, razorpay_signature: '0'.repeat(64) }))).status).toBe(400);
    expect(network).not.toHaveBeenCalled();
  });
});
