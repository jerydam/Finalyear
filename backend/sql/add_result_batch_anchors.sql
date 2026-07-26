-- ============================================================================
-- Result batch anchors
-- ============================================================================
-- Run this in the Supabase SQL Editor.
--
-- One row per (course, session, semester) batch an admin approves. The digest
-- covers the academic content only — see canonical_batch_payload() in
-- app/utils/web3_anchor.py — so it can be recomputed from the published rows
-- at any later date and still match. That reproducibility is the whole point:
-- a digest you cannot re-derive proves nothing.
--
-- PRIVACY — why this is NOT publicly resolvable
-- ---------------------------------------------
-- A transcript digest resolves publicly at /api/public/verify/{digest} because
-- the student holds it and chooses to share their own record. A batch digest
-- covers an entire cohort, so resolving one publicly would disclose every
-- student's grade in that course to anyone holding the hash. It must never be
-- exposed the same way. Reads here are admin-only (policy below); the chain
-- carries the bare digest and nothing else, exactly as for transcripts.
--
-- What the on-chain anchor proves is therefore narrow and honest: that this
-- exact set of marks existed, in this form, at that block timestamp — and so
-- could not have been altered afterwards without detection.
-- ============================================================================

create table if not exists result_batch_anchors (
    digest             text primary key,          -- SHA-256 over the canonical payload
    course_id          uuid not null references courses(course_id) on delete cascade,
    course_code        text not null,
    session            text not null,
    semester           text not null check (semester in ('First', 'Second')),
    record_count       int not null,
    payload            jsonb not null,            -- the attested snapshot
    approved_by        uuid references srms_profiles(id),
    chain_tx_hash      text,
    chain_network      text,
    chain_confirmed_at timestamptz,
    created_at         timestamptz not null default now(),
    unique (course_id, session, semester, digest)
);

create index if not exists result_batch_anchors_course_idx
    on result_batch_anchors (course_id, session, semester, created_at desc);

-- Finds batches still awaiting on-chain confirmation.
create index if not exists result_batch_anchors_awaiting_confirmation_idx
    on result_batch_anchors (created_at)
    where chain_tx_hash is not null and chain_confirmed_at is null;

alter table result_batch_anchors enable row level security;

-- Admin-only reads. See the privacy note above for why this is not widened.
create policy result_batch_anchors_admin_select on result_batch_anchors
    for select using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- No insert/update/delete policy: written exclusively by the API via the
-- service-role client, and never mutated after approval — same treatment as
-- audit_logs and transcript_anchors.
