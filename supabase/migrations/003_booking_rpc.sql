-- Run once after supabase/migrations/002_event_details.sql.
-- These functions are called by the server with the service role.
begin;

create function public.booking_slots_left(p_event_id uuid, p_now timestamptz default clock_timestamp())
returns bigint
language sql stable security definer set search_path = ''
as $$
  select case when e.total_slots is null then null else greatest(0, e.total_slots - (
    select coalesce(sum(b.slots), 0)
    from public.bookings b where b.event_id = e.id
      and (b.status = 'paid' or (b.status = 'pending' and b.created_at > p_now - interval '15 minutes'))
  )) end
  from public.events e where e.id = p_event_id;
$$;

create function public.reserve_event_booking(
  p_event_id uuid, p_name text, p_email text, p_phone text, p_slots integer,
  p_cutoff_hours integer, p_payments_configured boolean
)
returns public.bookings
language plpgsql security definer set search_path = ''
as $$
declare
  event_row public.events;
  booking public.bookings;
  checked_at timestamptz;
  available bigint;
begin
  select * into event_row from public.events where id = p_event_id for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'event_not_found';
  end if;
  checked_at := clock_timestamp();
  if checked_at >= event_row.event_date - make_interval(hours => p_cutoff_hours) then
    raise exception using errcode = 'P0001', message = 'booking_closed';
  end if;
  if p_slots is null or p_slots not between 1 and 10 then
    raise exception using errcode = 'P0001', message = 'invalid_slots';
  end if;
  available := public.booking_slots_left(p_event_id, checked_at);
  if available is not null and available < p_slots then
    raise exception using errcode = 'P0001', message = 'insufficient_slots';
  end if;
  if event_row.price > 0 and not p_payments_configured then
    raise exception using errcode = 'P0001', message = 'payments_unconfigured';
  end if;

  insert into public.bookings (event_id, name, email, phone, slots, amount, amount_per_slot, status, created_at)
  values (p_event_id, p_name, p_email, p_phone, p_slots, event_row.price * p_slots,
    event_row.price, case when event_row.price = 0 then 'paid' else 'pending' end, checked_at)
  returning * into booking;
  return booking;
end;
$$;

create function public.confirm_event_booking(p_token uuid, p_order_id text, p_payment_id text, p_amount_paise bigint)
returns public.bookings
language plpgsql security definer set search_path = ''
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
  -- Use the same event-first lock order as reservations.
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
  if booking.status <> 'pending' then
    raise exception using errcode = 'P0001', message = 'booking_unavailable';
  end if;
  checked_at := clock_timestamp();
  if booking.created_at <= checked_at - interval '15 minutes' then
    available := public.booking_slots_left(booking.event_id, checked_at);
    if available is not null and available < booking.slots then
      raise exception using errcode = 'P0001', message = 'late_payment_capacity';
    end if;
  end if;
  update public.bookings set status = 'paid', razorpay_payment_id = p_payment_id
    where id = booking.id returning * into booking;
  return booking;
end;
$$;

revoke execute on function public.booking_slots_left(uuid, timestamptz),
  public.reserve_event_booking(uuid, text, text, text, integer, integer, boolean),
  public.confirm_event_booking(uuid, text, text, bigint) from public, anon, authenticated;
grant execute on function public.booking_slots_left(uuid, timestamptz),
  public.reserve_event_booking(uuid, text, text, text, integer, integer, boolean),
  public.confirm_event_booking(uuid, text, text, bigint) to service_role;

commit;
