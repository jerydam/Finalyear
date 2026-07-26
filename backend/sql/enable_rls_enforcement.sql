-- ============================================================================
-- Make Row Level Security actually enforce
-- ============================================================================
-- Run this in the Supabase SQL Editor, together with the app/database.py change
-- that switches request-scoped queries from the service-role key to the
-- caller's own JWT.
--
-- Context: schema.sql has always defined these policies, but every query went
-- through the service-role key, which bypasses RLS by design. The policies
-- therefore never executed and the "database-level authorization survives an
-- application-layer compromise" property did not hold. Passing the user's JWT
-- to PostgREST makes auth.uid() / auth.jwt() resolve, so the policies run.
--
-- Switching the client exposed one genuine gap in the original policy set,
-- fixed below. Everything else in schema.sql already covers the access the
-- routers need.
-- ============================================================================

-- ── Lecturers must be able to resolve students ───────────────────────────────
-- The grade merge engine maps matric_no -> student_id before it knows whether
-- a student is registered (that's the whole point — unregistered students get
-- routed to the pending vault rather than dropped). It therefore cannot depend
-- on a registration-scoped policy without breaking that routing.
--
-- `srms_profiles_select_self_or_admin` returns zero rows to a lecturer, which
-- would make every uploaded row report "student not found in system". This
-- grants lecturers read access to student profiles only — never to other
-- lecturers' or admins' records.
--
-- Policies are permissive and OR'd together, so this widens rather than
-- replaces the existing self-or-admin rule.

drop policy if exists srms_profiles_select_students_for_lecturers on srms_profiles;
create policy srms_profiles_select_students_for_lecturers on srms_profiles
    for select using (
        role = 'student'
        and (auth.jwt() -> 'app_metadata' ->> 'role') = 'lecturer'
    );

-- ── Verify the policy set is complete ────────────────────────────────────────
-- After running this, every table the API touches should report rowsecurity = t
-- and have at least one policy. Anything with RLS enabled and no policy is
-- reachable only by the service-role client.
--
--   select c.relname as table,
--          c.relrowsecurity as rls_enabled,
--          count(p.polname) as policies
--   from pg_class c
--   left join pg_policy p on p.polrelid = c.oid
--   where c.relnamespace = 'public'::regnamespace
--     and c.relname in ('srms_profiles','courses','lecturer_courses',
--                       'student_courses','results','audit_logs',
--                       'transcript_anchors')
--   group by 1,2 order by 1;
--
-- Expected: audit_logs and transcript_anchors have SELECT-only policies —
-- their writes are service-role by design (see app/database.py).
