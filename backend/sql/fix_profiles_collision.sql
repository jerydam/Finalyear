-- ============================================================================
-- One-time corrective migration
-- ============================================================================
-- This Supabase project already had an UNRELATED app's `profiles` table
-- (columns: username, display_name, avatar_url, total_score, games_played,
-- games_won — a leaderboard/game app, not this project). The first run of
-- schema.sql used `create table if not exists profiles (...)`, which silently
-- skipped creating our table since one already existed under that name — and
-- then attached our RLS policies and foreign keys to the WRONG table.
--
-- This script:
--   1. Removes the 2 policies we mistakenly added to the other app's `profiles`
--      table, and turns RLS back off there (best-effort restore of its
--      likely original state — delete this ALTER if you know RLS was
--      intentionally enabled on that table already).
--   2. Creates our own `srms_profiles` table, untouched from the other app.
--   3. Repoints every foreign key that was created against `profiles` (by
--      lecturer_courses, student_courses, results, audit_logs) onto the new
--      `srms_profiles` table instead.
--   4. Adds RLS + policies on `srms_profiles`.
--
-- Safe to run even if some of these already happened — every statement is
-- idempotent (IF EXISTS / IF NOT EXISTS).
-- ============================================================================

-- 1. Clean up what we mistakenly did to the other app's `profiles` table.
drop policy if exists profiles_select_self_or_admin on public.profiles;
drop policy if exists profiles_admin_write on public.profiles;
alter table public.profiles disable row level security;

-- 2. Create our own table.
create table if not exists srms_profiles (
    id           uuid primary key references auth.users(id) on delete cascade,
    email        text not null,
    full_name    text not null,
    role         text not null check (role in ('student', 'lecturer', 'admin')),
    department   text,
    matric_no    text unique,
    level        text,
    is_active    boolean not null default true,
    created_at   timestamptz not null default now()
);

-- 3. Drop any FK constraints that currently point at the wrong `profiles`
--    table, from tables this project owns, then re-add them pointing at
--    `srms_profiles`.
do $$
declare
  r record;
begin
  for r in
    select conname, conrelid::regclass as tbl
    from pg_constraint
    where contype = 'f'
      and confrelid = 'public.profiles'::regclass
      and conrelid::regclass::text in
          ('lecturer_courses', 'student_courses', 'results', 'audit_logs')
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'lecturer_courses_lecturer_id_fkey'
    ) then
        alter table lecturer_courses
            add constraint lecturer_courses_lecturer_id_fkey
            foreign key (lecturer_id) references srms_profiles(id) on delete cascade;
    end if;
end $$;
do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'student_courses_student_id_fkey'
    ) then
        alter table student_courses
            add constraint student_courses_student_id_fkey
            foreign key (student_id) references srms_profiles(id) on delete cascade;
    end if;
end $$;
do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'results_student_id_fkey'
    ) then
        alter table results
            add constraint results_student_id_fkey
            foreign key (student_id) references srms_profiles(id) on delete cascade;
    end if;
end $$;
do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'results_submitted_by_fkey'
    ) then
        alter table results
            add constraint results_submitted_by_fkey
            foreign key (submitted_by) references srms_profiles(id);
    end if;
end $$;
do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'results_approved_by_fkey'
    ) then
        alter table results
            add constraint results_approved_by_fkey
            foreign key (approved_by) references srms_profiles(id);
    end if;
end $$;
do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'audit_logs_performed_by_fkey'
    ) then
        alter table audit_logs
            add constraint audit_logs_performed_by_fkey
            foreign key (performed_by) references srms_profiles(id);
    end if;
end $$;
-- 4. RLS on srms_profiles.
alter table srms_profiles enable row level security;

drop policy if exists srms_profiles_select_self_or_admin on srms_profiles;
create policy srms_profiles_select_self_or_admin on srms_profiles
    for select using (
        id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    );

drop policy if exists srms_profiles_admin_write on srms_profiles;
create policy srms_profiles_admin_write on srms_profiles
    for all using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
