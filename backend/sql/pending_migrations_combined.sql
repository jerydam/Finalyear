-- ============================================================================
-- COMBINED PENDING MIGRATIONS — run once, top to bottom
-- ============================================================================
-- Paste into the Supabase SQL Editor and Run.
--
-- Verified against the live project on 2026-07-26: the core tables
-- (srms_profiles, courses, lecturer_courses, student_courses, results,
-- audit_logs) already exist; transcript_anchors and result_batch_anchors do
-- not. This file contains the four outstanding migrations in dependency order:
--
--   1. sql/add_transcript_anchors.sql     — creates transcript_anchors
--   2. sql/add_chain_anchor_columns.sql   — adds chain columns to it (needs 1)
--   3. sql/add_result_batch_anchors.sql   — creates result_batch_anchors
--   4. sql/enable_rls_enforcement.sql     — lecturer -> student profile policy
--
-- Every statement is idempotent, so re-running is harmless.
--
-- NOTE — this project is shared with an unrelated application (see
-- sql/fix_profiles_collision.sql). Nothing below touches that app: all four
-- migrations only create new srms_* / *_anchors objects or add a policy to
-- srms_profiles. No existing table is dropped, renamed or altered
-- destructively.
--
-- Read the individual files for the full rationale behind each decision —
-- especially why batch digests are admin-only while transcript digests are
-- publicly resolvable.
-- ============================================================================


-- ════════════════════════════════════════════════════════════════════════════
-- 1. transcript_anchors — student-issued verification codes
-- ════════════════════════════════════════════════════════════════════════════
-- Stores a SNAPSHOT of the results as they stood at issue time, not a live
-- pointer: an anchor attests to what was certified on a date, so a later grade
-- change produces a NEW digest rather than silently rewriting what a third
-- party already verified.

create table if not exists transcript_anchors (
    digest        text primary key,          -- SHA-256 hex of the canonical payload
    student_id    uuid not null references srms_profiles(id) on delete cascade,
    full_name     text not null,
    matric_no     text,
    cgpa          numeric(4,2) not null,
    total_units   int not null,
    record_count  int not null,
    payload       jsonb not null,            -- the attested result snapshot
    chain_tx_hash text,                      -- set once published on-chain
    issued_at     timestamptz not null default now()
);

create index if not exists transcript_anchors_student_idx
    on transcript_anchors (student_id, issued_at desc);

alter table transcript_anchors enable row level security;

-- Students read their own anchors; admins read all. The public /verify endpoint
-- reads via the service-role client, because the caller is an unauthenticated
-- third party with no JWT for RLS to evaluate.
drop policy if exists transcript_anchors_select_own_or_admin on transcript_anchors;
create policy transcript_anchors_select_own_or_admin on transcript_anchors
    for select using (
        student_id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    );

-- No insert/update/delete policy: written exclusively via the service-role
-- client and never mutated after issue.


-- ════════════════════════════════════════════════════════════════════════════
-- 2. On-chain anchoring metadata
-- ════════════════════════════════════════════════════════════════════════════
-- Lets /verify distinguish: never published · submitted, awaiting confirmation ·
-- confirmed on-chain · published but RPC unreachable. These are a cache — the
-- contract is always authoritative — so a verification never fails merely
-- because an RPC endpoint is down.

alter table transcript_anchors
    add column if not exists chain_network      text,
    add column if not exists chain_confirmed_at timestamptz;

comment on column transcript_anchors.chain_tx_hash is
    'Transaction hash from ResultAnchor.recordHash(). Null when never published.';
comment on column transcript_anchors.chain_network is
    'Human-readable network label, e.g. "Celo Alfajores". Display only.';
comment on column transcript_anchors.chain_confirmed_at is
    'Block timestamp the contract recorded for this digest; null until confirmed.';

create index if not exists transcript_anchors_awaiting_confirmation_idx
    on transcript_anchors (issued_at)
    where chain_tx_hash is not null and chain_confirmed_at is null;


-- ════════════════════════════════════════════════════════════════════════════
-- 3. result_batch_anchors — admin-approved batches
-- ════════════════════════════════════════════════════════════════════════════
-- PRIVACY: a transcript digest is publicly resolvable because the student holds
-- it and chooses to share their own record. A batch digest covers a whole
-- cohort, so resolving one publicly would disclose every student's grade in
-- that course to anyone holding the hash. Reads here are admin-only, and the
-- chain carries the bare digest and nothing else.

create table if not exists result_batch_anchors (
    digest             text primary key,     -- SHA-256 over the canonical payload
    course_id          uuid not null references courses(course_id) on delete cascade,
    course_code        text not null,
    session            text not null,
    semester           text not null check (semester in ('First', 'Second')),
    record_count       int not null,
    payload            jsonb not null,       -- the attested snapshot
    approved_by        uuid references srms_profiles(id),
    chain_tx_hash      text,
    chain_network      text,
    chain_confirmed_at timestamptz,
    created_at         timestamptz not null default now(),
    unique (course_id, session, semester, digest)
);

create index if not exists result_batch_anchors_course_idx
    on result_batch_anchors (course_id, session, semester, created_at desc);

create index if not exists result_batch_anchors_awaiting_confirmation_idx
    on result_batch_anchors (created_at)
    where chain_tx_hash is not null and chain_confirmed_at is null;

alter table result_batch_anchors enable row level security;

drop policy if exists result_batch_anchors_admin_select on result_batch_anchors;
create policy result_batch_anchors_admin_select on result_batch_anchors
    for select using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- No write policy: service-role only, never mutated after approval.


-- ════════════════════════════════════════════════════════════════════════════
-- 4. Make RLS enforce — lecturers must be able to resolve students
-- ════════════════════════════════════════════════════════════════════════════
-- REQUIRED alongside the app/database.py change that switched request-scoped
-- queries from the service-role key to the caller's JWT.
--
-- The grade merge engine maps matric_no -> student_id BEFORE it knows whether a
-- student is registered — that is exactly what routes unregistered students to
-- the pending vault instead of dropping them. It therefore cannot depend on a
-- registration-scoped policy.
--
-- Without this, srms_profiles_select_self_or_admin returns zero rows to a
-- lecturer and every uploaded grade reports "student not found in system".
--
-- Scoped to student rows only; lecturer and admin records stay private.
-- Policies are permissive and OR'd, so this widens rather than replaces the
-- existing self-or-admin rule.

drop policy if exists srms_profiles_select_students_for_lecturers on srms_profiles;
create policy srms_profiles_select_students_for_lecturers on srms_profiles
    for select using (
        role = 'student'
        and (auth.jwt() -> 'app_metadata' ->> 'role') = 'lecturer'
    );


-- ════════════════════════════════════════════════════════════════════════════
-- Verification — run this after, and check the output
-- ════════════════════════════════════════════════════════════════════════════
-- Expect: 8 rows, every one with rls_enabled = true and policies >= 1.
-- audit_logs, transcript_anchors and result_batch_anchors correctly have
-- SELECT-only policies; their writes are service-role by design.

select c.relname                          as table_name,
       c.relrowsecurity                   as rls_enabled,
       count(p.polname)                   as policies
from pg_class c
left join pg_policy p on p.polrelid = c.oid
where c.relnamespace = 'public'::regnamespace
  and c.relname in ('srms_profiles', 'courses', 'lecturer_courses',
                    'student_courses', 'results', 'audit_logs',
                    'transcript_anchors', 'result_batch_anchors')
group by 1, 2
order by 1;
