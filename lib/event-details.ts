export const categories = {
  'sports-marathons': { title: 'Sports & Marathons', filter: 'Sports & Marathons' },
  'fitness-gym': { title: 'Fitness & Gym Events', filter: 'Fitness & Gym' },
  corporate: { title: 'Corporate Events', filter: 'Corporate' },
  'lifestyle-entertainment': { title: 'Lifestyle & Entertainment', filter: 'Lifestyle' },
};

export type Category = keyof typeof categories;

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && Object.hasOwn(categories, value);
}

export const facilities = {
  parking: { icon: '🅿️', label: 'Free parking' },
  food: { icon: '🍴', label: 'Food and drinks available' },
  wheelchair: { icon: '♿', label: 'Wheelchair accessible' },
  medical: { icon: '➕', label: 'Medical support / first aid' },
  water: { icon: '💧', label: 'Drinking water' },
  restrooms: { icon: '🚻', label: 'Restrooms' },
  cloakroom: { icon: '🧥', label: 'Cloakroom' },
  seating: { icon: '🪑', label: 'Seating available' },
};

export type Facility = keyof typeof facilities;

export function isFacility(value: unknown): value is Facility {
  return typeof value === 'string' && Object.hasOwn(facilities, value);
}

export const highlightIcons = ['⭐', '🏆', '🎵', '🎤', '⚡', '🎉'] as const;

export type Highlight = { icon: string; title: string; text: string };
export type Performer = { name: string; role: string; bio: string; photo: string | null };

export type EventDetails = {
  category: Category | null;
  cover_image: string | null;
  gates_open: string | null;
  highlights: Highlight[];
  performers: Performer[];
  facilities: Facility[];
  facilities_note: string | null;
  things_to_know: string[];
  terms: string;
};

export function eventDetailsDefaults(event: Partial<EventDetails>): EventDetails {
  return {
    category: isCategory(event.category) ? event.category : null,
    cover_image: event.cover_image ?? null,
    gates_open: event.gates_open ?? null,
    highlights: event.highlights ?? [],
    performers: event.performers ?? [],
    facilities: (event.facilities ?? []).filter(isFacility),
    facilities_note: event.facilities_note ?? null,
    things_to_know: event.things_to_know ?? [],
    terms: event.terms ?? '',
  };
}

export function eventCover(event: { cover_image?: string | null; images: string[] }) {
  return event.cover_image?.trim() || event.images[0] || null;
}
