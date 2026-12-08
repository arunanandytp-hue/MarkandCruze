import { isCategory, type Category } from './event-details';

export type EventCardData = {
  id: string;
  name: string;
  event_date: string;
  venue_name: string;
  price: number;
  images: string[];
  category?: Category | null;
  cover_image?: string | null;
  slots_left: number | null;
};

const indianDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });

export const eventDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

export const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function upcomingEvents<T extends EventCardData>(events: T[], now = new Date(), category?: string) {
  const today = indianDate.format(now);
  return events
    .filter((event) => indianDate.format(new Date(event.event_date)) >= today
      && (!isCategory(category) || event.category === category))
    .sort((first, second) => Date.parse(first.event_date) - Date.parse(second.event_date));
}
