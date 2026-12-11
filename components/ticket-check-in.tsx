'use client';

import { useActionState, useCallback, useEffect, useRef, useState } from 'react';
import { checkInTicketAction, type CheckInResult } from '../app/admin/events/actions';
import { parseTicketInput } from '../lib/ticket-parser';

function playScanTone(ok: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(ok ? 880 : 240, ctx.currentTime);
    if (ok) osc.frequency.setValueAtTime(1174, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
    osc.onended = () => void ctx.close().catch(() => {});
  } catch {
    // Ignore audio context blocks on restricted devices.
  }
}

let deniedAudio: HTMLAudioElement | null = null;

function getDeniedAudio() {
  if (typeof Audio === 'undefined') return null;
  if (!deniedAudio) {
    deniedAudio = new Audio('/denied.mp3');
    deniedAudio.preload = 'auto';
  }
  return deniedAudio;
}

function primeDeniedAudio() {
  try {
    getDeniedAudio()?.load();
  } catch {
    // Ignore audio preload restrictions.
  }
}

function playDeniedSound() {
  try {
    const audio = getDeniedAudio();
    if (!audio) {
      playScanTone(false);
      return;
    }
    audio.currentTime = 0;
    void audio.play().catch(() => playScanTone(false));
  } catch {
    playScanTone(false);
  }
}

export default function TicketCheckIn({ eventId }: { eventId: string }) {
  const action = checkInTicketAction.bind(null, eventId);
  const [state, formAction, pending] = useActionState<CheckInResult | null, FormData>(action, null);
  const [ticketCode, setTicketCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanHint, setScanHint] = useState('');

  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeScanRef = useRef(false);

  useEffect(() => {
    if (!state) return;
    if (state.ok) playScanTone(true);
    else playDeniedSound();
  }, [state]);

  const stopCamera = useCallback(() => {
    activeScanRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScanning(false);
    setScanHint('');
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  async function startCamera() {
    primeDeniedAudio();
    setScanError('');
    setScanHint('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('Camera access is unavailable in this browser (HTTPS or localhost is required).');
      return;
    }

    try {
      const [{ default: jsQR }, stream] = await Promise.all([
        import('jsqr'),
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        }),
      ]);

      streamRef.current = stream;
      activeScanRef.current = true;
      setScanning(true);

      // Wait a tick for the <video> element to mount before attaching stream.
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const video = videoRef.current;
      if (!video || !activeScanRef.current) {
        stopCamera();
        return;
      }

      video.srcObject = stream;
      await video.play();

      const canvas = canvasRef.current ?? document.createElement('canvas');
      canvasRef.current = canvas;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        stopCamera();
        setScanError('Could not initialize camera canvas.');
        return;
      }

      let lastScanAt = 0;
      const tick = (now: number) => {
        if (!activeScanRef.current) return;
        if (now - lastScanAt >= 120 && video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          lastScanAt = now;
          const scale = Math.min(1, 640 / video.videoWidth);
          const width = Math.max(1, Math.round(video.videoWidth * scale));
          const height = Math.max(1, Math.round(video.videoHeight * scale));
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          ctx.drawImage(video, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          const decoded = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
          if (decoded?.data) {
            const parsed = parseTicketInput(decoded.data);
            if (!parsed) {
              setScanHint('QR code detected, but it is not a Mark & Cruze ticket.');
            } else {
              stopCamera();
              setTicketCode(decoded.data);
              if (inputRef.current) inputRef.current.value = decoded.data;
              formRef.current?.requestSubmit();
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (error) {
      stopCamera();
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setScanError('Camera permission denied. Allow camera access in your browser settings or enter the MC-... ref manually.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setScanError('No camera was found on this device. Enter the MC-... booking ref manually.');
      } else {
        setScanError('Could not start the camera. Enter the MC-... booking ref manually.');
      }
    }
  }

  return (
    <section className="card grid gap-4 p-5" aria-labelledby="check-in-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="check-in-heading" className="text-xl">Venue ticket check-in</h2>
          <p className="mt-1 text-sm text-muted">
            Scan an attendee&apos;s QR code with your phone or webcam, or enter a booking reference (e.g. MC-AB12CD34EF).
          </p>
        </div>
        <button
          type="button"
          className={scanning ? 'card px-4 py-2.5 text-sm font-semibold' : 'button'}
          onClick={scanning ? stopCamera : startCamera}
          disabled={pending}
        >
          {scanning ? 'Stop camera' : 'Scan QR with Camera'}
        </button>
      </div>

      {scanning && (
        <div className="grid gap-2 rounded-xl border border-[#ded5c8] bg-black p-3 text-white">
          <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-lg">
            <video ref={videoRef} playsInline muted autoPlay className="aspect-video w-full object-cover" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative size-44 sm:size-48">
                <span className="absolute top-0 left-0 size-7 rounded-tl-lg border-t-4 border-l-4 border-gold" />
                <span className="absolute top-0 right-0 size-7 rounded-tr-lg border-t-4 border-r-4 border-gold" />
                <span className="absolute bottom-0 left-0 size-7 rounded-bl-lg border-b-4 border-l-4 border-gold" />
                <span className="absolute right-0 bottom-0 size-7 rounded-br-lg border-r-4 border-b-4 border-gold" />
              </div>
            </div>
          </div>
          <p role="status" className="text-center text-xs text-white/80">
            {scanHint || 'Align the QR code inside the gold frame — check-in runs automatically.'}
          </p>
        </div>
      )}

      {scanError && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm font-medium text-red-900">
          {scanError}
        </p>
      )}

      <form ref={formRef} action={formAction} onSubmit={primeDeniedAudio} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
        <label className="grid gap-1 text-sm font-medium">
          Ticket QR text or booking ref
          <textarea
            ref={inputRef}
            className="discovery-field min-h-11 resize-y"
            name="ticket_code"
            rows={1}
            required
            value={ticketCode}
            onChange={(event) => setTicketCode(event.target.value)}
            placeholder="MC-... or full QR payload"
          />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Slots
          <input className="discovery-field" name="count" type="number" min={1} max={10} defaultValue={1} required />
        </label>
        <div className="flex items-end">
          <button className="button w-full sm:w-auto" type="submit" disabled={pending}>
            {pending ? 'Checking…' : 'Check in'}
          </button>
        </div>
      </form>

      {state && (
        <p
          role={state.ok ? 'status' : 'alert'}
          className={`rounded-lg border p-3 text-sm font-semibold ${
            state.ok
              ? 'border-emerald-300 bg-emerald-100 text-emerald-950'
              : 'border-red-300 bg-red-100 text-red-900'
          }`}
        >
          {state.message}
        </p>
      )}
    </section>
  );
}
