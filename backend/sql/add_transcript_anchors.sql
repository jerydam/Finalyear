-- ============================================================================
-- Transcript verification anchors
-- ============================================================================
-- Run this in the Supabase SQL Editor.
--
-- Backs the public /verify page. A student issues an anchor for their own
-- published results; the SHA-256 digest is the verification code they hand to
-- an employer, who looks it up unauthenticated via GET /api/public/verify/{d}.
--
-- The row stores a SNAPSHOT of the results as they stood at issue time, not a
-- live pointer. That's deliberate: the anchor attests to what was certified on
-- a given date, so a later grade change produces a NEW digest rather than
-- silently rewriting what a third party already verified.
--
-- Disclosure model: the digest is 256 bits of unguessable entropy, so holding
-- it is the authorisation to read the record — the same capability-URL model
-- used by other credential-verification services. Nothing here is enumerable,
-- and no endpoint maps a student to their digest.
-- ============================================================================

create table if not exists transcript_anchors (
    digest        text primary key,          -- SHA-256 hex of the canonical payload
    student_id    uuid not null references srms_profiles(id) on delete cascade,
    full_name     text not null,
    matric_no     text,
    cgpa          numeric(4,2) not null,
    total_units   int not null,
    record_count  int not null,
    payload       jsonb not null,            -- the attested result snapshot
    chain_tx_hash text,                      -- set once on-chain publication is wired
    issued_at     timestamptz not null default now()
);

create index if not exists transcript_anchors_student_idx
    on transcript_anchors (student_id, issued_at desc);

alter table transcript_anchors enable row level security;

-- Students may read their own anchors; admins may read all. The public
-- verification endpoint reads via the service-role client (bypasses RLS by
-- design) because the caller is an unauthenticated third party.
create policy transcript_anchors_select_own_or_admin on transcript_anchors
    for select using (
        student_id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    );

-- No insert/update/delete policy: anchors are written exclusively by the API
-- via the service-role client, and are never mutated after issue.
