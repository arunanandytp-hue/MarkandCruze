import { expect, test } from 'vitest';
import { googleMapsDirectionsUrl, googleMapsSearchUrl } from '../lib/maps';

test('builds Google Maps links using latitude followed by longitude', () => {
  expect(googleMapsSearchUrl(13.08, 80.27)).toBe('https://www.google.com/maps/search/?api=1&query=13.08,80.27');
  expect(googleMapsDirectionsUrl(0, -73.98)).toBe('https://www.google.com/maps/dir/?api=1&destination=0,-73.98');
});
