import { describe, expect, test } from 'vitest';
import { mapEvent } from '../lib/event-data';
import { eventCover } from '../lib/event-details';
import { validateEventDetails, validateUploadRequests } from '../lib/event-validation';
import { upcomingEvents } from '../lib/events';

const eventId = '11111111-1111-1111-1111-111111111111';
const prefix = `https://example.supabase.co/storage/v1/object/public/event-images/${eventId}/`;
const storage = { eventId, prefix };

function eventForm() {
  const form = new FormData();
  form.set('category', 'corporate');
  return form;
}

describe('event details validation', () => {
  test('accepts ten ordered gallery photos and rejects eleven', () => {
    const form = eventForm();
    const images = Array.from({ length: 10 }, (_, index) => `${prefix}gallery/image-${index}.jpg`);
    const current = { images, cover_image: null, performers: [] };
    const ordered = [...images].reverse();
    ordered.forEach((image) => form.append('gallery', image));
    expect(validateEventDetails(form, storage, current)).toMatchObject({ images: ordered });
    form.append('gallery', images[0]);
    expect(() => validateEventDetails(form, storage, current)).toThrow('10 gallery photos');
  });

  test.each([
    ['highlight_icon', 4, '3 highlights'],
    ['performer_name', 11, '10 performers'],
    ['things_to_know', 11, '10 things to know'],
  ] as const)('rejects excess %s entries', (name, count, error) => {
    const form = eventForm();
    for (let i = 0; i < count; i++) form.append(name, 'Entry');
    expect(() => validateEventDetails(form, storage)).toThrow(error);
  });

  test.each([
    ['category', 'other', 'valid event category'],
    ['facilities', 'valet', 'preset list'],
    ['gates_open', 'a'.repeat(61), '60 characters'],
    ['facilities_note', 'a'.repeat(201), '200 characters'],
    ['terms', 'a'.repeat(3001), '3000 characters'],
    ['things_to_know', 'a'.repeat(121), '120 characters'],
  ])('rejects invalid %s', (name, value, error) => {
    const form = eventForm();
    form.set(name, value);
    expect(() => validateEventDetails(form, storage)).toThrow(error);
  });

  test('validates highlight and performer text independently', () => {
    const form = eventForm();
    form.set('highlight_icon', '⭐');
    form.set('highlight_title', 'a'.repeat(41));
    form.set('highlight_text', 'Text');
    expect(() => validateEventDetails(form, storage)).toThrow('Highlight title');
    form.set('highlight_title', 'Title');
    form.set('performer_name', 'Coach');
    form.set('performer_role', 'a'.repeat(61));
    form.set('performer_bio', '');
    form.set('performer_photo', '');
    expect(() => validateEventDetails(form, storage)).toThrow('Performer role');
  });

  test('rejects File objects in the save payload', () => {
    const form = eventForm();
    form.set('cover_image', new File(['image'], 'image.jpg', { type: 'image/jpeg' }));
    expect(() => validateEventDetails(form, storage)).toThrow('Invalid image');
  });

  test.each([
    prefix.replace('event-images', 'another-bucket') + 'cover/image.jpg',
    prefix.replace(eventId, '22222222-2222-2222-2222-222222222222') + 'cover/image.jpg',
    prefix.replace('example.supabase.co', 'wrong.example') + 'cover/image.jpg',
    prefix + 'cover/../image.jpg',
    prefix + 'gallery/image.jpg',
  ])('rejects a cover outside its event cover folder: %s', (url) => {
    const form = eventForm();
    form.set('cover_image', url);
    expect(() => validateEventDetails(form, storage)).toThrow('Invalid image');
  });

  test('accepts our event image URLs and existing flat gallery paths', () => {
    const form = eventForm();
    const cover = prefix + 'cover/cover.jpg';
    const older = prefix + 'legacy.jpg';
    const gallery = prefix + 'gallery/photo.webp';
    form.set('cover_image', cover);
    form.append('gallery', older);
    form.append('gallery', gallery);
    expect(validateEventDetails(form, storage, { images: [older], cover_image: null, performers: [] }))
      .toMatchObject({ cover_image: cover, images: [older, gallery] });
  });

  test('accepts a save without images', () => {
    expect(validateEventDetails(eventForm(), storage)).toMatchObject({ cover_image: null, images: [], performers: [] });
  });
});

describe('signed event upload requests', () => {
  const image = { folder: 'gallery', type: 'image/jpeg', size: 1024 };
  test('accepts valid metadata and determines the extension', () => {
    expect(validateUploadRequests([image])).toEqual([{ folder: 'gallery', extension: 'jpg' }]);
  });
  test.each([
    [{ ...image, type: 'text/plain' }],
    [{ ...image, size: 5 * 1024 * 1024 + 1 }],
    [{ ...image, folder: '../gallery' }],
  ])('rejects invalid upload metadata: %o', (request) => {
    expect(() => validateUploadRequests([request])).toThrow();
  });
  test.each([['gallery', 11], ['cover', 2], ['performers', 11]])('rejects too many %s images', (folder, count) => {
    expect(() => validateUploadRequests(Array.from({ length: Number(count) }, () => ({ ...image, folder })))).toThrow('allows up to');
  });
});

test('category filters preserve the upcoming date window and chronological order', () => {
  const base = { name: 'Event', venue_name: 'Venue', price: 0, images: [], slots_left: null };
  const events = [
    { ...base, id: 'later', event_date: '2027-01-03T00:00:00+05:30', category: 'corporate' as const },
    { ...base, id: 'past', event_date: '2026-12-31T23:59:00+05:30', category: 'corporate' as const },
    { ...base, id: 'sport', event_date: '2027-01-02T00:00:00+05:30', category: 'sports-marathons' as const },
    { ...base, id: 'today', event_date: '2027-01-01T00:00:00+05:30', category: 'corporate' as const },
    { ...base, id: 'old-record', event_date: '2027-01-04T00:00:00+05:30' },
  ];
  const now = new Date('2027-01-01T15:00:00+05:30');
  expect(upcomingEvents(events, now, 'corporate').map(({ id }) => id)).toEqual(['today', 'later']);
  expect(upcomingEvents(events, now).map(({ id }) => id)).toEqual(['today', 'sport', 'later', 'old-record']);
  expect(upcomingEvents(events, now, 'all')).toEqual(upcomingEvents(events, now));
});

test('uses a cover, otherwise the first gallery image, otherwise the placeholder signal', () => {
  expect(eventCover({ cover_image: 'cover.jpg', images: ['first.jpg', 'second.jpg'] })).toBe('cover.jpg');
  expect(eventCover({ cover_image: '', images: ['first.jpg', 'second.jpg'] })).toBe('first.jpg');
  expect(eventCover({ images: [] })).toBeNull();
});

test('maps a legacy row to safe defaults for the event template', () => {
  const legacy = {
    id: 'legacy', name: 'Legacy event', images: ['old-photo.jpg'], event_date: '2027-01-01T12:00:00Z',
    venue_name: 'Venue', address: 'Chennai', lat: 13, lng: 80, description: '', price: 0, total_slots: null,
  };
  const record = mapEvent(legacy);
  expect(record).toEqual({
    ...legacy, category: null, cover_image: null, gates_open: null, highlights: [],
    performers: [], facilities: [], facilities_note: null, things_to_know: [], terms: '',
  });
  expect(eventCover(record)).toBe('old-photo.jpg');
});
