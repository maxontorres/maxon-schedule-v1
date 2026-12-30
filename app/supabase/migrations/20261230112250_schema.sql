-- One owner per row: every table carries user_id, and RLS limits each row to that user.
create schema if not exists private;
grant usage on schema private to authenticated;

-- Once a second factor is set up, a password alone (aal1) can no longer read or write anything.
create function private.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified');
$$;
revoke all on function private.mfa_ok() from public, anon;
grant execute on function private.mfa_ok() to authenticated;

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  timezone text not null default 'Asia/Vientiane',
  timezone_label text not null default 'Vientiane'
);
create table public.nutrition_content (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  plates jsonb not null default '[]',
  food_groups jsonb not null default '[]',
  nutrition jsonb not null default '[]'
);
create table public.holidays (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  name text not null check (btrim(name) <> ''),
  primary key (user_id, date)
);
create table public.maid_days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  primary key (user_id, date)
);
create table public.places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (btrim(name) <> ''),
  unique (user_id, slug)
);
create table public.sections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  slug text not null check (slug ~ '^phase-[a-z0-9-]+$'),
  title text not null check (btrim(title) <> ''),
  position int not null default 0,
  unique (user_id, slug)
);
-- Weekdays are 0 (Sunday) to 6 (Saturday). An end before the start runs into the next day.
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  section_id uuid not null references public.sections on delete cascade,
  place_id uuid references public.places on delete set null,
  slug text not null check (slug ~ '^activity-[a-z0-9-]+$'),
  title text not null check (btrim(title) <> ''),
  start_time time not null,
  end_time time not null,
  days smallint[] not null check (cardinality(days) > 0 and days <@ array[0,1,2,3,4,5,6]::smallint[]),
  icon text not null check (icon ~ '^[a-z-]+$'),
  color text not null check (color in ('amber', 'mint', 'blue', 'lavender')),
  note text,
  time_label text,
  optional boolean not null default false,
  show_end boolean not null default false,
  training boolean not null default false,
  class_days_only boolean not null default false,
  now_only boolean not null default false,
  position int not null default 0,
  unique (user_id, slug),
  check (start_time <> end_time)
);
create table public.activity_closures (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  activity_id uuid not null references public.activities on delete cascade,
  date date not null,
  primary key (activity_id, date)
);
create table public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  file_path text not null, -- inside the user's folder of the private "books" bucket
  audio jsonb not null default '[]' -- [{title, tracks: [{file, page?}]}]
);
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  activity_id uuid not null references public.activities on delete cascade,
  book_id uuid references public.books on delete set null,
  name text not null check (btrim(name) <> ''),
  room text,
  days smallint[] not null check (cardinality(days) > 0 and days <@ array[0,1,2,3,4,5,6]::smallint[]),
  start_date date not null,
  final_exam_date date check (final_exam_date >= start_date), -- null: still pending
  position int not null default 0
);
create table public.class_lessons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  date date not null,
  title text not null check (btrim(title) <> '')
);
create table public.students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  name text not null check (btrim(name) <> ''),
  position int not null default 0
);
create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  class_id uuid not null references public.classes on delete cascade,
  title text not null check (btrim(title) <> ''),
  date date,
  position int not null default 0
);
create table public.marks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  assignment_id uuid not null references public.assignments on delete cascade,
  student_id uuid not null references public.students on delete cascade,
  mark text not null check (mark <> ''),
  primary key (assignment_id, student_id)
);
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (btrim(name) <> ''),
  unique (user_id, name)
);
-- A plan without a start date is the undated reference routine.
create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  activity_id uuid not null references public.activities on delete cascade,
  title text not null check (btrim(title) <> ''),
  start_date date,
  end_date date check (end_date >= start_date),
  notes text[] not null default '{}'
);
create table public.plan_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  plan_id uuid not null references public.workout_plans on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  name text not null,
  icon text,
  warmup text,
  duration text,
  priority text,
  optional boolean not null default false,
  unique (plan_id, weekday)
);
-- load is what the user reads and types ("10 kg/side", "Setting 60", "Bodyweight").
-- load_value and load_unit are worked out from it, so they can never disagree.
create table public.plan_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  workout_id uuid not null references public.plan_workouts on delete cascade,
  exercise_id uuid not null references public.exercises on delete restrict,
  position int not null default 0,
  load text, change text, sets text, rest text, transition text, tip text,
  load_value numeric generated always as (substring(btrim(load) from '(?i)^(?:setting\s+)?(\d+(?:\.\d+)?)\s*(?:kg(?:/(?:side|hand)| total)?)?$')::numeric) stored,
  load_unit text generated always as (case when btrim(load) ~* '^setting\s+\d' then 'setting' else lower(substring(btrim(load) from '(?i)^\d+(?:\.\d+)?\s*(kg(?:/(?:side|hand)| total)?)$')) end) stored
);
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  note text,
  unique (user_id, date)
);
create table public.exercise_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  session_id uuid not null references public.workout_sessions on delete cascade,
  exercise_id uuid not null references public.exercises on delete restrict,
  load text,
  reps text,
  effort text check (effort in ('easy', 'moderate')),
  note text,
  load_value numeric generated always as (substring(btrim(load) from '(?i)^(?:setting\s+)?(\d+(?:\.\d+)?)\s*(?:kg(?:/(?:side|hand)| total)?)?$')::numeric) stored,
  load_unit text generated always as (case when btrim(load) ~* '^setting\s+\d' then 'setting' else lower(substring(btrim(load) from '(?i)^\d+(?:\.\d+)?\s*(kg(?:/(?:side|hand)| total)?)$')) end) stored,
  unique (session_id, exercise_id)
);
create table public.load_targets (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  exercise_id uuid not null references public.exercises on delete cascade,
  load text not null,
  primary key (user_id, date, exercise_id)
);
create table public.daily_checks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  weight_kg numeric(4,1) check (weight_kg between 30 and 300),
  food boolean not null default false,
  screens boolean not null default false,
  primary key (user_id, date)
);
create table public.activity_completions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  activity_id uuid not null references public.activities on delete cascade,
  date date not null,
  primary key (activity_id, date)
);

-- Indexes for foreign keys and RLS that no primary key or unique constraint already covers.
create index on public.activities (section_id);
create index on public.activities (place_id);
create index on public.activity_closures (user_id);
create index on public.books (user_id);
create index on public.classes (user_id);
create index on public.classes (activity_id);
create index on public.classes (book_id);
create index on public.class_lessons (user_id);
create index on public.class_lessons (class_id);
create index on public.students (user_id);
create index on public.students (class_id);
create index on public.assignments (user_id);
create index on public.assignments (class_id);
create index on public.marks (user_id);
create index on public.marks (student_id);
create index on public.workout_plans (user_id);
create index on public.workout_plans (activity_id);
create index on public.plan_workouts (user_id);
create index on public.plan_exercises (user_id);
create index on public.plan_exercises (workout_id);
create index on public.plan_exercises (exercise_id);
create index on public.exercise_logs (user_id);
create index on public.exercise_logs (exercise_id);
create index on public.load_targets (exercise_id);
create index on public.activity_completions (user_id);

-- Only signed-in users reach the tables, only their own rows, and only with their second factor if they have one.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using ((select auth.uid()) = user_id and (select private.mfa_ok())) with check ((select auth.uid()) = user_id and (select private.mfa_ok()))', t);
  end loop;
end $$;

-- Replaces everything the caller owns with a backup: {"table_name": [complete rows]}. All or nothing.
-- The version 1 import uses it too. Runs as the caller, so RLS still applies.
create function public.restore_backup(payload jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  tables constant text[] := array['profiles','nutrition_content','holidays','maid_days','places','sections','activities','activity_closures','books','classes','class_lessons','students','assignments','marks','exercises','workout_plans','plan_workouts','plan_exercises','workout_sessions','exercise_logs','load_targets','daily_checks','activity_completions'];
  uid constant uuid := (select auth.uid());
  t text; cols text;
begin
  if uid is null then raise exception 'Sign in first.'; end if;
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'Not a backup.'; end if;
  for i in reverse array_length(tables, 1)..1 loop
    execute format('delete from public.%I where user_id = $1', tables[i]) using uid;
  end loop;
  foreach t in array tables loop
    select string_agg(quote_ident(attname), ', ' order by attnum) into cols
      from pg_catalog.pg_attribute
      where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped and attgenerated = '';
    execute format(
      'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I, (select coalesce(jsonb_agg(r || jsonb_build_object(''user_id'', $2)), ''[]''::jsonb) from jsonb_array_elements(coalesce($1 -> %3$L, ''[]''::jsonb)) r))',
      t, cols, t) using payload, uid;
  end loop;
end $$;
revoke all on function public.restore_backup(jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb) to authenticated;

-- Private bucket: each user sees only the folder named after their id.
insert into storage.buckets (id, name, public) values ('books', 'books', false) on conflict (id) do nothing;
create policy "own books" on storage.objects for all to authenticated
  using (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.mfa_ok()))
  with check (bucket_id = 'books' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.mfa_ok()));
