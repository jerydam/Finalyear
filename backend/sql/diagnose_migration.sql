-- ============================================================================
-- MIGRATION DIAGNOSTIC — run ONE step at a time
-- ============================================================================
-- The Supabase SQL Editor runs a whole script inside a single transaction, so
-- ONE failing statement rolls back EVERYTHING. That is consistent with what we
-- observe: not a single object from the combined file exists, even though most
-- of its statements are independent and valid.
--
-- So there is almost certainly one erroring statement, and the editor showed a
-- red error when you ran it. Run the steps below one at a time — highlight just
-- that step and press Run — and stop at the first one that fails. Send me the
-- exact error text.
-- ============================================================================


-- ── STEP 1 ── Can this session create objects at all? ───────────────────────
-- Expect: "DDL works". If this fails, it is a permissions/session problem, not
-- the migration.

-- Single statement, so it cannot half-run if only part of the file is selected.
do $$
begin
    create table _srms_migration_probe (id int);
    drop table _srms_migration_probe;
    raise notice 'DDL works';
end $$;


-- ── STEP 2 ── Do the objects the migration depends on exist? ────────────────
-- Expect three rows: courses, results, srms_profiles.
-- If srms_profiles is missing, run sql/fix_profiles_collision.sql first.

select tablename
from pg_tables
where schemaname = 'public'
  and tablename in ('srms_profiles', 'courses', 'results')
order by tablename;


-- ── STEP 3 ── Are the referenced key columns present and unique? ────────────
-- Expect: srms_profiles.id (PRIMARY KEY), courses.course_id (PRIMARY KEY).
-- A missing/renamed key here is the most likely cause of a foreign-key error.

select c.relname  as table_name,
       a.attname  as column_name,
       con.contype as constraint_type   -- 'p' = primary key, 'u' = unique
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join unnest(con.conkey) k(attnum) on true
join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
where c.relnamespace = 'public'::regnamespace
  and c.relname in ('srms_profiles', 'courses')
  and con.contype in ('p', 'u')
order by 1, 2;


-- ── STEP 4 ── Create just the first table ───────────────────────────────────
-- This is the smallest slice of the real migration. If STEPS 1-3 pass and this
-- fails, the error text here identifies the problem exactly.

create table if not exists transcript_anchors (
    digest        text primary key,
    student_id    uuid not null references srms_profiles(id) on delete cascade,
    full_name     text not null,
    matric_no     text,
    cgpa          numeric(4,2) not null,
    total_units   int not null,
    record_count  int not null,
    payload       jsonb not null,
    chain_tx_hash text,
    issued_at     timestamptz not null default now()
);

select 'transcript_anchors created' as step_4_result;


-- ── STEP 5 ── Confirm it survived the transaction ───────────────────────────
-- Run this SEPARATELY, after step 4 has completed. If step 4 reported success
-- but this returns no rows, the run was rolled back — which means a later
-- statement in your paste failed.

select tablename from pg_tables
where schemaname = 'public' and tablename = 'transcript_anchors';


-- ── If all five steps pass ──────────────────────────────────────────────────
-- Re-run sql/pending_migrations_combined.sql in full. It is idempotent, so the
-- table created above will simply be left alone.
