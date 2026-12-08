'use client';

import { useEffect, useRef, useState } from 'react';
import { BOOKING_CUTOFF_HOURS, isBookingOpen } from '../lib/booking';
import BookingModal, { loadCheckout } from './booking-modal';

export default function BookNow({ event, slotsLeft, initiallyOpen, paymentsConfigured, availabilityError }: {
  event: { id: string; name: string; price: number; date: string };
  slotsLeft: number | null;
  initiallyOpen: boolean;
  paymentsConfigured: boolean;
  availabilityError: boolean;
}) {
  const [closed, setClosed] = useState(!initiallyOpen);
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!initiallyOpen) return;
    const cutoff = Date.parse(event.date) - BOOKING_CUTOFF_HOURS * 60 * 60 * 1000;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      if (!isBookingOpen(event.date)) setClosed(true);
      else timer = setTimeout(schedule, Math.min(cutoff - Date.now() + 1, 2147483647));
    }
    timer = setTimeout(schedule, Math.max(0, Math.min(cutoff - Date.now() + 1, 2147483647)));
    return () => clearTimeout(timer);
  }, [event.date, initiallyOpen]);

  const unavailable = closed || slotsLeft === 0 || availabilityError;
  return (
    <>
      <button ref={button} type="button" className="button disabled:cursor-not-allowed disabled:opacity-70"
        disabled={unavailable} onClick={() => {
          if (!isBookingOpen(event.date)) {
            setClosed(true);
            return;
          }
          dialog.current?.showModal();
          if (event.price > 0 && paymentsConfigured) void loadCheckout().catch(() => {});
        }}>
        {closed ? 'Booking closed' : slotsLeft === 0 ? 'Sold out' : availabilityError ? 'Booking unavailable' : 'Book Now'}
      </button>
      <BookingModal event={event} slotsLeft={slotsLeft} dialog={dialog} trigger={button} paymentsConfigured={paymentsConfigured} />
    </>
  );
}
