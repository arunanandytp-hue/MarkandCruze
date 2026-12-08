'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { findEvent, uuidPattern } from '../../../lib/event-data';
import { requireAdmin } from '../../../lib/require-admin';
import { privilegedDataClient } from '../../../lib/supabase/data';

import { eventImagePath, imageTypes, maxImageSize, validateEventDetails, validateUploadRequests } from '../../../lib/event-validation';
import type { EventDetails } from '../../../lib/event-details';

function readText(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function numberInRange(value: number, min: number, max: number) {
  return Number.isFinite(value) && value >= min && value <= max;
}

const saveError = 'Could not save the event. Please try again.';
const storageError = 'Supabase event storage is missing its server configuration.';

export async function signEventUploads(id: string | null, requests: unknown) {
  await requireAdmin();
  const client = privilegedDataClient();
  if (!client) return { error: storageError };
  if (id && !uuidPattern.test(id)) return { error: 'Invalid event.' };
  let files: ReturnType<typeof validateUploadRequests>;
  try {
    files = validateUploadRequests(requests);
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Check the selected images.' };
  }

  const eventId = id ?? crypto.randomUUID();
  const bucket = client.storage.from('event-images');
  try {
    const uploads = await Promise.all(files.map(async ({ folder, extension }) => {
      const path = `${eventId}/${folder}/${crypto.randomUUID()}.${extension}`;
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error) throw error;
      return { path, token: data.token, url: bucket.getPublicUrl(path).data.publicUrl };
    }));
    return { eventId, uploads };
  } catch (error) {
    console.error('Could not sign event image uploads', error);
    return { error: 'Could not prepare image uploads. Please try again.' };
  }
}

export async function saveEvent(id: string | null, uploadEventId: string | null, form: FormData) {
  await requireAdmin();
  const client = privilegedDataClient();
  if (!client) return { error: storageError };
  const eventId = id ?? uploadEventId ?? crypto.randomUUID();
  if (!uuidPattern.test(eventId) || (id && uploadEventId && id !== uploadEventId)) return { error: 'Invalid event.' };
  try {
    return await persistEvent(client, eventId, Boolean(id), form);
  } catch (error) {
    console.error('Could not save event', error);
    return { error: saveError };
  }
}

async function persistEvent(client: NonNullable<ReturnType<typeof privilegedDataClient>>, eventId: string, editing: boolean, form: FormData) {
  const current = editing ? await findEvent(eventId) : null;
  if (editing && !current) return { error: 'This event no longer exists.' };

  const name = readText(form, 'name');
  const venue_name = readText(form, 'venue_name');
  const address = readText(form, 'address');
  const description = readText(form, 'description');
  const localDate = readText(form, 'event_date');
  const date = new Date(localDate + '+05:30');
  const latText = readText(form, 'lat');
  const lngText = readText(form, 'lng');
  const lat = Number(latText);
  const lng = Number(lngText);
  const priceText = readText(form, 'price');
  const price = Number(priceText);
  const slotsText = readText(form, 'total_slots');
  const total_slots = slotsText ? Number(slotsText) : null;

  if (!name || name.length > 150 || !venue_name || venue_name.length > 150 || !address || address.length > 500 || description.length > 5000) {
    return { error: 'Check the event name, venue, address and description.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localDate) || !Number.isFinite(date.getTime())
    || new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 16) !== localDate) return { error: 'Enter a valid event date and time.' };
  if (!latText || !lngText || !numberInRange(lat, -90, 90) || !numberInRange(lng, -180, 180)) {
    return { error: 'Latitude must be between -90 and 90 and longitude between -180 and 180.' };
  }
  if (!priceText || !Number.isInteger(price) || !numberInRange(price, 0, 2147483647)
    || (total_slots !== null && (!Number.isInteger(total_slots) || !numberInRange(total_slots, 0, 2147483647)))) {
    return { error: 'Enter a whole rupee price and a valid whole slot count.' };
  }

  const bucket = client.storage.from('event-images');
  const prefix = bucket.getPublicUrl(eventId + '/').data.publicUrl;
  let details: ReturnType<typeof validateEventDetails>;
  try {
    details = validateEventDetails(form, { prefix, eventId }, current);
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Check the event details.' };
  }

  const previousUrls = new Set(current ? imageUrls(current) : []);
  const incomingUrls = new Set(imageUrls(details));
  for (const url of incomingUrls) {
    if (previousUrls.has(url)) continue;
    const path = eventImagePath(url, prefix, eventId);
    if (!path) return { error: 'Invalid image. Upload it to this event before saving.' };
    const { data, error } = await bucket.info(path);
    if (error || !data || (data.size !== undefined && (data.size <= 0 || data.size > maxImageSize))
      || (data.contentType && !Object.hasOwn(imageTypes, data.contentType))) {
      if (error) console.error('Could not verify uploaded event image', error);
      return { error: 'An uploaded image could not be verified. Please upload it again.' };
    }
  }

  const values = { name, venue_name, address, description, event_date: date.toISOString(), lat, lng, price, total_slots, ...details };
  const write = current
    ? client.from('events').update(values).eq('id', eventId)
      .eq('images', '{' + current.images.map((url) => JSON.stringify(url)).join(',') + '}')
      .filter('cover_image', current.cover_image === null ? 'is' : 'eq', current.cover_image ?? 'null')
      .filter('performers', 'eq', JSON.stringify(current.performers))
    : client.from('events').insert({ ...values, id: eventId });
  const { data, error } = await write.select('id').maybeSingle();
  if (error) throw error;
  if (!data) return { error: 'This event changed while you were editing. Reload and try again.' };

  // The write has committed. Cleanup failures must not turn it into a retryable save.
  let cleaned = true;
  try {
    cleaned = await removeEventImages(client, eventId, [...previousUrls].filter((url) => !incomingUrls.has(url)));
  } catch (error) {
    cleaned = false;
    console.error('Could not clean up replaced event images', error);
  }
  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath(`/events/${eventId}`);
  return { redirectTo: cleaned ? '/admin' : '/admin?error=event-images' };
}

export async function discardEventUploads(eventId: string, urls: string[]) {
  await requireAdmin();
  const client = privilegedDataClient();
  if (!client || !uuidPattern.test(eventId) || !Array.isArray(urls) || urls.length > 21) return;
  try {
    // Preserve any images that were saved before a response was lost.
    const { data, error } = await client.from('events').select('cover_image, images, performers').eq('id', eventId).maybeSingle();
    if (error) throw error;
    const retained = new Set(data ? imageUrls(data) : []);
    await removeEventImages(client, eventId, urls.filter((url) => typeof url === 'string' && !retained.has(url)), false);
  } catch (error) {
    console.error('Could not discard unused event uploads', error);
  }
}

function imageUrls(event: Pick<EventDetails, 'cover_image' | 'performers'> & { images: string[] }) {
  return [...event.images, event.cover_image, ...event.performers.map(({ photo }) => photo)]
    .filter((url): url is string => Boolean(url));
}

async function removeEventImages(client: NonNullable<ReturnType<typeof privilegedDataClient>>, id: string, urls: string[], legacy = true) {
  if (!urls.length) return true;
  const bucket = client.storage.from('event-images');
  const prefix = bucket.getPublicUrl(id + '/').data.publicUrl;
  const paths = urls.map((url) => eventImagePath(url, prefix, id, undefined, legacy))
    .filter((path): path is string => path !== null);
  if (!paths.length) return true;
  const { error } = await bucket.remove([...new Set(paths)]);
  if (error) console.error('Could not remove event images', error);
  return !error;
}

export async function deleteEvent(id: string) {
  await requireAdmin();
  const client = privilegedDataClient();
  if (!client || !uuidPattern.test(id)) redirect('/admin?error=delete');
  const { data, error } = await client.from('events').delete().eq('id', id).select('images, cover_image, performers').maybeSingle();
  if (error?.code === '23503') redirect('/admin?error=bookings');
  if (error) redirect('/admin?error=delete');
  const cleaned = !data || await removeEventImages(client, id, imageUrls(data));
  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath(`/events/${id}`);
  redirect(cleaned ? '/admin' : '/admin?error=event-images');
}
