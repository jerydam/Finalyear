"""
Admin Router
────────────
All endpoints here require the caller to hold `role == 'admin'` inside
their Supabase JWT claims. Admin is the sole entry point for provisioning
student/lecturer accounts, defining the course catalog, assigning lecturers
to courses per term, and approving+publishing submitted grades. See
backend/sql/schema.sql for the full table definitions and RLS policies.

Tables touched:
  - srms_profiles     (id, email, full_name, role, department, matric_no, level, is_active,
                       credentials_email_sent, credentials_sent_at)
  - courses           (course_id, course_code, course_title, unit_load, department, level)
  - lecturer_courses  (lecturer_id, course_id, session, semester)
  - results           (result_id, ..., session, semester, registration_status, approval_status)
  - audit_logs        (id, action, performed_by, target_id, old_value, new_value, timestamp)
"""

import secrets
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, status

from supabase import Client

from app.database import supabase_admin
from app.dependencies.auth import get_db, verify_role
from app.schemas.schemas import (
    AuditLogRecord,
    CourseBulkUploadResponse,
    CourseCreateRequest,
    CourseRecord,
    LecturerAssignRequest,
    ManualHandoffRecord,
    PendingResultGroup,
    ResetPasswordResponse,
    ResultApprovalRequest,
    ResultApprovalResponse,
    ResultRejectionRequest,
    ResultRejectionResponse,
    ResultBatchAnchorRecord,
    RosterUploadResponse,
    StudentAccountRecord,
    UnmatchedLecturer,
    UserCreateRequest,
    UserCreateResponse,
    UserRecord,
    UserUpdateRequest,
)
from app.utils.chain import explorer_url, is_configured as chain_is_configured, publish_digest
from app.utils.email import send_credentials_email
from app.utils.file_parsing import cell_text, parse_tabular_file
from app.utils.web3_anchor import (
    canonical_batch_payload,
    chain_status_for,
    compute_digest,
)

router = APIRouter(prefix="/api/admin", tags=["Admin"])

_admin_guard = verify_role(["admin"])


# Letters and digits only, minus look-alikes (0/O, 1/l/I): these get read off a
# printed list, and a leading symbol would be mangled by spreadsheet apps.
_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _temporary_password() -> str:
    return "".join(secrets.choice(_PASSWORD_ALPHABET) for _ in range(12))


def _write_audit_log(action: str, performed_by: str, target_id: str, new_value: dict, old_value: dict | None = None) -> None:
    """
    Record an account or course action, or fail the request saying it wasn't
    recorded. Changes to `results` are not logged here: database triggers do
    that in the same transaction (sql/add_result_security.sql).
    """
    entry = {
        "action": action,
        "performed_by": performed_by,
        "target_id": target_id,
        "old_value": old_value,
        "new_value": new_value,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    try:
        supabase_admin.table("audit_logs").insert(entry).execute()
    except Exception as exc:
        print(f"[AUDIT ERROR] Failed to write audit log for '{action}' on {target_id}: {exc}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=(
                "The change was made, but it could not be recorded in the audit log. "
                "Tell the system administrator."
            ),
        )


# ──────────────────────────────────────────────────────────────────────────────
# Users
# ──────────────────────────────────────────────────────────────────────────────

@router.post(
    "/users",
    response_model=UserCreateResponse,
    summary="Create a student or lecturer account (admin-only onboarding).",
)
async def create_user(
    payload: UserCreateRequest,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> UserCreateResponse:
    if payload.role == "student" and not payload.matric_no:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="matric_no is required when role='student'.",
        )

    temp_password = _temporary_password()

    try:
        auth_response = supabase_admin.auth.admin.create_user({
            "email": payload.email,
            "password": temp_password,
            "email_confirm": True,
            "app_metadata": {"role": payload.role},
            "user_metadata": {"full_name": payload.full_name},
        })
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to create auth account: {exc}",
        )

    new_user_id = auth_response.user.id

    profile_row = {
        "id": new_user_id,
        "email": payload.email,
        "full_name": payload.full_name,
        "role": payload.role,
        "department": payload.department,
        "matric_no": payload.matric_no,
        "level": payload.level,
        "is_active": True,
    }

    try:
        db.table("srms_profiles").upsert(profile_row).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Auth account created but profile upsert failed: {exc}",
        )

    try:
        _write_audit_log(
            action="USER_CREATED",
            performed_by=user["id"],
            target_id=new_user_id,
            new_value={"email": payload.email, "role": payload.role},
        )
    except HTTPException:
        # Undo it: the one-time password would be lost with the error anyway.
        try:
            supabase_admin.auth.admin.delete_user(new_user_id)
        except Exception as exc:
            print(f"[AUDIT ERROR] Unrecorded account {new_user_id} was not removed: {exc}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=(
                    f"An account for {payload.email} was created but could not be recorded "
                    "in the audit log or removed. Tell the system administrator."
                ),
            )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The account was not created, because it could not be recorded in the audit log.",
        )

    return UserCreateResponse(
        id=new_user_id,
        email=payload.email,
        role=payload.role,
        temporary_password=temp_password,
    )


@router.get(
    "/users",
    response_model=list[UserRecord],
    summary="List all accounts, optionally filtered by role.",
)
async def list_users(
    role: str | None = None,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> list[UserRecord]:
    try:
        query = db.table("srms_profiles").select(
            "id, email, full_name, role, department, matric_no, level, is_active"
        )
        if role:
            query = query.eq("role", role)
        response = query.execute()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching users: {exc}",
        )

    return [UserRecord(**row) for row in (response.data or [])]


@router.patch(
    "/users/{user_id}",
    response_model=UserRecord,
    summary="Edit a user's profile, or activate/deactivate their account.",
)
async def update_user(
    user_id: UUID,
    payload: UserUpdateRequest,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> UserRecord:
    user_id_str = str(user_id)
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}

    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update.")

    if "is_active" in payload.model_dump(exclude_unset=True):
        ban_duration = "none" if payload.is_active else "876000h"  # ~100 years
        try:
            supabase_admin.auth.admin.update_user_by_id(user_id_str, {"ban_duration": ban_duration})
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Failed to update auth account status: {exc}",
            )

    try:
        response = (
            db.table("srms_profiles")
            .update(updates)
            .eq("id", user_id_str)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while updating profile: {exc}",
        )

    if not response.data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"User '{user_id_str}' not found.")

    _write_audit_log(
        action="USER_UPDATED",
        performed_by=user["id"],
        target_id=user_id_str,
        new_value=updates,
    )

    return UserRecord(**response.data[0])


# ──────────────────────────────────────────────────────────────────────────────
# Student roster (bulk account creation + emailed credentials)
# ──────────────────────────────────────────────────────────────────────────────
# Onboarding 50,000+ students one at a time through POST /users doesn't scale.
# Admin bulk-uploads the roster here; each row gets a real account created
# immediately with a generated password, which is emailed directly via
# SendGrid. Anyone whose email fails (or has none on file) is surfaced in the
# response's `manual_handoff` list — the one-time on-screen reveal of their
# password so ICT can hand it over in person.

def _placeholder_email(matric_no: str) -> str:
    sanitized = "".join(ch for ch in matric_no.lower() if ch.isalnum())
    return f"{sanitized}@students.local"


async def _read_people(file: UploadFile, sheet: str, required: set[str]) -> list[dict]:
    try:
        return parse_tabular_file(file.filename or "", await file.read(), required, sheet=sheet)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


def _bulk_create_accounts(
    rows: list[dict], role: str, user: dict[str, Any], db: Client
) -> RosterUploadResponse:
    """
    Create one account per row. Rows whose email or matric number already has an
    account are skipped, so an interrupted upload can simply be repeated.
    """
    try:
        existing = db.table("srms_profiles").select("email, matric_no").execute().data or []
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while checking existing accounts: {exc}",
        )
    seen_emails = {p["email"].lower() for p in existing}
    seen_matrics = {p["matric_no"].lower() for p in existing if p["matric_no"]}

    accounts_created = emails_sent = already_existed = 0
    errors: list[str] = []
    manual_handoff: list[ManualHandoffRecord] = []

    for number, row in enumerate(rows, start=2):  # row 1 is the header
        matric_no = cell_text(row.get("matric_no")) if role == "student" else ""
        full_name = cell_text(row.get("full_name"))
        email = cell_text(row.get("email")).lower()
        label = matric_no or full_name or email

        if not full_name or not (matric_no if role == "student" else email):
            needed = "matric_no" if role == "student" else "email"
            errors.append(f"Row {number}: missing {needed} or full_name.")
            continue

        has_real_email = bool(email)
        if not has_real_email:
            email = _placeholder_email(matric_no)

        if email in seen_emails or (matric_no and matric_no.lower() in seen_matrics):
            already_existed += 1
            continue

        temp_password = _temporary_password()

        try:
            auth_response = supabase_admin.auth.admin.create_user({
                "email": email,
                "password": temp_password,
                "email_confirm": True,
                "app_metadata": {"role": role},
                "user_metadata": {"full_name": full_name},
            })
        except Exception as exc:
            errors.append(f"Row {number}: could not create account for {label}: {exc}")
            continue

        new_user_id = auth_response.user.id

        try:
            db.table("srms_profiles").upsert({
                "id": new_user_id,
                "email": email,
                "full_name": full_name,
                "role": role,
                "department": cell_text(row.get("department")) or None,
                "matric_no": matric_no or None,
                "level": (cell_text(row.get("level")) or None) if role == "student" else None,
                "is_active": True,
                "credentials_email_sent": False,
            }).execute()
        except Exception as exc:
            # Remove the login just created, or a retry would hit "already registered".
            try:
                supabase_admin.auth.admin.delete_user(new_user_id)
            except Exception as cleanup_exc:
                print(f"[IMPORT ERROR] Orphaned login {new_user_id}: {cleanup_exc}")
            errors.append(f"Row {number}: could not save profile for {label}: {exc}")
            continue

        accounts_created += 1
        seen_emails.add(email)
        if matric_no:
            seen_matrics.add(matric_no.lower())

        reason = "No email on file — this is a generated placeholder address."
        if has_real_email:
            try:
                send_credentials_email(email, full_name, matric_no or None, temp_password)
            except Exception as exc:
                reason = f"Email delivery failed: {exc}"
            else:
                emails_sent += 1
                try:
                    db.table("srms_profiles").update({
                        "credentials_email_sent": True,
                        "credentials_sent_at": datetime.now(timezone.utc).isoformat(),
                    }).eq("id", new_user_id).execute()
                except Exception as exc:
                    errors.append(f"Row {number}: emailed {label}, but could not record it: {exc}")
                continue

        manual_handoff.append(ManualHandoffRecord(
            matric_no=matric_no or None,
            full_name=full_name,
            email=email,
            temporary_password=temp_password,
            reason=reason,
        ))

    try:
        _write_audit_log(
            action="STUDENT_ROSTER_UPLOADED" if role == "student" else "LECTURERS_BULK_UPLOADED",
            performed_by=user["id"],
            target_id="MULTIPLE",
            new_value={
                "accounts_created": accounts_created,
                "already_existed": already_existed,
                "emails_sent": emails_sent,
                "manual_handoff_count": len(manual_handoff),
            },
        )
    except HTTPException as exc:
        # Reported beside the passwords, which exist only in this response.
        errors.append(str(exc.detail))

    return RosterUploadResponse(
        total=len(rows),
        accounts_created=accounts_created,
        already_existed=already_existed,
        emails_sent=emails_sent,
        manual_handoff=manual_handoff,
        errors=errors,
    )


@router.post(
    "/students/roster/upload",
    response_model=RosterUploadResponse,
    summary="Bulk-upload a student roster (CSV, Excel, PDF, or Word) — creates accounts immediately.",
)
async def upload_student_roster(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> RosterUploadResponse:
    rows = await _read_people(file, "students", {"matric_no", "full_name"})
    return _bulk_create_accounts(rows, "student", user, db)


@router.post(
    "/lecturers/bulk-upload",
    response_model=RosterUploadResponse,
    summary="Bulk-upload lecturers (CSV, Excel, PDF, or Word) — creates accounts immediately.",
)
async def bulk_upload_lecturers(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> RosterUploadResponse:
    rows = await _read_people(file, "lecturers", {"full_name", "email"})
    return _bulk_create_accounts(rows, "lecturer", user, db)


@router.get(
    "/students/roster",
    response_model=list[StudentAccountRecord],
    summary="List student accounts and their credential-delivery status.",
)
async def list_student_roster(
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> list[StudentAccountRecord]:
    try:
        response = (
            db.table("srms_profiles")
            .select("id, matric_no, full_name, email, department, level, is_active, credentials_email_sent, credentials_sent_at")
            .eq("role", "student")
            .order("full_name")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching students: {exc}",
        )

    return [StudentAccountRecord(**row) for row in (response.data or [])]


@router.post(
    "/students/{user_id}/reset-password",
    response_model=ResetPasswordResponse,
    summary="Generate a new password for a student and email it (or return it for manual hand-off).",
)
async def reset_student_password(
    user_id: UUID,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> ResetPasswordResponse:
    user_id_str = str(user_id)

    try:
        profile_res = (
            db.table("srms_profiles")
            .select("id, email, full_name, matric_no")
            .eq("id", user_id_str)
            .single()
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching student: {exc}",
        )

    profile = profile_res.data
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Student '{user_id_str}' not found.")

    temp_password = _temporary_password()

    try:
        supabase_admin.auth.admin.update_user_by_id(user_id_str, {"password": temp_password})
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to reset password: {exc}",
        )

    is_placeholder = profile["email"].endswith("@students.local")
    emailed = False

    if not is_placeholder:
        try:
            send_credentials_email(profile["email"], profile["full_name"], profile.get("matric_no") or "", temp_password)
            db.table("srms_profiles").update({
                "credentials_email_sent": True,
                "credentials_sent_at": datetime.now(timezone.utc).isoformat(),
            }).eq("id", user_id_str).execute()
            emailed = True
        except Exception:
            pass  # Fall through — password is still returned below for manual hand-off.

    _write_audit_log(
        action="STUDENT_PASSWORD_RESET",
        performed_by=user["id"],
        target_id=user_id_str,
        new_value={"emailed": emailed},
    )

    return ResetPasswordResponse(
        id=user_id_str,
        email=profile["email"],
        temporary_password=temp_password,
        emailed=emailed,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Courses
# ──────────────────────────────────────────────────────────────────────────────

@router.post(
    "/courses",
    response_model=CourseRecord,
    summary="Create a course catalog entry.",
)
async def create_course(
    payload: CourseCreateRequest,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> CourseRecord:
    try:
        response = db.table("courses").insert(payload.model_dump()).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while creating course: {exc}",
        )

    row = response.data[0]

    _write_audit_log(
        action="COURSE_CREATED",
        performed_by=user["id"],
        target_id=str(row["course_id"]),
        new_value=payload.model_dump(),
    )

    return CourseRecord(
        course_id=str(row["course_id"]),
        course_code=row["course_code"],
        course_title=row["course_title"],
        unit_load=row["unit_load"],
    )


@router.get(
    "/courses",
    response_model=list[CourseRecord],
    summary="List every course in the catalog.",
)
async def list_courses(
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> list[CourseRecord]:
    try:
        response = db.table("courses").select(
            "course_id, course_code, course_title, unit_load"
        ).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching courses: {exc}",
        )

    return [
        CourseRecord(
            course_id=str(r["course_id"]),
            course_code=r["course_code"],
            course_title=r["course_title"],
            unit_load=r["unit_load"],
        )
        for r in (response.data or [])
    ]


@router.post(
    "/courses/{course_id}/assign",
    summary="Assign a lecturer to teach a course for a given session/semester.",
)
async def assign_lecturer(
    course_id: UUID,
    payload: LecturerAssignRequest,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> dict:
    row = {
        "lecturer_id": str(payload.lecturer_id),
        "course_id": str(course_id),
        "session": payload.session,
        "semester": payload.semester,
    }

    try:
        db.table("lecturer_courses").upsert(
            row, on_conflict="lecturer_id,course_id,session,semester"
        ).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while assigning lecturer: {exc}",
        )

    _write_audit_log(
        action="LECTURER_ASSIGNED",
        performed_by=user["id"],
        target_id=str(course_id),
        new_value=row,
    )

    return {"message": "Lecturer assigned.", **row}


@router.post(
    "/courses/bulk-upload",
    response_model=CourseBulkUploadResponse,
    summary="Bulk-upload a course catalog with lecturer assignment (CSV, Excel, PDF, or Word).",
)
async def bulk_upload_courses(
    session: str | None = None,
    semester: str | None = None,
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> CourseBulkUploadResponse:
    # `session` and `semester` apply to every row that has no such column of its own.
    if semester and semester not in ("First", "Second"):
        raise HTTPException(status_code=400, detail="semester must be 'First' or 'Second'.")

    contents = await file.read()

    try:
        raw_rows = parse_tabular_file(
            file.filename,
            contents,
            required_columns={"course_code", "course_title", "unit_load", "lecturer_name"},
            sheet="courses",
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    try:
        lecturers_res = (
            db.table("srms_profiles")
            .select("id, full_name")
            .eq("role", "lecturer")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching lecturers: {exc}",
        )

    # Case-insensitive name -> [lecturer_id, ...] (a name could match more
    # than one account, in which case we treat it as unresolved).
    lecturer_lookup: dict[str, list[str]] = {}
    for lect in lecturers_res.data or []:
        key = lect["full_name"].strip().lower()
        lecturer_lookup.setdefault(key, []).append(lect["id"])

    courses_created = 0
    courses_updated = 0
    lecturers_assigned = 0
    unmatched: list[UnmatchedLecturer] = []

    for row in raw_rows:
        course_code = str(row.get("course_code", "")).strip().upper().replace(" ", "")
        course_title = str(row.get("course_title", "")).strip()
        lecturer_name = cell_text(row.get("lecturer_name"))
        row_session = cell_text(row.get("session")) or (session or "")
        row_semester = cell_text(row.get("semester")).capitalize() or (semester or "")

        if not row_session or row_semester not in ("First", "Second"):
            unmatched.append(UnmatchedLecturer(
                course_code=course_code or "UNKNOWN",
                lecturer_name=lecturer_name,
                reason="Missing session, or semester is not First or Second.",
            ))
            continue

        try:
            unit_load = int(float(row.get("unit_load", 0)))
        except (TypeError, ValueError):
            unmatched.append(UnmatchedLecturer(
                course_code=course_code or "UNKNOWN",
                lecturer_name=lecturer_name,
                reason="Invalid or missing unit_load.",
            ))
            continue

        if not course_code or not course_title:
            unmatched.append(UnmatchedLecturer(
                course_code=course_code or "UNKNOWN",
                lecturer_name=lecturer_name,
                reason="Missing course_code or course_title.",
            ))
            continue

        course_row = {
            "course_code": course_code,
            "course_title": course_title,
            "unit_load": unit_load,
            "department": cell_text(row.get("department")) or None,
            "level": cell_text(row.get("level")) or None,
        }

        try:
            existing = (
                db.table("courses")
                .select("course_id")
                .eq("course_code", course_code)
                .execute()
            )
            if existing.data:
                course_id = existing.data[0]["course_id"]
                db.table("courses").update(course_row).eq("course_code", course_code).execute()
                courses_updated += 1
            else:
                inserted = db.table("courses").insert(course_row).execute()
                course_id = inserted.data[0]["course_id"]
                courses_created += 1
        except Exception as exc:
            unmatched.append(UnmatchedLecturer(
                course_code=course_code,
                lecturer_name=lecturer_name,
                reason=f"Database error while saving course: {exc}",
            ))
            continue

        matches = lecturer_lookup.get(lecturer_name.lower(), [])
        if len(matches) != 1:
            reason = "No lecturer found with this name." if not matches else "Multiple lecturers share this name — assign manually."
            unmatched.append(UnmatchedLecturer(course_code=course_code, lecturer_name=lecturer_name, reason=reason))
            continue

        try:
            db.table("lecturer_courses").upsert(
                {
                    "lecturer_id": matches[0],
                    "course_id": course_id,
                    "session": row_session,
                    "semester": row_semester,
                },
                on_conflict="lecturer_id,course_id,session,semester",
            ).execute()
            lecturers_assigned += 1
        except Exception as exc:
            unmatched.append(UnmatchedLecturer(
                course_code=course_code,
                lecturer_name=lecturer_name,
                reason=f"Database error while assigning lecturer: {exc}",
            ))

    _write_audit_log(
        action="COURSES_BULK_UPLOADED",
        performed_by=user["id"],
        target_id="MULTIPLE",
        new_value={
            "courses_created": courses_created,
            "courses_updated": courses_updated,
            "lecturers_assigned": lecturers_assigned,
            "unmatched_count": len(unmatched),
        },
    )

    return CourseBulkUploadResponse(
        total=len(raw_rows),
        courses_created=courses_created,
        courses_updated=courses_updated,
        lecturers_assigned=lecturers_assigned,
        unmatched=unmatched,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Result approval / publishing
# ──────────────────────────────────────────────────────────────────────────────

@router.get(
    "/results/pending",
    response_model=list[PendingResultGroup],
    summary="List (course, session, semester) batches awaiting approval.",
)
async def list_pending_results(
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> list[PendingResultGroup]:
    try:
        response = (
            db.table("results")
            .select(
                "course_id, session, semester, approval_status, return_reason, "
                "courses(course_code, course_title), "
                "srms_profiles!results_submitted_by_fkey(full_name)"
            )
            .in_("approval_status", ["SUBMITTED", "RETURNED"])
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching pending results: {exc}",
        )

    grouped: dict[tuple[str, str, str], dict] = {}
    for row in response.data or []:
        key = (str(row["course_id"]), row["session"], row["semester"])
        if key not in grouped:
            course = row.get("courses") or {}
            grouped[key] = {
                "course_id": key[0],
                "course_code": course.get("course_code", "N/A"),
                "course_title": course.get("course_title", "N/A"),
                "session": key[1],
                "semester": key[2],
                "submitted_count": 0,
                "returned_count": 0,
                "return_reason": None,
                "submitted_by": [],
            }
        lecturer = (row.get("srms_profiles") or {}).get("full_name")
        if lecturer and lecturer not in grouped[key]["submitted_by"]:
            grouped[key]["submitted_by"].append(lecturer)
        if row["approval_status"] == "RETURNED":
            grouped[key]["returned_count"] += 1
            grouped[key]["return_reason"] = row["return_reason"]
        else:
            grouped[key]["submitted_count"] += 1

    return [PendingResultGroup(**g) for g in grouped.values()]


@router.post(
    "/results/approve",
    response_model=ResultApprovalResponse,
    summary="Approve and publish a submitted (course, session, semester) batch.",
)
async def approve_results(
    payload: ResultApprovalRequest,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> ResultApprovalResponse:
    course_id_str = str(payload.course_id)

    try:
        fetch_response = (
            db.table("results")
            .select("*, courses(course_code)")
            .eq("course_id", course_id_str)
            .eq("session", payload.session)
            .eq("semester", payload.semester)
            .in_("approval_status", ["SUBMITTED", "RETURNED"])
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching results to approve: {exc}",
        )

    rows: list[dict] = fetch_response.data or []
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No SUBMITTED results found for that course/session/semester.",
        )
    if any(r["approval_status"] == "RETURNED" for r in rows):
        # Part of the class would be published and the rest left behind.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The lecturer is still correcting this batch and has not resubmitted all of it.",
        )

    now = datetime.now(timezone.utc).isoformat()

    try:
        db.table("results").update({
            "approval_status": "PUBLISHED",
            "approved_by": user["id"],
            "approved_at": now,
        }).eq("course_id", course_id_str).eq("session", payload.session).eq(
            "semester", payload.semester
        ).eq("approval_status", "SUBMITTED").execute()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while publishing results: {exc}",
        )

    # ── Anchor the approved batch ────────────────────────────────────────────
    # The digest covers academic content only, in canonical order, so it can be
    # recomputed from the published rows later and still match.
    attested = canonical_batch_payload(rows)
    digest = compute_digest(attested)
    course_code = (rows[0].get("courses") or {}).get("course_code") or ""

    # Best-effort, exactly as for transcript anchors: results are already
    # published at this point, and a chain outage must not roll that back or
    # fail the admin's request.
    publication = publish_digest(digest)
    if publication.error and chain_is_configured():
        print(f"[CHAIN] Batch anchor {digest[:12]}… failed: {publication.error}")

    try:
        supabase_admin.table("result_batch_anchors").upsert({
            "digest": digest,
            "course_id": course_id_str,
            "course_code": course_code,
            "session": payload.session,
            "semester": payload.semester,
            "record_count": len(attested),
            "payload": {"results": attested},
            "approved_by": user["id"],
            "chain_tx_hash": publication.tx_hash,
            "chain_network": publication.network if publication.tx_hash else None,
        }, on_conflict="digest").execute()
    except Exception as exc:  # noqa: BLE001
        # Storing the anchor is secondary to publishing the results, which have
        # already succeeded — surface it without failing the approval.
        print(f"[CHAIN] Could not store batch anchor {digest[:12]}…: {exc}")

    # The approval itself was recorded by the database when the rows changed.
    # This adds the fingerprint, so losing it must not report a failed approval.
    try:
        _write_audit_log(
            action="RESULTS_FINGERPRINTED",
            performed_by=user["id"],
            target_id=f"{course_id_str}:{payload.session}:{payload.semester}",
            new_value={
                "course_code": course_code,
                "session": payload.session,
                "semester": payload.semester,
                "record_count": len(rows),
                "sha256_digest": digest,
                "chain_tx_hash": publication.tx_hash,
            },
        )
    except HTTPException:
        pass  # already printed; the digest is also in result_batch_anchors

    return ResultApprovalResponse(
        message=f"Published {len(rows)} result(s).",
        course_id=course_id_str,
        session=payload.session,
        semester=payload.semester,
        record_count=len(attested),
        digest=digest,
        chain_tx_hash=publication.tx_hash,
        chain_network=publication.network if publication.tx_hash else None,
        chain_status=chain_status_for(publication.tx_hash, publication.network),
    )


@router.post(
    "/results/reject",
    response_model=ResultRejectionResponse,
    summary="Send a submitted batch back to the lecturer with a reason.",
)
async def reject_results(
    payload: ResultRejectionRequest,
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> ResultRejectionResponse:
    """Only submitted results can go back; a published result stays published."""
    try:
        response = (
            db.table("results")
            .update({
                "approval_status": "RETURNED",
                "return_reason": payload.reason,
                "returned_by": user["id"],
                "returned_at": datetime.now(timezone.utc).isoformat(),
            })
            .eq("course_id", str(payload.course_id))
            .eq("session", payload.session)
            .eq("semester", payload.semester)
            .eq("approval_status", "SUBMITTED")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while returning results: {exc}",
        )

    count = len(response.data or [])
    if not count:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No SUBMITTED results found for that course/session/semester.",
        )

    return ResultRejectionResponse(
        message=f"Sent {count} result(s) back to the lecturer.", record_count=count
    )


@router.get(
    "/results/anchors",
    response_model=list[ResultBatchAnchorRecord],
    summary="List approved result batches and their on-chain anchoring state.",
)
async def list_batch_anchors(
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> list[ResultBatchAnchorRecord]:
    """
    Admin-only by policy. A batch digest covers a whole cohort, so unlike a
    student's own transcript code it is never publicly resolvable — see the
    privacy note in sql/add_result_batch_anchors.sql.
    """
    try:
        response = (
            db.table("result_batch_anchors")
            .select(
                "digest, course_id, course_code, session, semester, record_count, "
                "approved_by, chain_tx_hash, chain_network, chain_confirmed_at, created_at"
            )
            .order("created_at", desc=True)
            .limit(200)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching batch anchors: {exc}",
        )

    records: list[ResultBatchAnchorRecord] = []
    for row in response.data or []:
        tx_hash = row.get("chain_tx_hash")
        confirmed = row.get("chain_confirmed_at")
        if confirmed and not isinstance(confirmed, datetime):
            confirmed = datetime.fromisoformat(confirmed)

        records.append(
            ResultBatchAnchorRecord(
                **{k: v for k, v in row.items() if k != "chain_confirmed_at"},
                chain_confirmed_at=confirmed,
                chain_explorer_url=explorer_url(tx_hash) if tx_hash else None,
                chain_status=chain_status_for(tx_hash, row.get("chain_network"), confirmed),
            )
        )

    return records


# ──────────────────────────────────────────────────────────────────────────────
# Audit log
# ──────────────────────────────────────────────────────────────────────────────

@router.get(
    "/audit-logs",
    response_model=list[AuditLogRecord],
    summary="View the immutable audit trail.",
)
async def get_audit_logs(
    offset: int = Query(0, ge=0, description="Entries to skip, for reading further back."),
    user: dict[str, Any] = Depends(_admin_guard),
    db: Client = Depends(get_db),
) -> list[AuditLogRecord]:
    try:
        response = (
            db.table("audit_logs")
            .select("*")
            .order("timestamp", desc=True)
            .order("id")
            .range(offset, offset + 499)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching audit logs: {exc}",
        )

    return [AuditLogRecord(**row) for row in (response.data or [])]
