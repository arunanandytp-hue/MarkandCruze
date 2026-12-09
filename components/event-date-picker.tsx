'use client';

import { useId, useRef, useState } from 'react';

const dateLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const indiaDay = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Asia/Kolkata' });
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (value: number) => String(value).padStart(2, '0');
const monthStart = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));

export default function EventDatePicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [date, setDate] = useState('');
  const [month, setMonth] = useState(() => monthStart(new Date(indiaDay.format(new Date()) + 'T00:00:00Z')));
  const [hour, setHour] = useState('9');
  const [minute, setMinute] = useState('00');
  const [period, setPeriod] = useState('AM');

  function open() {
    const today = indiaDay.format(new Date());
    const [savedDate, savedTime = '09:00'] = value.split('T');
    const [hours, minutes] = savedTime.split(':').map(Number);
    setDate(savedDate || today);
    setMonth(monthStart(new Date((savedDate || today) + 'T00:00:00Z')));
    setHour(String(hours % 12 || 12));
    setMinute(pad(minutes));
    setPeriod(hours >= 12 ? 'PM' : 'AM');
    dialog.current?.showModal();
  }

  function moveMonth(offset: number) {
    setMonth((current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + offset, 1)));
  }

  const year = month.getUTCFullYear();
  const monthIndex = month.getUTCMonth();
  const firstColumn = (month.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const today = indiaDay.format(new Date());

  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={titleId + '-trigger'}>Date and time (IST)</label>
      <input type="hidden" name="event_date" value={value} />
      <button id={titleId + '-trigger'} ref={trigger} type="button" data-event-date-trigger
        aria-haspopup="dialog" onClick={open}
        className="card flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left">
        <span className={value ? '' : 'text-muted'}>{value ? dateLabel.format(new Date(value + ':00Z')) : 'Choose date and time'}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="size-5 shrink-0 text-gold">
          <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18" />
        </svg>
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} onClose={() => trigger.current?.focus()}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-auto rounded-2xl border border-white/15 bg-[#191713] p-4 text-white shadow-2xl backdrop:bg-black/65 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-xl">Choose date and time</h2>
          <button type="button" autoFocus className="card size-10 text-xl" aria-label="Close calendar" onClick={() => dialog.current?.close()}>×</button>
        </div>
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label="Previous month" className="card size-10 text-xl" onClick={() => moveMonth(-1)}>‹</button>
          <p className="font-semibold" aria-live="polite">{monthLabel.format(month)}</p>
          <button type="button" aria-label="Next month" className="card size-10 text-xl" onClick={() => moveMonth(1)}>›</button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center" role="group" aria-label="Calendar dates">
          {weekdays.map((day) => <span key={day} className="py-1 text-xs font-medium text-muted">{day}</span>)}
          {Array.from({ length: firstColumn }, (_, index) => <span key={`blank-${index}`} />)}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1;
            const iso = `${year}-${pad(monthIndex + 1)}-${pad(day)}`;
            const chosen = date === iso;
            return <button key={day} type="button" aria-label={dayLabel.format(new Date(iso + 'T00:00:00Z'))}
              aria-pressed={chosen} aria-current={iso === today ? 'date' : undefined} onClick={() => setDate(iso)}
              className={`min-h-9 rounded-lg text-sm ${chosen ? 'bg-gold font-semibold text-black' : iso === today ? 'border border-gold/60 text-gold hover:bg-white/10' : 'hover:bg-white/10'}`}>
              {day}
            </button>;
          })}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-4">
          <label className="grid gap-1 text-sm text-muted">Hour
            <select value={hour} onChange={(event) => setHour(event.target.value)} className="card min-h-10 p-2 text-white">
              {Array.from({ length: 12 }, (_, index) => <option key={index}>{index + 1}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-muted">Minute
            <select value={minute} onChange={(event) => setMinute(event.target.value)} className="card min-h-10 p-2 text-white">
              {Array.from({ length: 60 }, (_, index) => <option key={index}>{pad(index)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm text-muted">Period (IST)
            <select value={period} onChange={(event) => setPeriod(event.target.value)} className="card min-h-10 p-2 text-white">
              <option>AM</option><option>PM</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" className="card px-3 py-2 text-sm" onClick={() => {
            setDate(today);
            setMonth(monthStart(new Date(today + 'T00:00:00Z')));
          }}>Today</button>
          <button type="button" className="button" onClick={() => {
            const hours = Number(hour) % 12 + (period === 'PM' ? 12 : 0);
            onChange(`${date}T${pad(hours)}:${minute}`);
            dialog.current?.close();
          }}>Apply</button>
        </div>
      </dialog>
    </div>
  );
}
