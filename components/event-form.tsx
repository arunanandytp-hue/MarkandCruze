'use client';

import { createClient } from '@supabase/supabase-js';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { discardEventUploads, saveEvent, signEventUploads } from '../app/admin/events/actions';
import type { EventRecord } from '../lib/event-data';
import { categories, facilities, highlightIcons } from '../lib/event-details';
import type { ImageFolder } from '../lib/event-validation';
import { supabaseSettings } from '../lib/supabase/settings';
import LocationPicker from './location-picker';

const dateField = (date: string) => new Date(Date.parse(date) + 330 * 60000).toISOString().slice(0, 16);

type Photo = string | File | null;

const acceptImages = 'image/jpeg,image/png,image/webp';
const imageError = 'Choose JPEG, PNG or WebP images up to 5 MB each.';

function isValidPhoto(file: File) {
  return acceptImages.split(',').includes(file.type) && file.size > 0 && file.size <= 5 * 1024 * 1024;
}

function PhotoPreview({ photo, label }: { photo: Exclude<Photo, null>; label: string }) {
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
  return src && <Image src={src} width={160} height={90} alt={label} unoptimized className="aspect-video rounded-lg object-cover" />;
}

function PhotoField({ label, photo, onChange }: { label: string; photo: Photo; onChange: (photo: Photo) => void }) {
  const [error, setError] = useState('');
  return (
    <div className="grid gap-2">
      <label className="grid gap-1">{label}
        <input className="card min-w-0 p-2" type="file" accept={acceptImages} onChange={(event) => {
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

const field = 'card min-w-0 p-2';
const control = 'card px-3 py-2 disabled:opacity-50';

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

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <fieldset disabled={pending} className="grid min-w-0 gap-4">
        <section className="grid gap-4" aria-labelledby="event-basics">
        <h2 id="event-basics" className="text-2xl">Event basics</h2>
        <label className="grid gap-1">Event name
          <input className="card p-2" name="name" required maxLength={150} defaultValue={event?.name} />
        </label>
        <label className="grid gap-1">Date and time (IST)
          <input className="card p-2" name="event_date" type="datetime-local" required defaultValue={event && dateField(event.event_date)} />
        </label>
        <label className="grid gap-1">Category
          <select className={field} name="category" required defaultValue={event?.category ?? ''}>
            <option value="" disabled>Select a category</option>
            {Object.entries(categories).map(([key, { title }]) => <option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Gates open
          <input className={field} name="gates_open" maxLength={60} placeholder="Gates open at 4 PM" defaultValue={event?.gates_open ?? ''} />
        </label>
        <label className="grid gap-1">Venue name
          <input className="card p-2" name="venue_name" required maxLength={150} defaultValue={event?.venue_name} />
        </label>
        <LocationPicker event={event} />
        <label className="grid gap-1">Description
          <textarea className="card p-2" name="description" maxLength={5000} defaultValue={event?.description} />
        </label>
        <label className="grid gap-1">Price per slot (₹)
          <input className="card p-2" name="price" type="number" min={0} max={2147483647} required defaultValue={event?.price ?? 0} />
        </label>
        <label className="grid gap-1">Total slots (leave blank for unlimited)
          <input className="card p-2" name="total_slots" type="number" min={0} max={2147483647} defaultValue={event?.total_slots ?? ''} />
        </label>
        </section>
        <section aria-labelledby="event-media" className="grid gap-4">
          <h2 id="event-media" className="text-2xl">Event images</h2>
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
        </section>
        <section aria-labelledby="event-highlights" className="grid gap-3">
          <h2 id="event-highlights" className="text-2xl">Highlights</h2>
          {highlights.map(({ id, icon, title, text }, index) => <fieldset className="card grid gap-3 p-3" key={id}>
            <legend>Highlight {index + 1}</legend>
            <label className="grid gap-1">Icon
              <select className={field} name="highlight_icon" defaultValue={icon}>
                {highlightIcons.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label className="grid gap-1">Title<input className={field} name="highlight_title" required maxLength={40} defaultValue={title} /></label>
            <label className="grid gap-1">Text<textarea className={field} name="highlight_text" required maxLength={160} defaultValue={text} /></label>
            <button type="button" className={control + ' justify-self-start'} onClick={() => setHighlights(highlights.filter((item) => item.id !== id))}>Remove highlight</button>
          </fieldset>)}
          <button type="button" className={control + ' justify-self-start'} disabled={highlights.length >= 3}
            onClick={() => setHighlights([...highlights, { id: newId(), icon: highlightIcons[0], title: '', text: '' }])}>Add highlight</button>
        </section>
        <section aria-labelledby="event-performers" className="grid gap-3">
          <h2 id="event-performers" className="text-2xl">Performers &amp; guests</h2>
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
        </section>
        <fieldset className="grid gap-3">
          <legend className="mb-2 text-2xl">Facilities</legend>
          {Object.entries(facilities).map(([key, { label }]) => <label key={key} className="flex gap-2">
            <input type="checkbox" name="facilities" value={key} defaultChecked={event?.facilities.some((value) => value === key)} /> {label}
          </label>)}
          <label className="grid gap-1">Facilities note
            <textarea className={field} name="facilities_note" maxLength={200} defaultValue={event?.facilities_note ?? ''} />
          </label>
        </fieldset>
        <section aria-labelledby="event-guidance" className="grid gap-3">
          <h2 id="event-guidance" className="text-2xl">Things to know</h2>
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
        </section>
      </fieldset>
      {error && <p role="alert" className="text-gold">{error}</p>}
      <p role="status" className="text-muted">{progress}</p>
      <button className="button justify-self-start" disabled={pending}>{pending ? 'Please wait…' : 'Save event'}</button>
    </form>
  );
}
