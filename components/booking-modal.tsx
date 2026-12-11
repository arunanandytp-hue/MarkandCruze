'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent, type RefObject } from 'react';
import { MAX_BOOKING_SLOTS, validateBookingInput, type CheckoutOrder, type CheckoutPayment } from '../lib/booking';
import { rupees } from '../lib/events';

type CheckoutOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image: string;
  prefill: CheckoutOrder['prefill'];
  theme: { color: string };
  handler: (payment: CheckoutPayment) => void;
  modal: { ondismiss: () => void };
};

type RazorpayConstructor = new (options: CheckoutOptions) => {
  open: () => void;
  close: () => void;
  on: (event: 'payment.failed', handler: () => void) => void;
};

const checkoutWindow = () => window as Window & { Razorpay?: RazorpayConstructor };
let checkoutScript: Promise<RazorpayConstructor> | undefined;

export function loadCheckout() {
  const loaded = checkoutWindow().Razorpay;
  if (loaded) return Promise.resolve(loaded);
  checkoutScript ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    function fail() {
      clearTimeout(timeout);
      script.remove();
      checkoutScript = undefined;
      reject(new Error('Checkout could not load. Check your connection and try again.'));
    }
    const timeout = setTimeout(fail, 10000);
    script.onerror = fail;
    script.onload = () => {
      const razorpay = checkoutWindow().Razorpay;
      if (!razorpay) return fail();
      clearTimeout(timeout);
      resolve(razorpay);
    };
    document.head.append(script);
  });
  return checkoutScript;
}

class BookingApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function post<T>(endpoint: 'create-order' | 'verify', body: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/razorpay/' + endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });
  } catch {
    throw new BookingApiError('Could not reach the booking service. Check your connection and try again.', 0);
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new BookingApiError(result?.error ?? 'Booking is temporarily unavailable. Please try again.', response.status);
  }
  return result as T;
}

type Confirmation = { public_token: string };
type PaymentAttempt = { payment: CheckoutPayment; bookingToken: string };
const notCompleted = 'Payment not completed. Your slots are held for a few minutes. Try again.';
const holdReuseBufferMs = 2 * 60 * 1000;

export default function BookingModal({ event, slotsLeft, dialog, trigger, paymentsConfigured }: {
  event: { id: string; name: string; price: number };
  slotsLeft: number | null;
  dialog: RefObject<HTMLDialogElement | null>;
  trigger: RefObject<HTMLButtonElement | null>;
  paymentsConfigured: boolean;
}) {
  const router = useRouter();
  const [slots, setSlots] = useState(1);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [paymentAttempt, setPaymentAttempt] = useState<PaymentAttempt>();
  const active = useRef(false);
  const heldOrder = useRef<{ order: CheckoutOrder; input: string } | null>(null);
  const maxSlots = Math.min(MAX_BOOKING_SLOTS, slotsLeft ?? MAX_BOOKING_SLOTS);
  const missingKeys = event.price > 0 && !paymentsConfigured;

  function start() {
    active.current = true;
    setPending(true);
    setMessage('');
  }

  function finish() {
    active.current = false;
    setPending(false);
  }

  async function verify(attempt: PaymentAttempt) {
    try {
      const result = await post<Confirmation>('verify', { ...attempt.payment, bookingToken: attempt.bookingToken });
      dialog.current?.close();
      router.replace('/booking/' + encodeURIComponent(result.public_token));
    } catch (error) {
      if (error instanceof BookingApiError && (error.status === 400 || error.status === 409)) {
        setPaymentAttempt(undefined);
        heldOrder.current = null;
      }
      setMessage(error instanceof Error ? error.message : 'Could not verify payment.');
      finish();
    }
  }

  async function submit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (active.current || missingKeys) return;
    if (paymentAttempt) {
      start();
      await verify(paymentAttempt);
      return;
    }
    const form = new FormData(formEvent.currentTarget);
    const company = typeof form.get('company') === 'string' ? form.get('company') : '';
    const validation = validateBookingInput({ ...Object.fromEntries(form), slots });
    if (!validation.data) return setMessage(validation.error ?? 'Check your booking details.');
    start();
    try {
      const Razorpay = event.price > 0 ? await loadCheckout() : null;
      const input = JSON.stringify(validation.data);
      const previous = heldOrder.current;
      const result = previous && previous.input === input && previous.order.expiresAt - holdReuseBufferMs > Date.now()
        ? previous.order
        : await post<CheckoutOrder | Confirmation>('create-order', { ...validation.data, eventId: event.id, company });
      if ('public_token' in result) {
        dialog.current?.close();
        router.replace('/booking/' + encodeURIComponent(result.public_token));
        return;
      }
      heldOrder.current = { order: result, input };
      const Checkout = Razorpay ?? await loadCheckout();
      let settled = false;
      const showBooking = () => {
        if (!dialog.current?.open) dialog.current?.showModal();
      };
      const dismissed = () => {
        if (settled) return;
        settled = true;
        showBooking();
        setMessage(notCompleted);
        finish();
      };
      const checkout = new Checkout({
        key: result.keyId, order_id: result.orderId, amount: result.amount, currency: result.currency,
        name: 'Mark & Cruze', description: event.name, image: new URL('/logo.png', window.location.origin).href,
        prefill: result.prefill, theme: { color: '#E8B923' },
        handler: (payment) => {
          if (settled) return;
          settled = true;
          const attempt = { payment, bookingToken: result.bookingToken };
          setPaymentAttempt(attempt);
          showBooking();
          void verify(attempt);
        },
        modal: { ondismiss: dismissed },
      });
      checkout.on('payment.failed', () => {
        checkout.close();
        dismissed();
      });
      // A native dialog sits above injected overlays. Return to it when Checkout ends.
      dialog.current?.close();
      checkout.open();
    } catch (error) {
      if (!dialog.current?.open) dialog.current?.showModal();
      setMessage(error instanceof Error ? error.message : 'Could not start booking.');
      finish();
    }
  }

  const price = rupees.format(event.price);
  return (
    <dialog ref={dialog} aria-labelledby="booking-title"
      className="booking-dialog m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border p-5 shadow-2xl backdrop:bg-black/65 sm:p-6"
      onCancel={(event) => { if (active.current) event.preventDefault(); }}
      onClose={() => { if (!active.current) trigger.current?.focus(); }}>
      <form className="grid gap-4" noValidate onSubmit={submit}>
        <header className="flex items-start justify-between gap-4">
          <h2 id="booking-title" className="text-2xl">Book tickets</h2>
          <button type="button" className="card px-3 py-2" disabled={pending} onClick={() => dialog.current?.close()}>Close</button>
        </header>
        <p className="break-words text-muted">{event.name}</p>
        <fieldset className="grid gap-3" disabled={pending || Boolean(paymentAttempt) || missingKeys}>
          <label className="sr-only" aria-hidden="true">Company
            <input name="company" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
          <label className="grid gap-1">Full name<input className="discovery-field" name="name" autoComplete="name" required maxLength={80} /></label>
          <label className="grid gap-1">Email<input className="discovery-field" name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label className="grid gap-1">Phone<input className="discovery-field" name="phone" type="tel" autoComplete="tel" required placeholder="+91" /></label>
          <div className="flex items-center justify-between gap-3">
            <span>Slots</span>
            <div className="flex items-center gap-3">
              <button type="button" className="card size-10 disabled:opacity-50" aria-label="Remove one slot" disabled={slots <= 1} onClick={() => setSlots(slots - 1)}>−</button>
              <output aria-label="Selected slots">{slots}</output>
              <button type="button" className="card size-10 disabled:opacity-50" aria-label="Add one slot" disabled={slots >= maxSlots} onClick={() => setSlots(slots + 1)}>+</button>
            </div>
          </div>
        </fieldset>
        <p className="font-semibold text-[#674b13]" aria-live="polite">
          {event.price ? `${price} × ${slots} ${slots === 1 ? 'slot' : 'slots'} = ${rupees.format(event.price * slots)} total` : 'Free'}
        </p>
        {(missingKeys || message) && <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">{missingKeys ? 'Payments are not configured yet' : message}</p>}
        <button type="submit" className="button disabled:opacity-60" disabled={pending || missingKeys}>
          {pending ? 'Please wait…' : paymentAttempt ? 'Verify payment again' : event.price ? 'Continue to payment' : 'Confirm booking'}
        </button>
      </form>
    </dialog>
  );
}
