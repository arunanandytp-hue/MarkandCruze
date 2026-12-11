import { privilegedDataClient, publicDataClient } from './supabase/data';
import { eventDetailsDefaults, type EventDetails } from './event-details';
import type { EventCardData } from './events';

export type EventRecord = Omit<EventCardData, 'slots_left'> & EventDetails & {
  address: string;
  lat: number;
  lng: number;
  description: string;
  total_slots: number | null;
  updated_at?: string;
};

export type EventWithSlotsRecord = EventRecord & { slots_left: number | null };

type EventRow = Omit<EventRecord, keyof EventDetails> & Partial<EventDetails>;
type EventWithSlotsRow = EventRow & { slots_left: number | string | null };

export function mapEvent(row: EventRow): EventRecord {
  return { ...row, ...eventDetailsDefaults(row) };
}

export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function listEvents() {
  const client = publicDataClient();
  if (!client) return { data: null, error: null };
  const { data, error } = await client.from('events').select('*').order('event_date').returns<EventRow[]>();
  return { data: data?.map(mapEvent) ?? null, error };
}

export async function listEventsWithSlots(): Promise<{ data: EventWithSlotsRecord[] | null; error: unknown }> {
  const adminClient = privilegedDataClient();
  if (adminClient) {
    const { data, error } = await adminClient.rpc('list_events_with_slots').returns<EventWithSlotsRow[]>();
    if (!error && Array.isArray(data)) {
      return {
        data: data.map((row) => ({
          ...mapEvent(row),
          slots_left: row.slots_left === null ? null : Number(row.slots_left),
        })),
        error: null,
      };
    }
    if (error && error.code !== 'PGRST202' && error.code !== '42883') {
      return { data: null, error };
    }
  }

  const { data, error } = await listEvents();
  return {
    data: data?.map((event) => ({ ...event, slots_left: event.total_slots === 0 ? 0 : null })) ?? null,
    error,
  };
}

export async function findEvent(id: string) {
  const client = publicDataClient();
  if (!client || !uuidPattern.test(id)) return null;
  const { data, error } = await client.from('events').select('*').eq('id', id).maybeSingle<EventRow>();
  if (error) throw new Error('Could not load event');
  return data && mapEvent(data);
}
