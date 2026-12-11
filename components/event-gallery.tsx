'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';

export default function EventGallery({ images, eventName }: { images: string[]; eventName: string }) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  function open(photo: number, button: HTMLButtonElement) {
    setIndex(photo);
    opener.current = button;
    dialog.current?.showModal();
  }

  function move(offset: number) {
    setIndex((current) => (current + offset + images.length) % images.length);
  }

  return (
    <section className="grid gap-3" aria-label="Event photos">
      <div className="grid grid-cols-4 gap-2">
        {images.slice(0, 4).map((url, photo) => (
          <button className="relative aspect-video overflow-hidden rounded-lg" key={photo} type="button"
            onClick={(event) => open(photo, event.currentTarget)} aria-label={`View photo ${photo + 1} of ${images.length}`}>
            <Image src={url} alt="" fill sizes="(min-width: 1024px) 220px, 25vw" className="photo-blend object-cover" />
          </button>
        ))}
      </div>
      <button className="card justify-self-start px-4 py-2" type="button" onClick={(event) => open(0, event.currentTarget)}>
        Show all {images.length} {images.length === 1 ? 'photo' : 'photos'}
      </button>
      <dialog ref={dialog} aria-label={`${eventName} photo gallery`}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-black text-white backdrop:bg-black"
        onClose={() => opener.current?.focus()}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}>
        <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-3 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" autoFocus className="card self-end px-4 py-2" onClick={() => dialog.current?.close()}>Close</button>
          <div className="relative min-h-0 flex-1">
            <Image src={images[index]} alt={`${eventName}, photo ${index + 1}`} fill sizes="(min-width: 1152px) 1120px, 100vw" className="object-contain" />
          </div>
          <div className="flex items-center justify-center gap-4">
            <button type="button" className="card px-3 py-2 disabled:opacity-50" disabled={images.length < 2}
              aria-label="Previous photo" onClick={() => move(-1)}>←</button>
            <span role="status">{index + 1} of {images.length}</span>
            <button type="button" className="card px-3 py-2 disabled:opacity-50" disabled={images.length < 2}
              aria-label="Next photo" onClick={() => move(1)}>→</button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
