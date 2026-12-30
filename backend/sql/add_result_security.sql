-- ============================================================================
-- Result security: CA/exam scores, returned batches, a locked audit log
-- ============================================================================
-- Run after schema.sql. Safe to run more than once, and safe to run while the
-- previous version of the API is still live: every new column is nullable.
--
--   1. results.ca_score / exam_score. `score` stays as their total, so
--      transcript and batch digests are unchanged. Rows graded before this
--      migration keep only a total.
--   2. RETURNED status: an admin sends a batch back with a reason, and the
--      lecturer may correct and resubmit it, but still not publish it.
--   3. Triggers record every grade change and status change in the same
--      transaction as the change itself. If the entry can't be written, the
--      change doesn't happen, whichever client made it.
--   4. audit_logs rows can't be updated, deleted or truncated, even with the
--      service-role key. (Only the database owner can remove the trigger.)
-- ============================================================================

begin;

-- ── 1 & 2. Columns ───────────────────────────────────────────────────────────
alter table results add column if not exists ca_score      numeric(5,2);
alter table results add column if not exists exam_score    numeric(5,2);
alter table results add column if not exists return_reason text;
alter table results add column if not exists returned_by   uuid references srms_profiles(id);
alter table results add column if not exists returned_at   timestamptz;

-- The 40/60 split also lives in backend/app/utils/grading.py and
-- frontend/lib/academics.ts. Change all three together.
alter table results drop constraint if exists results_score_parts_check;
alter table results add constraint results_score_parts_check check (
    num_nonnulls(ca_score, exam_score) = 0
    or (
        num_nonnulls(ca_score, exam_score) = 2
        and ca_score between 0 and 40
        and exam_score between 0 and 60
        and score = ca_score + exam_score
    )
);

alter table results drop constraint if exists results_approval_status_check;
alter table results add constraint results_approval_status_check
    check (approval_status in ('SUBMITTED', 'RETURNED', 'APPROVED', 'PUBLISHED'));

alter table results drop constraint if exists results_return_reason_check;
alter table results add constraint results_return_reason_check
    check (approval_status <> 'RETURNED' or length(trim(coalesce(return_reason, ''))) > 0);

-- A reason belongs to a returned result only. The audit log keeps the history.
create or replace function clear_result_return() returns trigger
language plpgsql set search_path = '' as $$
begin
    if new.approval_status <> 'RETURNED' then
        new.return_reason := null;
        new.returned_by := null;
        new.returned_at := null;
    end if;
    return new;
end $$;

drop trigger if exists results_clear_return on results;
create trigger results_clear_return before insert or update on results
    for each row execute function clear_result_return();

-- A lecturer may change a submitted or returned result; whatever they save is a
-- submission. Approved and published results are locked to them.
drop policy if exists results_update_lecturer_before_approval_or_admin on results;
create policy results_update_lecturer_before_approval_or_admin on results
    for update using (
        (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        or (
            approval_status in ('SUBMITTED', 'RETURNED')
            and exists (
                select 1 from lecturer_courses lc
                where lc.lecturer_id = auth.uid()
                  and lc.course_id = results.course_id
                  and lc.session = results.session
                  and lc.semester = results.semester
            )
        )
    )
    with check (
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

-- ── 3. Record every change to a result ───────────────────────────────────────
-- security definer: callers have no insert right on audit_logs, by design.
create or replace function audit_result_values(r public.results) returns jsonb
language sql stable set search_path = '' as $$
    select jsonb_build_object(
        'matric_no',    (select p.matric_no from public.srms_profiles p where p.id = r.student_id),
        'course_code',  (select c.course_code from public.courses c where c.course_id = r.course_id),
        'session',      r.session,
        'semester',     r.semester,
        'ca_score',     r.ca_score,
        'exam_score',   r.exam_score,
        'score',        r.score,
        'letter_grade', r.letter_grade
    )
$$;

create or replace function audit_result_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op = 'INSERT' then
        insert into public.audit_logs (action, performed_by, target_id, new_value)
        values ('GRADE_ENTERED', auth.uid(), new.result_id::text, public.audit_result_values(new));
    elsif tg_op = 'UPDATE' then
        insert into public.audit_logs (action, performed_by, target_id, old_value, new_value)
        values ('GRADE_CHANGED', auth.uid(), new.result_id::text,
                public.audit_result_values(old), public.audit_result_values(new));
    else
        insert into public.audit_logs (action, performed_by, target_id, old_value)
        values ('GRADE_DELETED', auth.uid(), old.result_id::text, public.audit_result_values(old));
    end if;
    return null;
end $$;

drop trigger if exists results_audit_insert_delete on results;
create trigger results_audit_insert_delete after insert or delete on results
    for each row execute function audit_result_change();

drop trigger if exists results_audit_update on results;
create trigger results_audit_update after update on results
    for each row when (
        (old.student_id, old.course_id, old.session, old.semester,
         old.ca_score, old.exam_score, old.score, old.letter_grade)
        is distinct from
        (new.student_id, new.course_id, new.session, new.semester,
         new.ca_score, new.exam_score, new.score, new.letter_grade)
    )
    execute function audit_result_change();

-- One entry per batch and transition, not one per student.
create or replace function audit_result_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.audit_logs (action, performed_by, target_id, old_value, new_value)
    select case
               when n.approval_status = 'PUBLISHED' then 'RESULTS_APPROVED_AND_PUBLISHED'
               when n.approval_status = 'RETURNED'  then 'RESULTS_RETURNED'
               when o.approval_status = 'RETURNED'  then 'RESULTS_RESUBMITTED'
               when o.approval_status = 'PUBLISHED' then 'RESULTS_REOPENED'
               else 'RESULTS_STATUS_CHANGED'
           end,
           auth.uid(),
           n.course_id || ':' || n.session || ':' || n.semester,
           jsonb_build_object('approval_status', o.approval_status),
           jsonb_strip_nulls(jsonb_build_object(
               'approval_status', n.approval_status,
               'course_code', (select c.course_code from public.courses c where c.course_id = n.course_id),
               'session', n.session,
               'semester', n.semester,
               'record_count', count(*),
               'reason', n.return_reason
           ))
    from new_rows n
    join old_rows o using (result_id)
    where n.approval_status <> o.approval_status
    group by o.approval_status, n.approval_status, n.course_id, n.session, n.semester, n.return_reason;
    return null;
end $$;

drop trigger if exists results_audit_status on results;
create trigger results_audit_status after update on results
    referencing old table as old_rows new table as new_rows
    for each statement execute function audit_result_status();

-- ── 4. Lock the audit log ────────────────────────────────────────────────────
create or replace function refuse_audit_change() returns trigger
language plpgsql set search_path = '' as $$
begin
    raise exception 'audit_logs is append-only: % is not allowed', tg_op
        using errcode = 'insufficient_privilege';
end $$;

drop trigger if exists audit_logs_append_only on audit_logs;
create trigger audit_logs_append_only before update or delete on audit_logs
    for each row execute function refuse_audit_change();

drop trigger if exists audit_logs_no_truncate on audit_logs;
create trigger audit_logs_no_truncate before truncate on audit_logs
    for each statement execute function refuse_audit_change();

revoke update, delete, truncate on audit_logs from anon, authenticated, service_role;
revoke insert on audit_logs from anon, authenticated;

-- Trigger functions are never called directly.
revoke execute on function audit_result_values(public.results), audit_result_change(),
    audit_result_status(), clear_result_return(), refuse_audit_change()
    from public, anon, authenticated;

-- One sign-in entry per session, however many API servers notice it.
create unique index if not exists audit_logs_one_sign_in_per_session
    on audit_logs (target_id) where action = 'USER_SIGNED_IN';
create index if not exists audit_logs_timestamp_idx on audit_logs ("timestamp" desc);

commit;
