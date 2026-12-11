-- Run once after supabase/migrations/003_booking_rpc.sql.
begin;

-- 1. Optimistic locking timestamp on events
alter table public.events
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- 2. Extend bookings for refunds, atomic email claims, and venue check-in
alter table public.bookings
  drop constraint if exists bookings_status_check,
  add constraint bookings_status_check
    check (status in ('pending', 'paid', 'failed', 'expired', 'refund_pending', 'refunded')),
  add column if not exists razorpay_refund_id text unique,
  add column if not exists refunded_at timestamptz,
  add column if not exists refund_reason text,
  add column if not exists confirmation_claim_id uuid,
  add column if not exists confirmation_claimed_at timestamptz,
  add column if not exists confirmation_email_id text,
  add column if not exists last_email_error text,
  add column if not exists checked_in_slots integer not null default 0 check (checked_in_slots >= 0),
  add column if not exists checked_in_at timestamptz;

alter table public.bookings
  drop constraint if exists bookings_checked_in_slots_check,
  add constraint bookings_checked_in_slots_check check (checked_in_slots <= slots);

create index if not exists bookings_status_created_idx
  on public.bookings (status, created_at);

create index if not exists bookings_event_created_idx
  on public.bookings (event_id, created_at desc);

-- 3. Postgres-backed rate limiting (serverless-safe, zero external dependencies)
create table if not exists public.booking_rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count integer not null check (count >= 0)
);

alter table public.booking_rate_limits enable row level security;
revoke all on public.booking_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.booking_rate_limits to service_role;

create or replace function public.check_booking_rate_limit(
  p_key text,
  p_window_seconds integer,
  p_max_requests integer,
  p_now timestamptz default clock_timestamp()
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_count integer;
begin
  if p_window_seconds <= 0 or p_max_requests <= 0 then
    return false;
  end if;

  insert into public.booking_rate_limits as r (key, window_start, count)
  values (p_key, p_now, 1)
  on conflict (key) do update set
    window_start = case
      when r.window_start <= p_now - make_interval(secs => p_window_seconds) then p_now
      else r.window_start
    end,
    count = case
      when r.window_start <= p_now - make_interval(secs => p_window_seconds) then 1
      else r.count + 1
    end
  returning count into current_count;

  -- Opportunistically prune expired rate-limit entries
  if current_count = 1 then
    delete from public.booking_rate_limits
    where window_start <= p_now - interval '1 day';
  end if;

  return current_count <= p_max_requests;
end;
$$;

-- 4. Expire stale pending holds
create or replace function public.expire_stale_pending_bookings(p_now timestamptz default clock_timestamp())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  update public.bookings
  set status = 'expired'
  where status = 'pending'
    and created_at <= p_now - interval '15 minutes';
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

-- 5. Confirm booking by token or Razorpay order_id (supports verify + webhook + expired hold recovery)
create or replace function public.confirm_event_booking(
  p_token uuid,
  p_order_id text,
  p_payment_id text,
  p_amount_paise bigint
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
  checked_at timestamptz;
  available bigint;
begin
  select * into booking from public.bookings where public_token = p_token;
  if not found then
    raise exception using errcode = 'P0001', message = 'booking_not_found';
  end if;

  perform 1 from public.events where id = booking.event_id for update;
  select * into booking from public.bookings where public_token = p_token for update;

  if not found or booking.razorpay_order_id is distinct from p_order_id
    or p_order_id is null or p_payment_id is null or booking.amount <= 0
    or booking.amount::bigint * 100 is distinct from p_amount_paise then
    raise exception using errcode = 'P0001', message = 'payment_mismatch';
  end if;

  if booking.status = 'paid' and booking.razorpay_payment_id = p_payment_id then
    return booking;
  end if;

  if booking.status in ('refund_pending', 'refunded') then
    raise exception using errcode = 'P0001', message = 'booking_refunded';
  end if;

  if booking.status not in ('pending', 'expired') then
    raise exception using errcode = 'P0001', message = 'booking_unavailable';
  end if;

  checked_at := clock_timestamp();
  if booking.status = 'expired' or booking.created_at <= checked_at - interval '15 minutes' then
    available := public.booking_slots_left(booking.event_id, checked_at);
    if available is not null and available < booking.slots then
      raise exception using errcode = 'P0001', message = 'late_payment_capacity';
    end if;
  end if;

  update public.bookings
  set status = 'paid', razorpay_payment_id = p_payment_id
  where id = booking.id
  returning * into booking;

  return booking;
end;
$$;

create or replace function public.confirm_event_booking_by_order(
  p_order_id text,
  p_payment_id text,
  p_amount_paise bigint
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  token uuid;
begin
  select public_token into token from public.bookings where razorpay_order_id = p_order_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'booking_not_found';
  end if;
  return public.confirm_event_booking(token, p_order_id, p_payment_id, p_amount_paise);
end;
$$;

-- 6. Atomic confirmation email claim/completion helpers
create or replace function public.claim_booking_confirmation_email(
  p_booking_id uuid,
  p_claim_id uuid,
  p_force boolean default false
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
  now_ts timestamptz := clock_timestamp();
begin
  select * into booking from public.bookings where id = p_booking_id for update;
  if not found or booking.status <> 'paid' then
    return null;
  end if;

  if not p_force then
    if booking.confirmation_sent_at is not null then
      return null;
    end if;
    if booking.confirmation_claimed_at is not null
      and booking.confirmation_claimed_at > now_ts - interval '2 minutes' then
      return null;
    end if;
  end if;

  update public.bookings
  set confirmation_claim_id = p_claim_id,
      confirmation_claimed_at = now_ts,
      last_email_error = null
  where id = p_booking_id
  returning * into booking;

  return booking;
end;
$$;

create or replace function public.complete_booking_confirmation_email(
  p_booking_id uuid,
  p_claim_id uuid,
  p_email_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bookings
  set confirmation_sent_at = coalesce(confirmation_sent_at, clock_timestamp()),
      confirmation_email_id = coalesce(p_email_id, confirmation_email_id),
      confirmation_claimed_at = null,
      last_email_error = null
  where id = p_booking_id
    and confirmation_claim_id = p_claim_id;
end;
$$;

create or replace function public.fail_booking_confirmation_email(
  p_booking_id uuid,
  p_claim_id uuid,
  p_error text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bookings
  set confirmation_claimed_at = null,
      last_email_error = left(coalesce(p_error, 'Email delivery failed'), 500)
  where id = p_booking_id
    and confirmation_claim_id = p_claim_id;
end;
$$;

-- 7. Homepage event listing with live slots_left in one query
create or replace function public.list_events_with_slots(p_now timestamptz default clock_timestamp())
returns table (
  id uuid,
  name text,
  event_date timestamptz,
  venue_name text,
  address text,
  lat double precision,
  lng double precision,
  description text,
  price integer,
  total_slots integer,
  images text[],
  created_at timestamptz,
  updated_at timestamptz,
  category text,
  cover_image text,
  gates_open text,
  highlights jsonb,
  performers jsonb,
  facilities text[],
  facilities_note text,
  things_to_know text[],
  terms text,
  slots_left bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id, e.name, e.event_date, e.venue_name, e.address, e.lat, e.lng,
    e.description, e.price, e.total_slots, e.images, e.created_at, e.updated_at,
    e.category, e.cover_image, e.gates_open, e.highlights, e.performers,
    e.facilities, e.facilities_note, e.things_to_know, e.terms,
    case
      when e.total_slots is null then null
      else greatest(0::bigint, e.total_slots - coalesce((
        select sum(b.slots)
        from public.bookings b
        where b.event_id = e.id
          and (b.status = 'paid' or (b.status = 'pending' and b.created_at > p_now - interval '15 minutes'))
      ), 0))
    end as slots_left
  from public.events e
  order by e.event_date;
$$;

-- 8. Ticket check-in helper for venue staff
create or replace function public.check_in_booking_ticket(
  p_event_id uuid,
  p_booking_ref text,
  p_count integer default 1
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
begin
  if p_count is null or p_count < 1 then
    raise exception using errcode = 'P0001', message = 'invalid_check_in_count';
  end if;

  select * into booking
  from public.bookings
  where event_id = p_event_id
    and upper(booking_ref) = upper(btrim(p_booking_ref))
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'booking_not_found';
  end if;

  if booking.status <> 'paid' then
    raise exception using errcode = 'P0001', message = 'booking_not_paid';
  end if;

  if booking.checked_in_slots + p_count > booking.slots then
    raise exception using errcode = 'P0001', message = 'already_checked_in';
  end if;

  update public.bookings
  set checked_in_slots = checked_in_slots + p_count,
      checked_in_at = clock_timestamp()
  where id = booking.id
  returning * into booking;

  return booking;
end;
$$;

-- Permissions: service_role only for all privileged RPCs
revoke execute on function
  public.check_booking_rate_limit(text, integer, integer, timestamptz),
  public.expire_stale_pending_bookings(timestamptz),
  public.confirm_event_booking(uuid, text, text, bigint),
  public.confirm_event_booking_by_order(text, text, bigint),
  public.claim_booking_confirmation_email(uuid, uuid, boolean),
  public.complete_booking_confirmation_email(uuid, uuid, text),
  public.fail_booking_confirmation_email(uuid, uuid, text),
  public.list_events_with_slots(timestamptz),
  public.check_in_booking_ticket(uuid, text, integer)
from public, anon, authenticated;

grant execute on function
  public.check_booking_rate_limit(text, integer, integer, timestamptz),
  public.expire_stale_pending_bookings(timestamptz),
  public.confirm_event_booking(uuid, text, text, bigint),
  public.confirm_event_booking_by_order(text, text, bigint),
  public.claim_booking_confirmation_email(uuid, uuid, boolean),
  public.complete_booking_confirmation_email(uuid, uuid, text),
  public.fail_booking_confirmation_email(uuid, uuid, text),
  public.list_events_with_slots(timestamptz),
  public.check_in_booking_ticket(uuid, text, integer)
to service_role;

commit;
