import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import BookNow from '../../../components/book-now';
import EventGallery from '../../../components/event-gallery';
import { FacilityIcon, HighlightIcon } from '../../../components/event-icons';
import Venue from '../../../components/venue';
import { isBookingOpen } from '../../../lib/booking';
import { bookingAvailability } from '../../../lib/booking-data';
import { razorpaySettings } from '../../../lib/razorpay';
import { findEvent } from '../../../lib/event-data';
import { categories, eventCover, facilities } from '../../../lib/event-details';
import { rupees } from '../../../lib/events';

export const dynamic = 'force-dynamic';

const loadEvent = cache(findEvent);
const dateTime = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
});

type EventPageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: EventPageProps): Promise<Metadata> {
  const event = await loadEvent((await params).id);
  if (!event) return {};
  const title = `${event.name} | Mark & Cruze`;
  const description = event.description.trim().replace(/\s+/g, ' ').slice(0, 160)
    || `${event.name} at ${event.venue_name}.`;
  const cover = eventCover(event);
  return { title, description, openGraph: { title, description, ...(cover ? { images: [{ url: cover, alt: event.name }] } : {}) } };
}

export default async function EventPage({ params }: EventPageProps) {
  const event = await loadEvent((await params).id);
  if (!event) notFound();
  const cover = eventCover(event);
  const price = event.price ? `${rupees.format(event.price)} / slot` : 'Free';
  const slotsLeft = event.total_slots === null ? null : await bookingAvailability(event.id).catch(() => undefined);

  return (
    <main className="event-detail-page">
      <div className="shell grid gap-8 pb-[calc(7rem+env(safe-area-inset-bottom))] lg:grid-cols-[minmax(0,1fr)_20rem] lg:py-10">
        <div className="grid min-w-0 content-start gap-6 sm:gap-8">
          <header className="event-detail-heading grid gap-3 border-b pb-6">
            <Link href="/#events" className="w-fit text-sm font-medium text-muted hover:underline">← Back to events</Link>
            <h1 className="min-w-0 [overflow-wrap:anywhere] text-[1.75rem] leading-tight tracking-tight sm:text-[2rem] lg:text-[2.375rem] xl:text-[2.75rem]">{event.name}</h1>
            <p className="flex flex-col gap-x-3 gap-y-1 text-[0.9375rem] font-medium text-muted sm:flex-row sm:flex-wrap sm:text-base">
              <time dateTime={event.event_date}>{dateTime.format(new Date(event.event_date))} IST</time>
              <span className="min-w-0 [overflow-wrap:anywhere] sm:before:mr-3 sm:before:content-['·']">{event.venue_name}</span>
            </p>
            {event.category && (
              <span className="w-fit rounded-full border border-gold/25 bg-gold/15 px-3 py-1 text-sm font-semibold text-[#674b13]">
                {categories[event.category].title}
              </span>
            )}
          </header>
          <div className={`relative order-first -mx-4 aspect-video overflow-hidden shadow-sm sm:mx-0 sm:rounded-2xl lg:order-none ${cover ? 'photo-blend' : 'bg-linear-to-br from-[#32240b] via-[#171208] to-black'}`}>
            {cover && <Image src={cover} alt={`${event.name} event banner`} fill preload
              sizes="(min-width: 1248px) 896px, (min-width: 1024px) calc(100vw - 384px), (min-width: 640px) calc(100vw - 2rem), 100vw" className="object-cover" />}
          </div>
          {event.description && <section className="grid gap-3">
            <h2 className="text-2xl">About</h2>
            <p className="max-w-[68ch] whitespace-pre-wrap break-words text-base leading-7 text-muted">{event.description}</p>
          </section>}
          {event.images.length > 0 && <EventGallery images={event.images} eventName={event.name} />}
          {event.highlights.length > 0 && <section className="grid gap-3">
            <h2 className="text-2xl">Highlights</h2>
            <ul className="grid gap-3 sm:grid-cols-3">
              {event.highlights.map(({ icon, title, text }, index) => <li className="card min-w-0 space-y-2.5 break-words p-4 sm:p-5" key={index}>
                <span className="grid size-10 place-items-center rounded-xl bg-gold/15 text-[#674b13]">
                  <HighlightIcon icon={icon} />
                </span>
                <h3 className="text-lg">{title}</h3>
                <p className="text-sm leading-relaxed text-muted">{text}</p>
              </li>)}
            </ul>
          </section>}
          {event.performers.length > 0 && <section className="grid gap-3">
            <h2 className="text-2xl">Performers &amp; guests</h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {event.performers.map(({ name, role, bio, photo }, index) => <li className="card min-w-0 space-y-2 break-words p-3.5" key={index}>
                <div className={`relative grid aspect-square place-items-center overflow-hidden rounded-xl text-3xl font-bold text-[#674b13] ${photo ? 'photo-blend' : 'bg-gold/10'}`}>
                  {photo ? <Image src={photo} alt={name} fill sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw" className="object-cover" />
                    : <span aria-hidden="true">{name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase()}</span>}
                </div>
                <h3 className="text-lg">{name}</h3>
                {role && <p className="text-sm text-muted">{role}</p>}
                {bio && <details><summary className="cursor-pointer text-sm font-medium text-[#674b13] underline">About <span className="sr-only">{name}</span></summary>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">{bio}</p>
                </details>}
              </li>)}
            </ul>
          </section>}
          {(event.facilities.length > 0 || event.facilities_note) && <section className="grid gap-3">
            <h2 className="text-2xl">Facilities at the event</h2>
            {event.facilities.length > 0 && <ul className="grid gap-2.5 sm:grid-cols-2">
              {event.facilities.map((key) => <li className="card flex items-center gap-3 p-3.5" key={key}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gold/15 text-[#674b13]">
                  <FacilityIcon facility={key} />
                </span>
                <span className="text-sm font-medium">{facilities[key].label}</span>
              </li>)}
            </ul>}
            {event.facilities_note && <p className="break-words text-sm text-muted">{event.facilities_note}</p>}
          </section>}
          {event.things_to_know.length > 0 && <section className="grid gap-3">
            <h2 className="text-2xl">Things to know</h2>
            <ol className="grid gap-2.5">
              {event.things_to_know.map((line, index) => (
                <li key={index} className="card flex items-start gap-3 p-3.5 text-sm leading-relaxed text-muted">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gold/15 text-xs font-bold text-[#674b13]">
                    {index + 1}
                  </span>
                  <span className="min-w-0 break-words pt-0.5 text-[#171511]">{line}</span>
                </li>
              ))}
            </ol>
          </section>}
          <section className="grid gap-3">
            <h2 className="text-2xl">Organized by</h2>
            <div className="card flex items-center gap-4 p-4">
              <Image src="/logo.png" width={56} height={56} alt="" className="logo" />
              <div>
                <p className="font-semibold">Mark &amp; Cruze</p>
                <a className="text-sm font-medium text-[#674b13] underline" href="https://www.instagram.com/mark_cruze_3131/">@mark_cruze_3131</a>
              </div>
            </div>
          </section>
          <Venue event={event} />
          {event.terms && <details className="card p-4">
            <summary className="cursor-pointer font-semibold">Terms and conditions</summary>
            <p className="mt-3 max-w-[68ch] whitespace-pre-wrap break-words text-sm leading-7 text-muted">{event.terms}</p>
          </details>}
        </div>
        <aside aria-label="Booking" className="fixed inset-x-0 bottom-0 z-[1100] booking-panel flex items-center justify-between gap-3 border-t border-white/15 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:sticky lg:top-20 lg:z-auto lg:h-fit lg:flex-col lg:items-stretch lg:rounded-2xl lg:border lg:border-gold/25 lg:p-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-gold uppercase hidden lg:block">Book your spot</p>
            <p className="text-[1.375rem] leading-tight font-bold text-white lg:mt-1 lg:text-2xl">{price}</p>
            <p className="mt-1 hidden break-words text-sm text-muted lg:block">{event.venue_name}</p>
            {event.gates_open && <p className="mt-1 hidden break-words text-xs text-muted lg:block">{event.gates_open}</p>}
            {typeof slotsLeft === 'number' && slotsLeft > 0 && (
              <p className="mt-1.5 text-sm font-medium text-gold">{slotsLeft} {slotsLeft === 1 ? 'slot' : 'slots'} left</p>
            )}
          </div>
          <BookNow event={{ id: event.id, name: event.name, price: event.price, date: event.event_date }}
            initiallyOpen={isBookingOpen(event.event_date)} slotsLeft={slotsLeft ?? null}
            paymentsConfigured={Boolean(razorpaySettings())} availabilityError={slotsLeft === undefined} />
        </aside>
      </div>
    </main>
  );
}
