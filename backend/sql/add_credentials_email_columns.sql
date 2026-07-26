-- Run this in the Supabase SQL Editor.
-- Adds tracking columns for the direct-account-creation + emailed-credentials
-- roster flow (replaces the earlier registration-code self-service model).
-- The old student_roster table is left in place, unused — safe to drop later.

alter table srms_profiles add column if not exists credentials_email_sent boolean not null default false;
alter table srms_profiles add column if not exists credentials_sent_at timestamptz;
