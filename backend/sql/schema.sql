-- ============================================================================
-- Online Student Result Management System — Database Schema
-- ============================================================================
-- Run against the Supabase Postgres instance (SQL editor or `psql`).
-- Assumes `auth.users` already exists (Supabase Auth).
--
-- Role claim convention: role lives in `auth.users.raw_app_meta_data->>'role'`
-- (Supabase JWTs expose this as `app_metadata.role`). All RLS policies below
-- read the role straight from the JWT via `auth.jwt()` rather than querying
-- `srms_profiles`, to avoid recursive-policy issues and an extra round trip.
--
-- After this file, run the add_*.sql files. add_result_security.sql adds the
-- CA/exam columns, returned batches and the locked, automatic audit log.
-- ============================================================================

create extension if not exists pgcrypto;

-- ── srms_profiles ─────────────────────────────────────────────────────────────
-- One row per auth.users account. `role` mirrors the JWT app_metadata.role
-- claim set at account-creation time (see backend/app/routers/admin.py).

create table if not exists srms_profiles (
    id                      uuid primary key references auth.users(id) on delete cascade,
    email                   text not null,
    full_name               text not null,
    role                    text not null check (role in ('student', 'lecturer', 'admin')),
    department              text,
    matric_no               text unique,
    level                   text,
    is_active               boolean not null default true,
    credentials_email_sent  boolean not null default false,
    credentials_sent_at     timestamptz,
    created_at              timestamptz not null default now()
);

-- ── courses ──────────────────────────────────────────────────────────────
-- Catalog entry. Defined once by admin; assigned/registered per term via
-- lecturer_courses / student_courses below.

create table if not exists courses (
    course_id    uuid primary key default gen_random_uuid(),
    course_code  text not null unique,
    course_title text not null,
    unit_load    int not null check (unit_load > 0),
    department   text,
    level        text,
    created_at   timestamptz not null default now()
);

-- ── lecturer_courses ─────────────────────────────────────────────────────
-- Which lecturer teaches which course in a given session/semester.

create table if not exists lecturer_courses (
    id           uuid primary key default gen_random_uuid(),
    lecturer_id  uuid not null references srms_profiles(id) on delete cascade,
    course_id    uuid not null references courses(course_id) on delete cascade,
    session      text not null,          -- e.g. '2023/2024'
    semester     text not null check (semester in ('First', 'Second')),
    created_at   timestamptz not null default now(),
    unique (lecturer_id, course_id, session, semester)
);

-- ── student_courses ──────────────────────────────────────────────────────
-- A student's course registration for a given term ("the truth source" that
-- lecturer.py's merge engine reconciles uploaded grades against).

create table if not exists student_courses (
    id           uuid primary key default gen_random_uuid(),
    student_id   uuid not null references srms_profiles(id) on delete cascade,
    course_code  text not null references courses(course_code),
    session      text not null,
    semester     text not null check (semester in ('First', 'Second')),
    created_at   timestamptz not null default now(),
    unique (student_id, course_code, session, semester)
);

-- ── results ──────────────────────────────────────────────────────────────
-- registration_status: is this grade matched to a real course registration?
-- approval_status:     lifecycle of the grade itself, independent of the above.

create table if not exists results (
    result_id          uuid primary key default gen_random_uuid(),
    student_id         uuid not null references srms_profiles(id) on delete cascade,
    course_id          uuid not null references courses(course_id) on delete cascade,
    session            text not null,
    semester           text not null check (semester in ('First', 'Second')),
    score              numeric(5,2) not null check (score >= 0 and score <= 100),
    letter_grade       text not null check (letter_grade in ('A','B','C','D','E','F')),
    registration_status text not null default 'PENDING_REGISTRATION'
                        check (registration_status in ('MAPPED', 'PENDING_REGISTRATION')),
    approval_status    text not null default 'SUBMITTED'
                        check (approval_status in ('SUBMITTED', 'APPROVED', 'PUBLISHED')),
    submitted_by       uuid references srms_profiles(id),
    approved_by        uuid references srms_profiles(id),
    approved_at        timestamptz,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now(),
    unique (student_id, course_id, session, semester)
);

-- ── audit_logs ───────────────────────────────────────────────────────────
-- Write-only from the API's perspective except for the admin read endpoint.

create table if not exists audit_logs (
    id           uuid primary key default gen_random_uuid(),
    action       text not null,
    performed_by uuid references srms_profiles(id),
    target_id    text,
    old_value    jsonb,
    new_value    jsonb,
    "timestamp"  timestamptz not null default now()
);

-- ── student_roster ───────────────────────────────────────────────────────
-- Pre-registration staging table for bulk-uploaded students. Separate from
-- srms_profiles because a not-yet-registered student has no auth.users row
-- to satisfy srms_profiles.id's FK. registration_code is nulled out once
-- claimed via POST /api/public/register (routers/public.py).

create table if not exists student_roster (
    matric_no          text primary key,
    full_name          text not null,
    email              text not null,
    department         text,
    level              text,
    registration_code  text,
    is_claimed         boolean not null default false,
    claimed_at         timestamptz,
    created_at         timestamptz not null default now()
);

-- ============================================================================
-- Row Level Security
-- ============================================================================

alter table srms_profiles          enable row level security;
alter table courses           enable row level security;
alter table student_roster    enable row level security;
alter table lecturer_courses  enable row level security;
alter table student_courses   enable row level security;
alter table results           enable row level security;
alter table audit_logs        enable row level security;

-- Helper expression (inlined, Postgres has no macros): reads the role claim
-- straight from the request JWT — 'admin' / 'lecturer' / 'student' / null.
--   (auth.jwt() -> 'app_metadata' ->> 'role')

-- ── srms_profiles ─────────────────────────────────────────────────────────────
drop policy if exists srms_profiles_select_self_or_admin on srms_profiles;
create policy srms_profiles_select_self_or_admin on srms_profiles
    for select using (
        id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    );

-- Lecturers need the student directory to map matric numbers to accounts when
-- submitting grades — see sql/enable_rls_enforcement.sql for the full rationale.
-- Scoped to student rows only; lecturer and admin records stay private.
drop policy if exists srms_profiles_select_students_for_lecturers on srms_profiles;
create policy srms_profiles_select_students_for_lecturers on srms_profiles
    for select using (
        role = 'student'
        and (auth.jwt() -> 'app_metadata' ->> 'role') = 'lecturer'
    );

drop policy if exists srms_profiles_admin_write on srms_profiles;
create policy srms_profiles_admin_write on srms_profiles
    for all using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ── courses ──────────────────────────────────────────────────────────────
drop policy if exists courses_select_authenticated on courses;
create policy courses_select_authenticated on courses
    for select using (auth.role() = 'authenticated');

drop policy if exists courses_admin_write on courses;
create policy courses_admin_write on courses
    for all using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ── lecturer_courses ─────────────────────────────────────────────────────
drop policy if exists lecturer_courses_select_own_or_admin on lecturer_courses;
create policy lecturer_courses_select_own_or_admin on lecturer_courses
    for select using (
        lecturer_id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    );

drop policy if exists lecturer_courses_admin_write on lecturer_courses;
create policy lecturer_courses_admin_write on lecturer_courses
    for all using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ── student_courses ──────────────────────────────────────────────────────
drop policy if exists student_courses_select on student_courses;
create policy student_courses_select on student_courses
    for select using (
        student_id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        or exists (
            select 1 from lecturer_courses lc
            join courses c on c.course_id = lc.course_id
            where lc.lecturer_id = auth.uid()
              and c.course_code = student_courses.course_code
              and lc.session = student_courses.session
              and lc.semester = student_courses.semester
        )
    );

drop policy if exists student_courses_insert_own on student_courses;
create policy student_courses_insert_own on student_courses
    for insert with check (
        student_id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    );

drop policy if exists student_courses_admin_write on student_courses;
create policy student_courses_admin_write on student_courses
    for update using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ── results ──────────────────────────────────────────────────────────────
drop policy if exists results_select on results;
create policy results_select on results
    for select using (
        (student_id = auth.uid() and approval_status = 'PUBLISHED')
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        or exists (
            select 1 from lecturer_courses lc
            where lc.lecturer_id = auth.uid()
              and lc.course_id = results.course_id
              and lc.session = results.session
              and lc.semester = results.semester
        )
    );

drop policy if exists results_insert_lecturer_or_admin on results;
create policy results_insert_lecturer_or_admin on results
    for insert with check (
        (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        or (
            -- A lecturer may only submit; publishing requires an admin.
            approval_status = 'SUBMITTED'
            and exists (
                select 1 from lecturer_courses lc
                where lc.lecturer_id = auth.uid()
                  and lc.course_id = results.course_id
                  and lc.session = results.session
                  and lc.semester = results.semester
            )
        )
    );

drop policy if exists results_update_lecturer_before_approval_or_admin on results;
create policy results_update_lecturer_before_approval_or_admin on results
    for update using (
        (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        or (
            approval_status = 'SUBMITTED'
            and exists (
                select 1 from lecturer_courses lc
                where lc.lecturer_id = auth.uid()
                  and lc.course_id = results.course_id
                  and lc.session = results.session
                  and lc.semester = results.semester
            )
        )
    );

-- ── audit_logs ───────────────────────────────────────────────────────────
drop policy if exists audit_logs_admin_select on audit_logs;
create policy audit_logs_admin_select on audit_logs
    for select using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- No insert policy is defined for audit_logs: rows are written exclusively
-- via the service-role client (app/database.py: supabase_admin), which
-- bypasses RLS by design.

-- ── student_roster ───────────────────────────────────────────────────────
drop policy if exists student_roster_admin_only on student_roster;
create policy student_roster_admin_only on student_roster
    for all using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- No public select/insert policy: the self-registration endpoint reads and
-- writes this table via the service-role client (bypasses RLS by design),
-- since the caller isn't authenticated yet at that point.
