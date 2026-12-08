-- Run once after supabase/schema.sql.
begin;

alter table public.events
  add column category text check (category in ('sports-marathons', 'fitness-gym', 'corporate', 'lifestyle-entertainment')),
  add column cover_image text,
  add column gates_open text,
  add column highlights jsonb not null default '[]' check (jsonb_typeof(highlights) = 'array' and jsonb_array_length(highlights) <= 3),
  add column performers jsonb not null default '[]' check (jsonb_typeof(performers) = 'array' and jsonb_array_length(performers) <= 10),
  add column facilities text[] not null default '{}',
  add column facilities_note text,
  add column things_to_know text[] not null default '{}' check (cardinality(things_to_know) <= 10),
  add column terms text not null default '',
  drop constraint if exists events_images_check,
  add constraint events_images_check check (cardinality(images) <= 10);

commit;
