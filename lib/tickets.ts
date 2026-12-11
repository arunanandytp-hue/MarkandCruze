import { createHmac, timingSafeEqual } from 'node:crypto';
export { parseTicketInput, type ParsedTicketInput } from './ticket-parser';

function signingSecret() {
  return process.env.TICKET_SIGNING_SECRET
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || process.env.RAZORPAY_KEY_SECRET
    || 'mark-and-cruze-dev-ticket-secret';
}

export function ticketVerificationSignature(bookingRef: string, publicToken: string, slotNumber: number) {
  const payload = `${bookingRef.trim().toUpperCase()}:${publicToken.toLowerCase()}:${slotNumber}`;
  return createHmac('sha256', signingSecret()).update(payload).digest('hex').slice(0, 16).toUpperCase();
}

export function verifyTicketSignature(
  bookingRef: string,
  publicToken: string,
  slotNumber: number,
  signature: string,
) {
  if (!/^[0-9a-f]{16}$/i.test(signature)) return false;
  const expected = Buffer.from(ticketVerificationSignature(bookingRef, publicToken, slotNumber), 'utf8');
  const provided = Buffer.from(signature.toUpperCase(), 'utf8');
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

export function buildTicketQrPayload(input: {
  bookingRef: string;
  publicToken: string;
  slotIndex: number;
  totalSlots: number;
  attendeeName: string;
  eventName: string;
  when: string;
  venueName: string;
}) {
  const slotNumber = input.slotIndex + 1;
  const ticketId = `${input.bookingRef}-${String(slotNumber).padStart(2, '0')}`;
  const sig = ticketVerificationSignature(input.bookingRef, input.publicToken, slotNumber);
  return {
    id: ticketId,
    sig,
    payload: [
      'Mark & Cruze',
      `Ticket: ${ticketId}`,
      `Booked by: ${input.attendeeName.replace(/\s+/g, ' ')}`,
      `Event: ${input.eventName.replace(/\s+/g, ' ')}`,
      `Date and time: ${input.when}`,
      `Venue: ${input.venueName.replace(/\s+/g, ' ')}`,
      `Slot: ${slotNumber} of ${input.totalSlots}`,
      `Verify: ${input.bookingRef}|${slotNumber}|${sig}`,
    ].join('\n'),
  };
}
