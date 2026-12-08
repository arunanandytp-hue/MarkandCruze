-- Run supabase/migrations/*.sql in order after this file.

begin;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  event_date timestamptz not null,
  venue_name text not null check (btrim(venue_name) <> ''),
  address text not null check (btrim(address) <> ''),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  description text not null default '',
  price integer not null check (price >= 0),
  total_slots integer check (total_slots >= 0),
  images text[] not null default '{}' check (cardinality(images) <= 5),
  created_at timestamptz not null default now()
);

create index events_event_date_idx on public.events (event_date);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete restrict,
  name text not null check (btrim(name) <> ''),
  email text not null check (btrim(email) <> ''),
  phone text not null check (btrim(phone) <> ''),
  slots integer not null check (slots between 1 and 10),
  amount integer not null check (amount >= 0),
  amount_per_slot integer not null check (amount_per_slot >= 0),
  booking_ref text not null unique
    default ('MC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  public_token uuid not null unique default gen_random_uuid(),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  confirmation_sent_at timestamptz,
  created_at timestamptz not null default now(),
  check (amount = amount_per_slot::bigint * slots)
);

create index bookings_event_status_created_idx
  on public.bookings (event_id, status, created_at);

alter table public.events enable row level security;
alter table public.bookings enable row level security;

revoke all on public.events, public.bookings from public, anon, authenticated;
grant select on public.events to anon, authenticated;
grant select, insert, update, delete on public.events, public.bookings to service_role;

create policy "Anyone can read events"
  on public.events for select to anon, authenticated using (true);

-- Server actions authorize event and image writes against ADMIN_EMAILS.
-- The service role performs those writes. Browser sessions have read access only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-images', 'event-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

commit;
