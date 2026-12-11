-- Run once after supabase/migrations/004_production_readiness.sql.
begin;

alter table public.bookings
  add column if not exists checked_in_slot_numbers integer[] not null default '{}';

-- Backfill existing checked-in bookings sequentially so already-entered slots stay marked.
update public.bookings
set checked_in_slot_numbers = (
  select coalesce(array_agg(gs), '{}')
  from generate_series(1, checked_in_slots) as gs
)
where checked_in_slots > 0
  and cardinality(checked_in_slot_numbers) = 0;

drop function if exists public.check_in_booking_ticket(uuid, text, integer);

create or replace function public.check_in_booking_ticket(
  p_event_id uuid,
  p_booking_ref text,
  p_count integer default 1,
  p_slot_number integer default null
)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings;
  next_slots integer[];
  candidate integer;
begin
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

  if p_slot_number is not null then
    if p_slot_number < 1 or p_slot_number > booking.slots then
      raise exception using errcode = 'P0001', message = 'invalid_slot_number';
    end if;

    if p_slot_number = any(booking.checked_in_slot_numbers)
      or booking.checked_in_slots >= booking.slots then
      raise exception using errcode = 'P0001', message = 'already_checked_in', detail = booking.name;
    end if;

    next_slots := array_append(booking.checked_in_slot_numbers, p_slot_number);

    update public.bookings
    set checked_in_slot_numbers = next_slots,
        checked_in_slots = cardinality(next_slots),
        checked_in_at = clock_timestamp()
    where id = booking.id
    returning * into booking;

    return booking;
  end if;

  if p_count is null or p_count < 1 then
    raise exception using errcode = 'P0001', message = 'invalid_check_in_count';
  end if;

  if booking.checked_in_slots + p_count > booking.slots then
    raise exception using errcode = 'P0001', message = 'already_checked_in', detail = booking.name;
  end if;

  next_slots := booking.checked_in_slot_numbers;
  for candidate in 1..booking.slots loop
    exit when cardinality(next_slots) >= booking.checked_in_slots + p_count;
    if not (candidate = any(next_slots)) then
      next_slots := array_append(next_slots, candidate);
    end if;
  end loop;

  update public.bookings
  set checked_in_slot_numbers = next_slots,
      checked_in_slots = cardinality(next_slots),
      checked_in_at = clock_timestamp()
  where id = booking.id
  returning * into booking;

  return booking;
end;
$$;

revoke execute on function public.check_in_booking_ticket(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.check_in_booking_ticket(uuid, text, integer, integer)
  to service_role;

commit;
