import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { checkInTicketAction, saveEvent } from '../app/admin/events/actions';
import { GET as healthCheck } from '../app/api/health/route';
import { buildTicketQrPayload } from '../lib/tickets';

const { rpcMock, selectMaybeSingle, eventMaybeSingle } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  selectMaybeSingle: vi.fn(),
  eventMaybeSingle: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../lib/require-admin', () => ({ requireAdmin: vi.fn() }));
vi.mock('../lib/event-data', async () => {
  const actual = await vi.importActual<typeof import('../lib/event-data')>('../lib/event-data');
  return {
    ...actual,
    findEvent: () => eventMaybeSingle(),
  };
});
vi.mock('../lib/supabase/data', () => ({
  privilegedDataClient: () => ({
    rpc: (name: string, params: unknown) => ({
      single: async () => rpcMock(name, params),
    }),
    from: () => ({
      select: () => ({
        eq: () => ({
          ilike: () => ({ maybeSingle: selectMaybeSingle }),
        }),
      }),
    }),
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}` },
        }),
      }),
    },
  }),
}));

const eventId = '11111111-1111-1111-1111-111111111111';
const publicToken = '22222222-2222-2222-2222-222222222222';

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('TICKET_SIGNING_SECRET', 'admin-ops-secret');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('admin optimistic locking and ticket check-in', () => {
  test('rejects stale expected_updated_at on saveEvent edit', async () => {
    eventMaybeSingle.mockResolvedValue({
      id: eventId,
      name: 'Old Name',
      event_date: '2028-01-02T06:30:00Z',
      venue_name: 'Track',
      address: 'Chennai',
      lat: 13,
      lng: 80,
      description: '',
      price: 500,
      total_slots: 50,
      images: [],
      category: 'sports-marathons',
      cover_image: null,
      gates_open: null,
      highlights: [],
      performers: [],
      facilities: [],
      facilities_note: null,
      things_to_know: [],
      terms: '',
      updated_at: '2028-01-01T10:00:00Z',
    });

    const form = new FormData();
    form.set('expected_updated_at', '2028-01-01T09:00:00Z');
    form.set('name', 'Updated Name');
    form.set('venue_name', 'Track');
    form.set('address', 'Chennai');
    form.set('event_date', '2028-01-02T12:00');
    form.set('lat', '13');
    form.set('lng', '80');
    form.set('price', '500');
    form.set('category', 'sports-marathons');

    await expect(saveEvent(eventId, null, form)).resolves.toEqual({
      error: 'This event changed while you were editing. Reload and try again.',
    });
  });

  test('verifies signed QR ticket payload and checks in per-slot via RPC', async () => {
    const built = buildTicketQrPayload({
      bookingRef: 'MC-CHECKIN1',
      publicToken,
      slotIndex: 0,
      totalSlots: 2,
      attendeeName: 'Arun Anand',
      eventName: 'Event',
      when: '1 Feb',
      venueName: 'Track',
    });

    selectMaybeSingle.mockResolvedValue({
      data: { name: 'Arun Anand', public_token: publicToken, status: 'paid', slots: 2, checked_in_slots: 0 },
    });
    rpcMock.mockResolvedValue({
      data: { name: 'Arun Anand', booking_ref: 'MC-CHECKIN1', slots: 2, checked_in_slots: 1 },
    });

    const form = new FormData();
    form.set('ticket_code', built.payload);
    form.set('count', '1');

    const result = await checkInTicketAction(eventId, null, form);
    expect(result).toMatchObject({
      ok: true,
      bookingRef: 'MC-CHECKIN1',
      checkedInSlots: 1,
      totalSlots: 2,
    });
    expect(rpcMock).toHaveBeenCalledWith('check_in_booking_ticket', {
      p_event_id: eventId,
      p_booking_ref: 'MC-CHECKIN1',
      p_count: 1,
      p_slot_number: 1,
    });
  });

  test('rejects duplicate QR scan with named already-checked-in error', async () => {
    const built = buildTicketQrPayload({
      bookingRef: 'MC-CHECKIN1',
      publicToken,
      slotIndex: 0,
      totalSlots: 2,
      attendeeName: 'Arun Anand',
      eventName: 'Event',
      when: '1 Feb',
      venueName: 'Track',
    });

    // Case 1: same slot QR scanned again even while slot 2 hasn't arrived
    selectMaybeSingle.mockResolvedValueOnce({
      data: { name: 'Arun Anand', public_token: publicToken, status: 'paid', slots: 2, checked_in_slots: 1 },
    });
    rpcMock.mockResolvedValueOnce({ error: { code: 'P0001', message: 'already_checked_in' } });

    const form = new FormData();
    form.set('ticket_code', built.payload);
    form.set('count', '1');

    const duplicateSlotResult = await checkInTicketAction(eventId, null, form);
    expect(duplicateSlotResult).toEqual({
      ok: false,
      message: 'Rejected "Arun Anand" already checked in.',
    });

    // Case 2: all slots already checked in
    selectMaybeSingle.mockResolvedValueOnce({
      data: { name: 'Arun Anand', public_token: publicToken, status: 'paid', slots: 1, checked_in_slots: 1 },
    });
    const fullResult = await checkInTicketAction(eventId, null, form);
    expect(fullResult).toEqual({
      ok: false,
      message: 'Rejected "Arun Anand" already checked in.',
    });
  });

  test('rejects tampered QR signature before calling check-in RPC', async () => {
    selectMaybeSingle.mockResolvedValue({
      data: { name: 'Arun Anand', public_token: publicToken, status: 'paid', slots: 2, checked_in_slots: 0 },
    });
    const form = new FormData();
    form.set('ticket_code', 'Verify: MC-CHECKIN1|1|0000000000000000');
    form.set('count', '1');

    const result = await checkInTicketAction(eventId, null, form);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Invalid or tampered');
    expect(rpcMock).not.toHaveBeenCalled();
  });
});

describe('health endpoint', () => {
  test('reports subsystem configuration status without leaking secrets', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    const response = await healthCheck();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      ok: true,
      checks: {
        supabase: true,
        payments: false,
        webhook: false,
        email: false,
      },
    });
  });
});
