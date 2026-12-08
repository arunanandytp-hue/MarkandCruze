import { expect, test } from 'vitest';
import { upcomingEvents } from '../lib/events';

test('hides past dates and sorts events from today onward in India', () => {
  const event = (id: string, event_date: string) => ({
    id, event_date, name: id, venue_name: 'Chennai', price: 0, images: [], slots_left: null,
  });
  const result = upcomingEvents([
    event('tomorrow', '2027-01-02T00:00:00+05:30'),
    event('yesterday', '2026-12-31T23:59:00+05:30'),
    event('today', '2027-01-01T00:00:00+05:30'),
  ], new Date('2027-01-01T15:00:00+05:30'));
  expect(result.map(({ id }) => id)).toEqual(['today', 'tomorrow']);
});
