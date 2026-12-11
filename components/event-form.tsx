'use client';

import { createClient } from '@supabase/supabase-js';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { discardEventUploads, saveEvent, signEventUploads } from '../app/admin/events/actions';
import type { EventRecord } from '../lib/event-data';
import { categories, facilities, highlightIcons, isCategory } from '../lib/event-details';
import type { ImageFolder } from '../lib/event-validation';
import { supabaseSettings } from '../lib/supabase/settings';
import { eventDate, rupees } from '../lib/events';
import EventDatePicker from './event-date-picker';
import { highlightLabels } from './event-icons';
import LocationPicker from './location-picker';

const dateField = (date: string) => new Date(Date.parse(date) + 330 * 60000).toISOString().slice(0, 16);

type Photo = string | File | null;

const acceptImages = 'image/jpeg,image/png,image/webp';
const imageError = 'Choose JPEG, PNG or WebP images up to 5 MB each.';

function isValidPhoto(file: File) {
  return acceptImages.split(',').includes(file.type) && file.size > 0 && file.size <= 5 * 1024 * 1024;
}

function PhotoPreview({ photo, label, wide = false }: { photo: Exclude<Photo, null>; label: string; wide?: boolean }) {
  const [preview, setPreview] = useState<{ file: File; src: string }>();
  useEffect(() => {
    if (typeof photo === 'string') return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPreview({ file: photo, src: reader.result });
    };
    reader.readAsDataURL(photo);
    return () => {
      if (reader.readyState === FileReader.LOADING) reader.abort();
    };
  }, [photo]);
  const src = typeof photo === 'string' ? photo : preview?.file === photo ? preview.src : undefined;
  return src && <Image src={src} width={wide ? 480 : 160} height={wide ? 270 : 90} alt={label} unoptimized
    className={wide ? "photo-blend aspect-video w-full object-cover" : "photo-blend aspect-video rounded-lg object-cover"} />;
}

function PhotoField({ label, photo, onChange }: { label: string; photo: Photo; onChange: (photo: Photo) => void }) {
  const [error, setError] = useState('');
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-medium">{label}
        <input className="discovery-field" type="file" accept={acceptImages} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          if (!isValidPhoto(file)) {
            setError(imageError);
            return;
          }
          setError('');
          onChange(file);
        }} />
      </label>
      {error && <p role="alert" className="text-gold">{error}</p>}
      {photo && <div className="flex flex-wrap items-center gap-3">
        <PhotoPreview photo={photo} label={label + ' preview'} />
        <button className="card px-3 py-2" type="button" onClick={() => onChange(null)}>Remove photo</button>
      </div>}
    </div>
  );
}

const field = 'discovery-field';
const control = 'card px-3 py-2 text-sm font-medium disabled:opacity-50';

function EditorSection({ title, children, collapsible = false }: { title: string; children: ReactNode; collapsible?: boolean }) {
  if (collapsible) return (
    <details className="rounded-xl border border-[#ded5c8] bg-[#fffaf4] px-5">
      <summary className="cursor-pointer py-4 text-base font-semibold marker:text-gold">{title}</summary>
      <div className="grid gap-3 border-t border-[#ded5c8] pb-5 pt-4">{children}</div>
    </details>
  );
  return (
    <section className="grid min-w-0 gap-4 rounded-xl border border-[#ded5c8] bg-[#fffaf4] p-5 sm:p-6">
      <h2 className="text-2xl">{title}</h2>
      {children}
    </section>
  );
}

export default function EventForm({ event }: { event?: EventRecord }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [cover, setCover] = useState<Photo>(event?.cover_image ?? null);
  const [gallery, setGallery] = useState(() => (event?.images ?? []).map((photo, id) => ({ id, photo: photo as string | File })));
  const [highlights, setHighlights] = useState(() => (event?.highlights ?? []).map((value, id) => ({ id, ...value })));
  const [performers, setPerformers] = useState(() => (event?.performers ?? []).map((value, id) => ({ id, ...value, photo: value.photo as Photo })));
  const [lines, setLines] = useState(() => (event?.things_to_know ?? []).map((text, id) => ({ id, text })));
  const [mediaError, setMediaError] = useState('');
  const [preview, setPreview] = useState(() => ({
    name: event?.name ?? '',
    category: event?.category ?? '',
    event_date: event ? dateField(event.event_date) : '',
    venue_name: event?.venue_name ?? '',
    price: String(event?.price ?? 0),
  }));
  const title = event ? 'Edit event' : 'Create event';
  const previewPhoto = cover ?? gallery[0]?.photo;
  const previewDate = new Date(preview.event_date + '+05:30');
  const nextId = useRef(10);
  const newId = () => nextId.current++;

  function movePhoto(index: number, offset: number) {
    const ordered = [...gallery];
    [ordered[index], ordered[index + offset]] = [ordered[index + offset], ordered[index]];
    setGallery(ordered);
  }

  async function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (submitting.current) return;
    if (!preview.event_date) {
      setError('Choose the event date and time.');
      submission.currentTarget.querySelector<HTMLButtonElement>('[data-event-date-trigger]')?.focus();
      return;
    }
    submitting.current = true;
    setPending(true);
    setError('');
    setMediaError('');
    const form = new FormData(submission.currentTarget);
    const media: { field: string; folder: ImageFolder; photo: Photo }[] = [
      { field: 'cover_image', folder: 'cover', photo: cover },
      ...gallery.map(({ photo }) => ({ field: 'gallery', folder: 'gallery' as const, photo })),
      ...performers.map(({ photo }) => ({ field: 'performer_photo', folder: 'performers' as const, photo })),
    ];
    const files = media.flatMap(({ folder, photo }) => photo instanceof File ? [{ folder, type: photo.type, size: photo.size }] : []);
    let eventId: string | null = null;
    const uploaded: string[] = [];
    let saved = false;
    try {
      const settings = files.length ? supabaseSettings() : null;
      if (files.length && !settings) {
        setError('Image storage is not configured.');
        return;
      }
      let nextUpload = 0;
      if (settings) {
        setProgress('Preparing image uploads…');
        const signed = await signEventUploads(event?.id ?? null, files);
        if (!signed.uploads) {
          setError(signed.error ?? 'Could not prepare image uploads. Please try again.');
          return;
        }
        eventId = signed.eventId;
        const bucket = createClient(settings.url, settings.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        }).storage.from('event-images');

        for (const { field, photo } of media) {
          if (!(photo instanceof File)) {
            form.append(field, photo ?? '');
            continue;
          }
          const upload = signed.uploads[nextUpload++];
          setProgress(`Uploading ${nextUpload} of ${files.length}…`);
          // Include the current attempt in cleanup in case its response is lost.
          uploaded.push(upload.url);
          try {
            const { error: uploadError } = await bucket.uploadToSignedUrl(upload.path, upload.token, photo);
            if (uploadError) throw uploadError;
          } catch {
            setError(`Could not upload ${photo.name} (image ${nextUpload} of ${files.length}). Please try again.`);
            return;
          }
          form.append(field, upload.url);
        }
      } else {
        for (const { field, photo } of media) form.append(field, typeof photo === 'string' ? photo : '');
      }
      setProgress('Saving event…');
      const result = await saveEvent(event?.id ?? null, eventId, form);
      if (!('redirectTo' in result)) {
        setError(result.error ?? 'Could not save the event. Please try again.');
        return;
      }
      saved = true;
      router.push(result.redirectTo);
    } catch {
      setError('Could not save the event. Please try again.');
    } finally {
      if (!saved && eventId && uploaded.length) {
        await discardEventUploads(eventId, uploaded).catch(() => {});
      }
      if (!saved) {
        submitting.current = false;
        setPending(false);
        setProgress('');
      }
    }
  }

  const nameField = (
    <label className="grid gap-1">Event name
      <input className={field} name="name" required maxLength={150} defaultValue={event?.name} />
    </label>
  );
  const categoryField = (
    <label className="grid gap-1">Category
      <select className={field} name="category" required defaultValue={event?.category ?? ''}>
        <option value="" disabled>Select a category</option>
        {Object.entries(categories).map(([key, { title }]) => <option key={key} value={key}>{title}</option>)}
      </select>
    </label>
  );
  const gatesOpenField = (
    <label className="grid gap-1">Gates open
      <input className={field} name="gates_open" maxLength={60} placeholder="Gates open at 4 PM" defaultValue={event?.gates_open ?? ''} />
    </label>
  );
  const venueNameField = (
    <label className="grid gap-1">Venue name
      <input className={field} name="venue_name" required maxLength={150} defaultValue={event?.venue_name} />
    </label>
  );
  const descriptionField = (
    <label className="grid gap-1">Description
      <textarea className={field} name="description" rows={4} maxLength={5000} defaultValue={event?.description} />
    </label>
  );
  const priceField = (
    <label className="grid gap-1">Price per slot (₹)
      <input className={field} name="price" type="number" min={0} max={2147483647} required defaultValue={event?.price ?? 0} />
    </label>
  );
  const totalSlotsField = (
    <label className="grid gap-1">Total slots (leave blank for unlimited)
      <input className={field} name="total_slots" type="number" min={0} max={2147483647} defaultValue={event?.total_slots ?? ''} />
    </label>
  );

  const mediaFields = (<>
    <p className="text-sm text-muted">JPEG, PNG or WebP, up to 5 MB each. A 1600 × 900 image works well for the cover.</p>
    <PhotoField label="Cover image" photo={cover} onChange={setCover} />
    <label className="grid gap-1">Gallery photos ({gallery.length} of 10)
      <input className={field} type="file" accept={acceptImages} multiple disabled={gallery.length >= 10}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (gallery.length + files.length > 10) {
            setMediaError('Add up to 10 gallery photos.');
            return;
          }
          if (files.some((file) => !isValidPhoto(file))) {
            setMediaError(imageError);
            return;
          }
          setMediaError('');
          setGallery([...gallery, ...files.map((photo) => ({ id: newId(), photo }))]);
        }} />
    </label>
    <p className="text-sm text-muted">The first gallery photo is used when there is no cover image.</p>
    <ul className="flex flex-wrap gap-3">
      {gallery.map(({ id, photo }, index) => <li className="grid gap-2" key={id}>
        <PhotoPreview photo={photo} label={`Gallery photo ${index + 1}`} />
        <div className="flex gap-1">
          <button type="button" className={control} disabled={index === 0} aria-label={`Move photo ${index + 1} left`} onClick={() => movePhoto(index, -1)}>←</button>
          <button type="button" className={control} disabled={index === gallery.length - 1} aria-label={`Move photo ${index + 1} right`} onClick={() => movePhoto(index, 1)}>→</button>
          <button type="button" className={control} aria-label={`Remove photo ${index + 1}`} onClick={() => {
            setGallery(gallery.filter((item) => item.id !== id));
            setMediaError('');
          }}>Remove</button>
        </div>
      </li>)}
    </ul>
    {mediaError && <p role="alert" className="text-gold">{mediaError}</p>}
  </>);

  const highlightsFields = (<>
    {highlights.map(({ id, icon, title, text }, index) => <fieldset className="card grid gap-3 p-3" key={id}>
      <legend>Highlight {index + 1}</legend>
      <label className="grid gap-1">Icon
        <select className={field} name="highlight_icon" defaultValue={icon}>
          {highlightIcons.map((value) => (
            <option key={value} value={value}>{highlightLabels[value] ?? value}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">Title<input className={field} name="highlight_title" required maxLength={40} defaultValue={title} /></label>
      <label className="grid gap-1">Text<textarea className={field} name="highlight_text" required maxLength={160} defaultValue={text} /></label>
      <button type="button" className={control + ' justify-self-start'} onClick={() => setHighlights(highlights.filter((item) => item.id !== id))}>Remove highlight</button>
    </fieldset>)}
    <button type="button" className={control + ' justify-self-start'} disabled={highlights.length >= 3}
      onClick={() => setHighlights([...highlights, { id: newId(), icon: highlightIcons[0], title: '', text: '' }])}>Add highlight</button>
  </>);

  const performersFields = (<>
    {performers.map(({ id, name, role, bio, photo }, index) => <fieldset className="card grid gap-3 p-3" key={id}>
      <legend>Performer or guest {index + 1}</legend>
      <label className="grid gap-1">Name<input className={field} name="performer_name" required maxLength={100} defaultValue={name} /></label>
      <label className="grid gap-1">Role<input className={field} name="performer_role" maxLength={60} placeholder="Head Coach" defaultValue={role} /></label>
      <label className="grid gap-1">Bio<textarea className={field} name="performer_bio" maxLength={300} defaultValue={bio} /></label>
      <PhotoField label="Performer photo" photo={photo} onChange={(nextPhoto) => setPerformers(performers.map((person) =>
        person.id === id ? { ...person, photo: nextPhoto } : person))} />
      <button type="button" className={control + ' justify-self-start'} onClick={() => setPerformers(performers.filter((person) => person.id !== id))}>Remove performer</button>
    </fieldset>)}
    <button type="button" className={control + ' justify-self-start'} disabled={performers.length >= 10}
      onClick={() => setPerformers([...performers, { id: newId(), name: '', role: '', bio: '', photo: null }])}>Add performer or guest</button>
  </>);

  const guidanceFields = (<>
    {lines.map(({ id, text }, index) => <div className="flex flex-wrap items-end gap-2" key={id}>
      <label className="grid min-w-0 flex-1 gap-1">Item {index + 1}
        <input className={field} name="things_to_know" maxLength={120} defaultValue={text} />
      </label>
      <button type="button" className={control} aria-label={`Remove item ${index + 1}`} onClick={() => setLines(lines.filter((line) => line.id !== id))}>Remove</button>
    </div>)}
    <button type="button" className={control + ' justify-self-start'} disabled={lines.length >= 10}
      onClick={() => setLines([...lines, { id: newId(), text: '' }])}>Add item</button>
    <label className="grid gap-1">Terms and conditions
      <textarea className={field} name="terms" maxLength={3000} rows={6} defaultValue={event?.terms ?? ''} />
    </label>
  </>);

  const facilityFields = (<>
    {Object.entries(facilities).map(([key, { label }]) => <label key={key} className="flex gap-2">
      <input type="checkbox" name="facilities" value={key} defaultChecked={event?.facilities.some((value) => value === key)} /> {label}
    </label>)}
    <label className="grid gap-1">Facilities note
      <textarea className={field} name="facilities_note" maxLength={200} defaultValue={event?.facilities_note ?? ''} />
    </label>
  </>);

  return (
    <main className="shell py-7 sm:py-10">
      <header className="mb-7 grid gap-2 border-b border-[#ded5c8] pb-6">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-sm text-muted">
          <Link href="/admin">Events</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{title}</span>
        </nav>
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
      </header>
      <form className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
        onSubmit={submit}
        onChange={(change) => {
          const input = change.target;
          if ((input instanceof HTMLInputElement || input instanceof HTMLSelectElement) && Object.hasOwn(preview, input.name)) {
            const { name, value } = input;
            setPreview((previous) => ({ ...previous, [name]: value }));
          }
        }}
        onInvalidCapture={(invalid) => {
          if (!(invalid.target instanceof HTMLElement)) return;
          const section = invalid.target.closest('details');
          if (section) section.open = true;
        }}>
        <input type="hidden" name="expected_updated_at" value={event?.updated_at ?? ''} />
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          <EditorSection title="Event details">
            {nameField}
            <div className="grid gap-4 sm:grid-cols-2">{categoryField}
              <EventDatePicker value={preview.event_date} onChange={(event_date) => {
                setPreview((previous) => ({ ...previous, event_date }));
                if (error === 'Choose the event date and time.') setError('');
              }} /></div>
            {descriptionField}
          </EditorSection>
          <EditorSection title="Tickets">
            <div className="grid gap-4 sm:grid-cols-2">{priceField}{totalSlotsField}</div>
          </EditorSection>
          <EditorSection title="Venue">
            {venueNameField}
            <LocationPicker event={event} />
            {gatesOpenField}
          </EditorSection>
          <EditorSection title="Event images">{mediaFields}</EditorSection>
          <EditorSection title="Highlights" collapsible>{highlightsFields}</EditorSection>
          <EditorSection title="Performers &amp; guests" collapsible>{performersFields}</EditorSection>
          <EditorSection title="Facilities" collapsible>{facilityFields}</EditorSection>
          <EditorSection title="Things to know" collapsible>{guidanceFields}</EditorSection>
        </fieldset>
        <aside className="grid min-w-0 gap-3 lg:sticky lg:top-5" aria-labelledby="event-preview-title">
          <h2 id="event-preview-title" className="text-2xl">Live preview</h2>
          <div className="event-poster card overflow-hidden">
            {previewPhoto ? <PhotoPreview photo={previewPhoto} label="Event cover preview" wide /> : (
              <div className="grid aspect-video place-items-center bg-gold/5 text-sm text-muted">Cover image preview</div>
            )}
            <div className="grid gap-2 p-4 lg:p-5">
              {isCategory(preview.category) && <p className="text-xs font-medium text-gold">{categories[preview.category].title}</p>}
              <h3 className="break-words text-2xl">{preview.name.trim() || 'Event name'}</h3>
              <p className="text-sm text-gold">{Number.isNaN(previewDate.getTime()) ? 'Date to be set' : eventDate.format(previewDate)}</p>
              <p className="break-words text-sm text-muted">{preview.venue_name.trim() || 'Venue to be set'}</p>
              <p className="font-semibold">{Number(preview.price) > 0 ? `${rupees.format(Number(preview.price))} / slot` : 'Free'}</p>
            </div>
          </div>
        </aside>
        <div className="sticky bottom-0 z-[1000] grid gap-2 rounded-xl border border-[#ded5c8] bg-[#fffaf4] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:col-span-2">
          {error && <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">{error}</p>}
          <p role="status" className={!progress ? 'sr-only' : 'text-muted'}>{progress}</p>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {!pending && <Link href="/admin" className="card px-4 py-2.5">Cancel</Link>}
            <button className="button justify-self-start" disabled={pending}>{pending ? 'Please wait…' : 'Save event'}</button>
          </div>
        </div>
      </form>
    </main>
  );
}
