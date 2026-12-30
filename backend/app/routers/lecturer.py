"""
Lecturer Router
───────────────
All endpoints here require the caller to hold `role == 'lecturer'`
inside their Supabase JWT claims. See backend/sql/schema.sql for the full
table definitions; lecturer-course assignment and grade approval are
managed by an admin (routers/admin.py), not by lecturers themselves.

Tables expected in Supabase:
  - courses            (course_id, course_code, course_title, unit_load)
  - lecturer_courses    (lecturer_id, course_id, session, semester)
  - results             (result_id, student_id, course_id, session, semester,
                         ca_score, exam_score, score, letter_grade,
                         registration_status, approval_status, return_reason)
  - audit_logs          (id, action, performed_by, target_id, old_value, new_value, timestamp)

Grade changes are not logged from here. Triggers on `results`
(sql/add_result_security.sql) write the audit entry in the same transaction as
the change, so no code path, including a bulk upload, can skip it.
"""

import math
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from app.schemas.schemas import (
    BatchGradeItem,
    BatchUploadResponse,
    CourseRecord,
    CourseRosterEntry,
    GradeEntryPayload,
    GradeEntryResponse,
    ResubmitResponse,
    ResultApprovalRequest,
    ReturnedBatchRecord,
    ScoreUpdatePayload,
    ScoreUpdateResponse,
    HashAnchorResponse,
)
from supabase import Client

from app.dependencies.auth import get_db, verify_role
from app.utils.file_parsing import cell_text, parse_tabular_file
from app.utils.grading import CA_MAX, EXAM_MAX, compute_letter_grade, total_score
from app.utils.web3_anchor import generate_result_anchor

router = APIRouter(prefix="/api/lecturer", tags=["Lecturer"])

_lecturer_guard = verify_role(["lecturer", "admin"])


# ──────────────────────────────────────────────────────────────────────────────
# Course-ownership guards
# ──────────────────────────────────────────────────────────────────────────────
# These are the first of two independent layers. Queries now run as the caller
# (app/database.py), so the RLS policies in sql/schema.sql would already return
# zero rows for another lecturer's course — but a silent empty result is a poor
# API contract. These helpers turn that into an explicit 403, and keep the
# authorisation rule readable in the router rather than only in SQL.
# Admins pass through (`_lecturer_guard` admits them for oversight).


def _teaching_assignments(db: Client, lecturer_id: str) -> set[str]:
    """Every "course_id:session:semester" the lecturer is assigned to teach."""
    try:
        response = (
            db.table("lecturer_courses")
            .select("course_id, session, semester")
            .eq("lecturer_id", lecturer_id)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while checking course assignments: {exc}",
        )

    return {
        f"{row['course_id']}:{row['session']}:{row['semester']}"
        for row in (response.data or [])
    }


def _course_code(db: Client, course_id: str) -> str:
    """Resolve a course_id to its code — student_courses keys off the code."""
    try:
        response = (
            db.table("courses")
            .select("course_code")
            .eq("course_id", course_id)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching course: {exc}",
        )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Course '{course_id}' not found.",
        )

    return response.data[0]["course_code"]


def _assert_teaches(
    db: Client, user: dict[str, Any], course_id: str, session: str, semester: str
) -> None:
    """Raise 403 unless the caller is assigned to this course for this term."""
    if user.get("role") == "admin":
        return

    if f"{course_id}:{session}:{semester}" not in _teaching_assignments(db, user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "You are not assigned to teach this course for "
                f"{session} {semester} semester."
            ),
        )


# Results in these states belong to the admin; a lecturer can no longer edit them.
LOCKED_STATUSES = ("APPROVED", "PUBLISHED")

_LOCKED_DETAIL = (
    "This grade has already been approved and published, so it can no "
    "longer be edited here. Ask an admin to correct it."
)


def _locked_students(db: Client, course_id: str, session: str, semester: str) -> set[str]:
    """Students whose grade for this course and term is already locked."""
    response = (
        db.table("results")
        .select("student_id")
        .eq("course_id", course_id)
        .eq("session", session)
        .eq("semester", semester)
        .in_("approval_status", list(LOCKED_STATUSES))
        .execute()
    )
    return {str(row["student_id"]) for row in (response.data or [])}


async def execute_merge_engine(db: Client, parsed_grades: list[dict], user: dict):
    """
    Reconciles uploaded (matric_no, course_code, session, semester,
    ca_score, exam_score) rows against real course registrations and inserts `results` rows with
    `approval_status='SUBMITTED'` — nothing becomes visible to students
    until an admin approves + publishes the batch (see routers/admin.py).
    """
    mapped_count = 0
    pending_count = 0
    errors = []

    matric_numbers = list(set(item["matric_no"] for item in parsed_grades))
    course_codes = list(set(item["course_code"] for item in parsed_grades))

    # 1. Fetch Student Profiles
    profiles_res = db.table("srms_profiles").select("id, matric_no").in_("matric_no", matric_numbers).execute()
    profile_map = {row["matric_no"]: row["id"] for row in profiles_res.data}

    # 2. Fetch Course catalog IDs (results.course_id is a FK, not course_code)
    courses_res = db.table("courses").select("course_id, course_code").in_("course_code", course_codes).execute()
    course_id_map = {row["course_code"]: row["course_id"] for row in courses_res.data}

    # 3. Fetch Course Registration Data (The Truth Source)
    student_ids = list(profile_map.values())
    reg_res = (
        db.table("student_courses")
        .select("student_id, course_code, session, semester")
        .in_("student_id", student_ids)
        .execute()
    )
    registered_lookup = {
        f"{row['student_id']}:{row['course_code']}:{row['session']}:{row['semester']}"
        for row in reg_res.data
    }

    # 4. Process and Route the Grades
    # A lecturer may only submit grades for courses they're assigned to this
    # term; admins may submit for any. Rejected rows are reported per-course
    # rather than failing the whole upload, so one stray row in a spreadsheet
    # doesn't discard the rest of the batch.
    assignments: set[str] | None = (
        None if user.get("role") == "admin" else _teaching_assignments(db, user["id"])
    )
    rejected_courses: set[str] = set()

    # Keyed by the table's natural key: Postgres refuses an upsert that touches
    # the same row twice, so a student listed twice must be reduced to one row.
    results_to_insert: dict[tuple[str, str, str, str], dict] = {}
    locked: dict[tuple[str, str, str], set[str]] = {}

    for item in parsed_grades:
        student_id = profile_map.get(item["matric_no"])
        course_id = course_id_map.get(item["course_code"])

        if not student_id:
            errors.append(f"Student {item['matric_no']} not found in system.")
            continue
        if not course_id:
            errors.append(f"Course {item['course_code']} not found in catalog.")
            continue

        if assignments is not None:
            assignment_key = f"{course_id}:{item['session']}:{item['semester']}"
            if assignment_key not in assignments:
                if item["course_code"] not in rejected_courses:
                    rejected_courses.add(item["course_code"])
                    errors.append(
                        f"Not authorised to submit grades for {item['course_code']} "
                        f"({item['session']}, {item['semester']} semester) — "
                        "you are not assigned to teach it. Those rows were skipped."
                    )
                continue

            term = (course_id, item["session"], item["semester"])
            if term not in locked:
                locked[term] = _locked_students(db, *term)
            if student_id in locked[term]:
                errors.append(
                    f"{item['matric_no']}: {item['course_code']} is already published, "
                    "so it was left unchanged."
                )
                continue

        key = (student_id, course_id, item["session"], item["semester"])
        if key in results_to_insert:
            errors.append(
                f"{item['matric_no']} is listed more than once for {item['course_code']}; "
                "the first row was used."
            )
            continue

        lookup_key = f"{student_id}:{item['course_code']}:{item['session']}:{item['semester']}"
        registration_status = "MAPPED" if lookup_key in registered_lookup else "PENDING_REGISTRATION"

        if registration_status == "MAPPED":
            mapped_count += 1
        else:
            pending_count += 1

        score = total_score(item["ca_score"], item["exam_score"])
        results_to_insert[key] = {
            "student_id": student_id,
            "course_id": course_id,
            "session": item["session"],
            "semester": item["semester"],
            "ca_score": item["ca_score"],
            "exam_score": item["exam_score"],
            "score": score,
            "letter_grade": compute_letter_grade(score),
            "registration_status": registration_status,
            "approval_status": "SUBMITTED",
            "approved_by": None,
            "approved_at": None,
            "submitted_by": user["id"],
        }

    # 5. Batch Insert
    if results_to_insert:
        try:
            db.table("results").upsert(
                list(results_to_insert.values()),
                on_conflict="student_id,course_id,session,semester",
            ).execute()
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"No grades were saved. Database error: {exc}",
            )

    return {
        "total_processed": len(parsed_grades),
        "mapped_count": mapped_count,
        "pending_vault_count": pending_count,
        "errors": errors
    }
    
def _mark(value: object, maximum: int, name: str) -> float:
    """One mark from a spreadsheet cell, or a ValueError a lecturer can act on."""
    text = cell_text(value)
    try:
        mark = float(text)
    except ValueError:
        mark = math.nan
    if not 0 <= mark <= maximum:  # also false for NaN
        raise ValueError(f"{name} must be a number from 0 to {maximum}, not '{text}'")
    return round(mark, 2)


@router.post(
    "/results/upload-universal",
    summary="Parse grades from any file format (CSV, Excel, PDF, Word, TXT).",
)
async def upload_results_universal(
    session: str,
    semester: str,
    file: UploadFile = File(...),
    user: dict = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
):
    if semester not in ("First", "Second"):
        raise HTTPException(status_code=400, detail="semester must be 'First' or 'Second'.")

    contents = await file.read()

    try:
        raw_rows = parse_tabular_file(
            file.filename, contents, required_columns={"matric_no", "course_code", "ca_score", "exam_score"}
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error parsing {file.filename}: {str(e)}")

    # A bad mark is reported by row and skipped, so one typo doesn't discard the
    # rest of the sheet. The session and semester apply to the whole file.
    parsed_grades: list[dict] = []
    row_errors: list[str] = []
    for number, row in enumerate(raw_rows, start=2):
        matric_no = cell_text(row.get("matric_no"))
        course_code = cell_text(row.get("course_code")).replace(" ", "").upper()
        if not matric_no and not course_code:
            continue
        try:
            ca_score = _mark(row.get("ca_score"), CA_MAX, "ca_score")
            exam_score = _mark(row.get("exam_score"), EXAM_MAX, "exam_score")
        except ValueError as exc:
            row_errors.append(f"Row {number} ({matric_no}): {exc}. This row was skipped.")
            continue
        parsed_grades.append({
            "matric_no": matric_no,
            "course_code": course_code,
            "ca_score": ca_score,
            "exam_score": exam_score,
            "session": session,
            "semester": semester,
        })

    result = await execute_merge_engine(db, parsed_grades, user)
    result["total_processed"] += len(row_errors)
    result["errors"] = row_errors + result["errors"]
    return result

@router.post(
    "/results/batch-upload",
    response_model=BatchUploadResponse,
    summary="Batch upload grades and run the auto-reconciliation engine.",
)
async def batch_upload_results(
    payload: list[BatchGradeItem],
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> BatchUploadResponse:
    """
    Ingests grades, checks against student course registrations, and routes
    to MAPPED or PENDING_REGISTRATION. Delegates to the same reconciliation
    engine used by `/results/upload-universal` to avoid maintaining two
    divergent copies of the merge logic.
    """
    parsed_grades = [item.model_dump() for item in payload]
    result = await execute_merge_engine(db, parsed_grades, user)

    return BatchUploadResponse(
        total_processed=result["total_processed"],
        mapped_count=result["mapped_count"],
        pending_vault_count=result["pending_vault_count"],
        errors=result["errors"],
    )
@router.get(
    "/courses",
    response_model=list[CourseRecord],
    summary="Fetch all courses assigned to the authenticated lecturer.",
)
async def get_lecturer_courses(
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> list[CourseRecord]:
    """
    Returns every course the lecturer is currently assigned to, via the
    `lecturer_courses` term-assignment table (assignment is per-session/
    semester and is set by an admin — see routers/admin.py).
    """
    lecturer_id: str = user["id"]

    try:
        response = (
            db.table("lecturer_courses")
            .select("courses(course_id, course_code, course_title, unit_load)")
            .eq("lecturer_id", lecturer_id)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching courses: {exc}",
        )

    rows: list[dict] = response.data or []

    if not rows:
        return []

    seen_ids: set[str] = set()
    course_records: list[CourseRecord] = []
    for r in rows:
        course: dict = r.get("courses") or {}
        course_id = str(course.get("course_id", ""))
        if not course_id or course_id in seen_ids:
            continue
        seen_ids.add(course_id)
        course_records.append(
            CourseRecord(
                course_id=course_id,
                course_code=course["course_code"],
                course_title=course["course_title"],
                unit_load=course["unit_load"],
            )
        )

    return course_records


# ──────────────────────────────────────────────────────────────────────────────
# GET /api/lecturer/courses/{course_id}/students
# ──────────────────────────────────────────────────────────────────────────────

@router.get(
    "/courses/{course_id}/students",
    response_model=list[CourseRosterEntry],
    summary="Fetch the grading roster for a course in a given session/semester.",
)
async def get_course_roster(
    course_id: str,
    session: str,
    semester: str,
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> list[CourseRosterEntry]:
    """
    Returns one row per student the lecturer needs to grade, built from two
    sources so neither ordering of events strands anyone:

      - `student_courses` — everyone who registered for the course this term,
        whether or not a grade exists for them yet.
      - `results` — grades already on file, including those uploaded for
        students who never registered (`is_registered=False`). Those are the
        "pending vault" rows that stay invisible to the student until the
        registration lands; surfacing them here is what makes them fixable.
    """
    if semester not in ("First", "Second"):
        raise HTTPException(status_code=400, detail="semester must be 'First' or 'Second'.")

    _assert_teaches(db, user, course_id, session, semester)

    course_code = _course_code(db, course_id)

    try:
        registrations_res = (
            db.table("student_courses")
            .select("student_id, srms_profiles(matric_no, full_name)")
            .eq("course_code", course_code)
            .eq("session", session)
            .eq("semester", semester)
            .execute()
        )
        results_res = (
            db.table("results")
            # `results` has three FKs to srms_profiles (student_id,
            # submitted_by, approved_by), so the embed must name the
            # constraint or PostgREST rejects it as ambiguous (PGRST201).
            .select(
                "result_id, student_id, ca_score, exam_score, score, letter_grade, "
                "registration_status, approval_status, return_reason, "
                "srms_profiles!results_student_id_fkey(matric_no, full_name)"
            )
            .eq("course_id", course_id)
            .eq("session", session)
            .eq("semester", semester)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching roster: {exc}",
        )

    results_by_student: dict[str, dict] = {
        str(row["student_id"]): row for row in (results_res.data or [])
    }

    roster: dict[str, CourseRosterEntry] = {}

    for row in registrations_res.data or []:
        student_id = str(row["student_id"])
        profile = row.get("srms_profiles") or {}
        result = results_by_student.get(student_id)
        roster[student_id] = CourseRosterEntry(
            student_id=student_id,
            matric_no=profile.get("matric_no"),
            full_name=profile.get("full_name", "Unknown"),
            is_registered=True,
            result_id=str(result["result_id"]) if result else None,
            ca_score=result["ca_score"] if result else None,
            exam_score=result["exam_score"] if result else None,
            score=float(result["score"]) if result else None,
            letter_grade=result["letter_grade"] if result else None,
            registration_status=result["registration_status"] if result else None,
            approval_status=result["approval_status"] if result else None,
            return_reason=result["return_reason"] if result else None,
        )

    # Graded-but-unregistered students aren't in the loop above — add them so
    # the lecturer can see the grade landed even though the student can't.
    for student_id, result in results_by_student.items():
        if student_id in roster:
            continue
        profile = result.get("srms_profiles") or {}
        roster[student_id] = CourseRosterEntry(
            student_id=student_id,
            matric_no=profile.get("matric_no"),
            full_name=profile.get("full_name", "Unknown"),
            is_registered=False,
            result_id=str(result["result_id"]),
            ca_score=result["ca_score"],
            exam_score=result["exam_score"],
            score=float(result["score"]),
            letter_grade=result["letter_grade"],
            registration_status=result["registration_status"],
            approval_status=result["approval_status"],
            return_reason=result["return_reason"],
        )

    return sorted(roster.values(), key=lambda e: (e.matric_no or "~", e.full_name))


# ──────────────────────────────────────────────────────────────────────────────
# PUT /api/lecturer/results/entry
# ──────────────────────────────────────────────────────────────────────────────

@router.put(
    "/results/entry",
    response_model=GradeEntryResponse,
    summary="Enter or overwrite one student's score from the grading table.",
)
async def enter_result_score(
    payload: GradeEntryPayload,
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> GradeEntryResponse:
    """
    Addressed by (student, course, session, semester) rather than `result_id`,
    so the same call works whether the student already has a grade on file or
    is being graded for the first time. Mirrors the merge engine: the letter
    grade is computed server-side, `registration_status` is derived from the
    student's actual registration, and the row lands as `SUBMITTED` pending
    admin approval.
    """
    course_id = str(payload.course_id)
    student_id = str(payload.student_id)

    _assert_teaches(db, user, course_id, payload.session, payload.semester)

    course_code = _course_code(db, course_id)

    try:
        existing_res = (
            db.table("results")
            .select("result_id, score, letter_grade, approval_status")
            .eq("student_id", student_id)
            .eq("course_id", course_id)
            .eq("session", payload.session)
            .eq("semester", payload.semester)
            .execute()
        )
        registration_res = (
            db.table("student_courses")
            .select("id")
            .eq("student_id", student_id)
            .eq("course_code", course_code)
            .eq("session", payload.session)
            .eq("semester", payload.semester)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while reading current state: {exc}",
        )

    existing: dict | None = (existing_res.data or [None])[0]
    registration_status = "MAPPED" if registration_res.data else "PENDING_REGISTRATION"
    if (
        existing
        and existing["approval_status"] in LOCKED_STATUSES
        and user.get("role") != "admin"
    ):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=_LOCKED_DETAIL)

    score = total_score(payload.ca_score, payload.exam_score)
    new_grade = compute_letter_grade(score)

    row = {
        "student_id": student_id,
        "course_id": course_id,
        "session": payload.session,
        "semester": payload.semester,
        "ca_score": payload.ca_score,
        "exam_score": payload.exam_score,
        "score": score,
        "letter_grade": new_grade,
        "registration_status": registration_status,
        # Any edit reverts the record to SUBMITTED — see update_result_score.
        "approval_status": "SUBMITTED",
        "approved_by": None,
        "approved_at": None,
        "submitted_by": user["id"],
    }

    try:
        upsert_response = (
            db.table("results")
            .upsert(row, on_conflict="student_id,course_id,session,semester")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while saving grade: {exc}",
        )

    if not upsert_response.data:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Grade upsert returned no data.",
        )

    result_id = str(upsert_response.data[0]["result_id"])

    return GradeEntryResponse(
        result_id=result_id,
        student_id=student_id,
        created=existing is None,
        old_score=float(existing["score"]) if existing else None,
        old_grade=existing["letter_grade"] if existing else None,
        new_score=score,
        new_grade=new_grade,
        registration_status=registration_status,
    )


# ──────────────────────────────────────────────────────────────────────────────
# PUT /api/lecturer/results/update
# ──────────────────────────────────────────────────────────────────────────────

@router.put(
    "/results/update",
    response_model=ScoreUpdateResponse,
    summary="Update a student's score.",
)
async def update_result_score(
    payload: ScoreUpdatePayload,
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> ScoreUpdateResponse:
    """
    1. Fetches the existing result record (404 if not found).
    2. Calculates the new letter grade server-side.
    3. Persists the updated score and grade.
    4. The database records the old and new marks in the audit log.
    """
    result_id_str = str(payload.result_id)

    # ── Step 1: Read current state ────────────────────────────────────────────
    try:
        fetch_response = (
            db.table("results")
            .select("result_id, student_id, course_id, session, semester, score, letter_grade, approval_status")
            .eq("result_id", result_id_str)
            .single()
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching result record: {exc}",
        )

    existing: dict | None = fetch_response.data
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Result record '{result_id_str}' not found.",
        )

    # A result_id alone says nothing about who owns the grade — check the
    # course it belongs to before letting the edit through.
    _assert_teaches(
        db, user, str(existing["course_id"]), existing["session"], existing["semester"]
    )

    if existing["approval_status"] in LOCKED_STATUSES and user.get("role") != "admin":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=_LOCKED_DETAIL)

    old_score: float = float(existing["score"])
    old_grade: str = existing["letter_grade"]

    # ── Step 2: Compute new grade server-side ────────────────────────────────
    score = total_score(payload.ca_score, payload.exam_score)
    new_grade: str = compute_letter_grade(score)

    # ── Step 3: Persist the update ────────────────────────────────────────────
    # Any edit reverts the record to SUBMITTED — a previously approved or
    # published grade must be re-approved by an admin before it's visible
    # to the student again, so a post-publish edit can't silently slip through.
    try:
        update_response = (
            db.table("results")
            .update({
                "ca_score": payload.ca_score,
                "exam_score": payload.exam_score,
                "score": score,
                "letter_grade": new_grade,
                "approval_status": "SUBMITTED",
                "approved_by": None,
                "approved_at": None,
            })
            .eq("result_id", result_id_str)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while updating result: {exc}",
        )

    if not update_response.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Update operation returned no data — record may not exist.",
        )

    return ScoreUpdateResponse(
        result_id=result_id_str,
        old_score=old_score,
        new_score=score,
        old_grade=old_grade,
        new_grade=new_grade,
    )


# ──────────────────────────────────────────────────────────────────────────────
# Batches an admin sent back
# ──────────────────────────────────────────────────────────────────────────────

@router.get(
    "/results/returned",
    response_model=list[ReturnedBatchRecord],
    summary="List batches an admin has sent back for correction.",
)
async def list_returned_batches(
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> list[ReturnedBatchRecord]:
    """RLS limits a lecturer to the courses they are assigned to."""
    try:
        response = (
            db.table("results")
            .select(
                "course_id, session, semester, return_reason, returned_at, "
                "courses(course_code, course_title)"
            )
            .eq("approval_status", "RETURNED")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching returned results: {exc}",
        )

    batches: dict[tuple[str, str, str], ReturnedBatchRecord] = {}
    for row in response.data or []:
        key = (str(row["course_id"]), row["session"], row["semester"])
        if key not in batches:
            course = row.get("courses") or {}
            batches[key] = ReturnedBatchRecord(
                course_id=key[0],
                course_code=course.get("course_code", "N/A"),
                course_title=course.get("course_title", "N/A"),
                session=key[1],
                semester=key[2],
                returned_count=0,
                reason=row["return_reason"],
                returned_at=row["returned_at"],
            )
        batches[key].returned_count += 1

    return list(batches.values())


@router.post(
    "/results/resubmit",
    response_model=ResubmitResponse,
    summary="Send a returned batch back to the admin for approval.",
)
async def resubmit_batch(
    payload: ResultApprovalRequest,
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> ResubmitResponse:
    """
    Saving a corrected mark resubmits that one student. This resubmits everyone
    in the batch whose mark was already right.
    """
    course_id = str(payload.course_id)
    _assert_teaches(db, user, course_id, payload.session, payload.semester)

    try:
        response = (
            db.table("results")
            .update({"approval_status": "SUBMITTED"})
            .eq("course_id", course_id)
            .eq("session", payload.session)
            .eq("semester", payload.semester)
            .eq("approval_status", "RETURNED")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while resubmitting results: {exc}",
        )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="There are no returned results to resubmit for this course and term.",
        )

    return ResubmitResponse(resubmitted=len(response.data))


# ──────────────────────────────────────────────────────────────────────────────
# POST /api/lecturer/results/anchor
# ──────────────────────────────────────────────────────────────────────────────

@router.post(
    "/results/anchor",
    response_model=HashAnchorResponse,
    summary="Finalize and cryptographically anchor all results for a given course.",
)
async def anchor_course_results(
    course_id: str,
    session: str,
    semester: str,
    user: dict[str, Any] = Depends(_lecturer_guard),
    db: Client = Depends(get_db),
) -> HashAnchorResponse:
    """
    Fetches the result records for one (course, session, semester) batch,
    hashes the full payload via SHA-256, and returns the digest for on-chain
    publication.

    Scoped to a single term rather than the course's whole history, because
    that's the granularity a lecturer's assignment — and therefore their
    authority to anchor — is defined at.
    """
    if semester not in ("First", "Second"):
        raise HTTPException(status_code=400, detail="semester must be 'First' or 'Second'.")

    _assert_teaches(db, user, course_id, session, semester)

    try:
        response = (
            db.table("results")
            .select("*")
            .eq("course_id", course_id)
            .eq("session", session)
            .eq("semester", semester)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching course results: {exc}",
        )

    rows: list[dict] = response.data or []

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"No results found for course_id '{course_id}' "
                f"({session}, {semester} semester)."
            ),
        )

    return generate_result_anchor(rows)
