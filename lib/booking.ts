export const BOOKING_CUTOFF_HOURS = 24;
export const MAX_BOOKING_SLOTS = 10;

export function isBookingOpen(eventDate: string, now = new Date()) {
  return now.getTime() < Date.parse(eventDate) - BOOKING_CUTOFF_HOURS * 60 * 60 * 1000;
}

export function validateBookingInput(input: unknown) {
  const data = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const slots = data.slots;
  if (name.length < 2 || name.length > 80) return { error: 'Enter a full name between 2 and 80 characters.' };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Enter a valid email address.' };
  if (!/^(?:\+91\s?)?[6-9]\d{9}$/.test(phone)) return { error: 'Enter a 10-digit Indian mobile number, with optional +91.' };
  if (typeof slots !== 'number' || !Number.isInteger(slots) || slots < 1 || slots > MAX_BOOKING_SLOTS) {
    return { error: 'Select between 1 and 10 slots.' };
  }
  return { data: { name, email, phone: '+91' + phone.slice(-10), slots } };
}

export type CheckoutOrder = {
  orderId: string;
  amount: number;
  currency: 'INR';
  keyId: string;
  bookingToken: string;
  expiresAt: number;
  prefill: { name: string; email: string; contact: string };
};

export type CheckoutPayment = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
