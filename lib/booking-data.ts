import { privilegedDataClient } from './supabase/data';

export async function bookingAvailability(eventId: string): Promise<number | null> {
  const client = privilegedDataClient();
  if (!client) throw new Error('Booking storage is unavailable.');
  const { data, error } = await client.rpc('booking_slots_left', { p_event_id: eventId });
  if (error) throw error;
  return data === null ? null : Number(data);
}
