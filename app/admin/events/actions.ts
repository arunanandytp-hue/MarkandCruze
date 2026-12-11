'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { sendBookingConfirmationEmail, sendRefundNotificationEmail } from '../../../lib/email';
import { findEvent, uuidPattern } from '../../../lib/event-data';
import { eventImagePath, imageTypes, maxImageSize, validateEventDetails, validateUploadRequests } from '../../../lib/event-validation';
import type { EventDetails } from '../../../lib/event-details';
import { createRazorpayRefund, razorpaySettings } from '../../../lib/razorpay';
import { requireAdmin } from '../../../lib/require-admin';
import { privilegedDataClient } from '../../../lib/supabase/data';
import { parseTicketInput, verifyTicketSignature } from '../../../lib/tickets';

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

  const expectedUpdatedAt = readText(form, 'expected_updated_at');
  if (current && expectedUpdatedAt && current.updated_at && current.updated_at !== expectedUpdatedAt) {
    return { error: 'This event changed while you were editing. Reload and try again.' };
  }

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
  let write = current
    ? client.from('events').update(values).eq('id', eventId)
    : client.from('events').insert({ ...values, id: eventId });
  if (current) {
    write = current.updated_at
      ? write.eq('updated_at', current.updated_at)
      : write
          .eq('images', '{' + current.images.map((url) => JSON.stringify(url)).join(',') + '}')
          .filter('cover_image', current.cover_image === null ? 'is' : 'eq', current.cover_image ?? 'null')
          .filter('performers', 'eq', JSON.stringify(current.performers));
  }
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

export async function resendBookingEmailAction(bookingId: string, eventId: string) {
  await requireAdmin();
  if (!uuidPattern.test(bookingId) || !uuidPattern.test(eventId)) {
    redirect(`/admin/events/${eventId}/bookings?notice=invalid`);
  }
  const result = await sendBookingConfirmationEmail({ bookingId, force: true });
  revalidatePath(`/admin/events/${eventId}/bookings`);
  redirect(`/admin/events/${eventId}/bookings?notice=${result.sent ? 'email-sent' : 'email-failed'}`);
}

export async function refundBookingAction(bookingId: string, eventId: string) {
  await requireAdmin();
  const client = privilegedDataClient();
  const settings = razorpaySettings();
  if (!client || !settings || !uuidPattern.test(bookingId) || !uuidPattern.test(eventId)) {
    redirect(`/admin/events/${eventId}/bookings?notice=refund-unavailable`);
  }

  const { data: booking } = await client
    .from('bookings')
    .select('id, event_id, name, email, amount, booking_ref, status, razorpay_payment_id')
    .eq('id', bookingId)
    .eq('event_id', eventId)
    .maybeSingle<{
      id: string;
      event_id: string;
      name: string;
      email: string;
      amount: number;
      booking_ref: string;
      status: string;
      razorpay_payment_id: string | null;
    }>();

  if (!booking || !booking.razorpay_payment_id || booking.amount <= 0
    || (booking.status !== 'paid' && booking.status !== 'refund_pending')) {
    redirect(`/admin/events/${eventId}/bookings?notice=refund-unavailable`);
  }

  try {
    const refund = await createRazorpayRefund(settings, booking.razorpay_payment_id, booking.amount * 100, {
      reason: 'admin_refund',
      booking_ref: booking.booking_ref,
    });
    await client
      .from('bookings')
      .update({
        status: 'refunded',
        razorpay_refund_id: refund.id,
        refunded_at: new Date().toISOString(),
        refund_reason: 'admin_refund',
      })
      .eq('id', booking.id);

    await sendRefundNotificationEmail({
      to: booking.email,
      name: booking.name,
      bookingRef: booking.booking_ref,
      amountRupees: booking.amount,
      refundId: refund.id,
    });

    revalidatePath('/');
    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/admin/events/${eventId}/bookings`);
    redirect(`/admin/events/${eventId}/bookings?notice=refunded`);
  } catch (error) {
    console.error('Admin refund failed', error);
    redirect(`/admin/events/${eventId}/bookings?notice=refund-failed`);
  }
}

export type CheckInResult = {
  ok: boolean;
  message: string;
  bookingRef?: string;
  attendeeName?: string;
  checkedInSlots?: number;
  totalSlots?: number;
};

export async function checkInTicketAction(
  eventId: string,
  _prevState: CheckInResult | null,
  formData: FormData,
): Promise<CheckInResult> {
  await requireAdmin();
  const client = privilegedDataClient();
  if (!client || !uuidPattern.test(eventId)) {
    return { ok: false, message: 'Check-in service is unavailable.' };
  }

  const rawCode = readText(formData, 'ticket_code');
  const count = Number(readText(formData, 'count') || '1');
  if (!Number.isInteger(count) || count < 1 || count > 10) {
    return { ok: false, message: 'Enter a slot count between 1 and 10.' };
  }

  const parsed = parseTicketInput(rawCode);
  if (!parsed) {
    return { ok: false, message: 'Enter a valid booking reference (MC-...) or paste a scanned QR ticket.' };
  }

  const { data: bookingRow } = await client
    .from('bookings')
    .select('name, public_token, status, slots, checked_in_slots')
    .eq('event_id', eventId)
    .ilike('booking_ref', parsed.bookingRef)
    .maybeSingle<{
      name: string;
      public_token: string;
      status: string;
      slots: number;
      checked_in_slots: number | null;
    }>();

  if (!bookingRow) {
    return { ok: false, message: 'No booking found for this event with that reference.' };
  }

  if (parsed.signature && parsed.slotNumber) {
    if (!verifyTicketSignature(parsed.bookingRef, bookingRow.public_token, parsed.slotNumber, parsed.signature)) {
      return { ok: false, message: 'Invalid or tampered QR ticket signature.' };
    }
  }

  if (bookingRow.status !== 'paid') {
    return { ok: false, message: 'This booking is not in a paid/confirmed state.' };
  }

  if ((bookingRow.checked_in_slots ?? 0) >= bookingRow.slots) {
    return { ok: false, message: `Rejected "${bookingRow.name}" already checked in.` };
  }

  const effectiveCount = parsed.slotNumber ? 1 : count;
  let { data, error } = await client
    .rpc('check_in_booking_ticket', {
      p_event_id: eventId,
      p_booking_ref: parsed.bookingRef,
      p_count: effectiveCount,
      p_slot_number: parsed.slotNumber ?? null,
    })
    .single<{
      name: string;
      booking_ref: string;
      slots: number;
      checked_in_slots: number;
    }>();

  // Fallback if migration 005 has not been applied yet (uses 3-arg RPC from 004).
  if (error && (error.code === 'PGRST202' || error.code === '42883')) {
    const fallback = await client
      .rpc('check_in_booking_ticket', {
        p_event_id: eventId,
        p_booking_ref: parsed.bookingRef,
        p_count: effectiveCount,
      })
      .single<{
        name: string;
        booking_ref: string;
        slots: number;
        checked_in_slots: number;
      }>();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    if (error?.code === 'P0001' && error.message === 'already_checked_in') {
      return { ok: false, message: `Rejected "${bookingRow.name}" already checked in.` };
    }
    const messages: Record<string, string> = {
      booking_not_found: 'No booking found for this event with that reference.',
      booking_not_paid: 'This booking is not in a paid/confirmed state.',
      invalid_slot_number: 'This ticket slot number is invalid for this booking.',
    };
    return {
      ok: false,
      message: (error?.code === 'P0001' && messages[error.message]) || 'Could not check in ticket. Verify database migration 004/005.',
    };
  }

  revalidatePath(`/admin/events/${eventId}/bookings`);
  return {
    ok: true,
    message: `Checked in ${data.name} (${data.checked_in_slots} of ${data.slots} slots checked in).`,
    bookingRef: data.booking_ref,
    attendeeName: data.name,
    checkedInSlots: data.checked_in_slots,
    totalSlots: data.slots,
  };
}
