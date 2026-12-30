"""
Student Router
──────────────
All endpoints here require the caller to hold `role == 'student'`
inside their Supabase JWT claims. See backend/sql/schema.sql for the full
table definitions.

Tables expected in Supabase:
  - results          (result_id, student_id, course_id, session, semester,
                      score, letter_grade, registration_status, approval_status)
  - courses          (course_id, course_code, course_title, unit_load)
  - student_courses  (student_id, course_code, session, semester)
"""

import io
from datetime import datetime, timezone
from typing import Any

import pdfplumber
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from supabase import Client

from app.database import supabase_admin
from app.dependencies.auth import get_db, verify_role
from app.schemas.schemas import (
    CourseRegistrationResponse,
    ResultRecord,
    SemesterResult,
    StudentResultsResponse,
    TranscriptAnchorResponse,
)
from app.utils.chain import is_configured as chain_is_configured, publish_digest
from app.utils.grading import GRADE_POINT_MAP, compute_cgpa, compute_gpa
from app.utils.web3_anchor import compute_digest

router = APIRouter(prefix="/api/student", tags=["Student"])

_student_guard = verify_role(["student"])


def _fetch_published_results(db: Client, student_id: str) -> list[dict]:
    """
    Every result visible to this student, flattened for the GPA calculator.

    Visible means matched to a real registration AND cleared by admin — the
    same filter the transcript anchor hashes over, so a verification code can
    never attest to a grade the student can't see.

    The `student_id` filter is belt-and-braces: `results_select` already
    restricts a student to their own PUBLISHED rows, so RLS would return
    nothing else even if this filter were wrong.
    """
    try:
        response = (
            db.table("results")
            .select(
                "result_id, ca_score, exam_score, score, letter_grade, session, semester, "
                "courses(course_code, course_title, unit_load)"
            )
            .eq("student_id", student_id)
            .eq("registration_status", "MAPPED")
            .eq("approval_status", "PUBLISHED")
            .order("session")
            .order("semester")
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Database error while fetching results: {exc}",
        )

    flat_rows: list[dict] = []
    for row in response.data or []:
        course: dict = row.get("courses") or {}
        flat_rows.append(
            {
                "result_id": str(row["result_id"]),
                "session": row["session"],
                "semester": row["semester"],
                "course_code": course.get("course_code", "N/A"),
                "course_title": course.get("course_title", "N/A"),
                "unit_load": int(course.get("unit_load", 0)),
                "ca_score": row.get("ca_score"),
                "exam_score": row.get("exam_score"),
                "score": float(row["score"]),
                "letter_grade": row["letter_grade"],
                "grade_point": GRADE_POINT_MAP.get(row["letter_grade"], 0),
            }
        )

    return flat_rows


# ──────────────────────────────────────────────────────────────────────────────
# GET /api/student/results
# ──────────────────────────────────────────────────────────────────────────────

@router.get(
    "/results",
    response_model=StudentResultsResponse,
    summary="Fetch all results for the authenticated student, including computed GPA.",
)
async def get_student_results(
    user: dict[str, Any] = Depends(_student_guard),
    db: Client = Depends(get_db),
) -> StudentResultsResponse:
    """
    1. Queries `results` joined with `courses` for the calling student,
       restricted to registrations that are matched (`registration_status
       = 'MAPPED'`) and grades that have cleared admin approval
       (`approval_status = 'PUBLISHED'`).
    2. Groups results by (session, semester) and computes a GPA for each.
    3. Computes an overall CGPA across every semester.
    """
    student_id: str = user["id"]

    flat_rows = _fetch_published_results(db, student_id)

    if not flat_rows:
        return StudentResultsResponse(
            student_id=student_id,
            semesters=[],
            cgpa=0.0,
            total_units=0,
        )

    # ── Group by (session, semester) and compute a GPA per group ─────────────
    grouped: dict[tuple[str, str], list[dict]] = {}
    for r in flat_rows:
        grouped.setdefault((r["session"], r["semester"]), []).append(r)

    semester_results: list[SemesterResult] = []
    for (session, semester), group_rows in sorted(grouped.items()):
        gpa, total_units = compute_gpa(group_rows)
        semester_results.append(
            SemesterResult(
                session=session,
                semester=semester,
                gpa=gpa,
                total_units=total_units,
                results=[
                    ResultRecord(
                        result_id=r["result_id"],
                        course_code=r["course_code"],
                        course_title=r["course_title"],
                        unit_load=r["unit_load"],
                        ca_score=r["ca_score"],
                        exam_score=r["exam_score"],
                        score=r["score"],
                        letter_grade=r["letter_grade"],
                        grade_point=r["grade_point"],
                    )
                    for r in group_rows
                ],
            )
        )

    # ── Compute CGPA across every semester ────────────────────────────────────
    cgpa, total_units = compute_cgpa(flat_rows)

    return StudentResultsResponse(
        student_id=student_id,
        semesters=semester_results,
        cgpa=cgpa,
        total_units=total_units,
    )
def _normalise_matric(value: str) -> str:
    """Strip punctuation and case so 'CSC/2019/001' == 'csc 2019 001'."""
    return "".join(ch for ch in value.lower() if ch.isalnum())


@router.post(
    "/courses/upload-registration",
    response_model=CourseRegistrationResponse,
    summary="Parse a course registration PDF and register the student's courses for a term.",
)
async def upload_course_registration(
    session: str,
    semester: str,
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(_student_guard),
    db: Client = Depends(get_db),
) -> CourseRegistrationResponse:
    """
    Writes the `student_courses` rows that the rest of the system treats as
    the source of truth for "did this student actually take this course".

    Grades can arrive before or after a registration does, so after saving
    the rows this re-runs the merge engine's reconciliation in reverse: any
    grade already sitting in the pending vault for these exact courses is
    promoted from `PENDING_REGISTRATION` to `MAPPED`. Without that step a
    student who registers after their lecturer uploads would never see the
    grade, since GET /results filters on `MAPPED`.
    """
    if semester not in ("First", "Second"):
        raise HTTPException(status_code=400, detail="semester must be 'First' or 'Second'.")

    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    student_id: str = user["id"]
    extracted_matric: str | None = None
    detected_codes: set[str] = set()

    try:
        file_bytes = await file.read()

        with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
            for page in pdf.pages:
                for table in page.extract_tables():
                    for row in table:
                        if not row:
                            continue

                        # 1. Matric number, so we can reject someone else's PDF.
                        if len(row) >= 3 and "Reg/Matriculation No" in str(row[0]):
                            extracted_matric = str(row[2]).strip()

                        # 2. Course codes — 3 letters + 3 digits, e.g. CSC301.
                        if len(row) >= 4:
                            possible_code = str(row[0]).strip().replace(" ", "").upper()
                            if (
                                len(possible_code) == 6
                                and possible_code[:3].isalpha()
                                and possible_code[3:].isdigit()
                            ):
                                detected_codes.add(possible_code)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse PDF: {exc}")

    if not detected_codes:
        raise HTTPException(
            status_code=400,
            detail="Could not detect any valid course codes in this document.",
        )

    # ── Ownership check: the PDF must belong to the caller ────────────────────
    try:
        profile_res = (
            db.table("srms_profiles")
            .select("matric_no")
            .eq("id", student_id)
            .single()
            .execute()
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Database error while fetching profile: {exc}")

    own_matric = (profile_res.data or {}).get("matric_no")

    if extracted_matric and own_matric and _normalise_matric(extracted_matric) != _normalise_matric(own_matric):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"This registration document belongs to {extracted_matric}, not to "
                f"your account ({own_matric})."
            ),
        )

    # ── Keep only codes that exist in the catalog ─────────────────────────────
    # student_courses.course_code is a foreign key, so a single unknown code
    # would otherwise abort the whole insert.
    try:
        catalog_res = (
            db.table("courses")
            .select("course_id, course_code")
            .in_("course_code", sorted(detected_codes))
            .execute()
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Database error while fetching courses: {exc}")

    catalog = {row["course_code"]: row["course_id"] for row in (catalog_res.data or [])}
    known_codes = sorted(catalog)
    skipped = sorted(detected_codes - set(catalog))

    if not known_codes:
        raise HTTPException(
            status_code=400,
            detail=(
                "None of the courses in this document are in the course catalog: "
                f"{', '.join(skipped)}. Contact your department."
            ),
        )

    # `ignore_duplicates` matters under RLS: the row has no payload beyond its
    # natural key, so there is nothing to update on re-upload — and
    # `student_courses` grants students INSERT but not UPDATE, so an ON CONFLICT
    # DO UPDATE would be refused by policy on the second upload.
    try:
        db.table("student_courses").upsert(
            [
                {
                    "student_id": student_id,
                    "course_code": code,
                    "session": session,
                    "semester": semester,
                }
                for code in known_codes
            ],
            on_conflict="student_id,course_code,session,semester",
            ignore_duplicates=True,
        ).execute()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Database error saving courses: {exc}")

    # ── Reconcile grades that were waiting on this registration ───────────────
    # Service-role by design: this promotes a grade from PENDING_REGISTRATION to
    # MAPPED, and students correctly have no UPDATE policy on `results` — they
    # must never be able to touch their own grades. The write is system-level
    # and tightly bounded: it only ever sets registration_status, only on this
    # student's own rows, only for courses they just proved they registered for,
    # and it cannot alter a score, a letter grade, or an approval status.
    try:
        matched_res = (
            supabase_admin.table("results")
            .update({"registration_status": "MAPPED"})
            .eq("student_id", student_id)
            .eq("session", session)
            .eq("semester", semester)
            .eq("registration_status", "PENDING_REGISTRATION")
            .in_("course_id", [catalog[code] for code in known_codes])
            .execute()
        )
        results_matched = len(matched_res.data or [])
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                "Courses were registered but reconciling existing grades failed: "
                f"{exc}. Re-upload to retry."
            ),
        )

    return CourseRegistrationResponse(
        message=f"Registered {len(known_codes)} course(s) for {session}, {semester} semester.",
        session=session,
        semester=semester,
        courses_registered=known_codes,
        results_matched=results_matched,
        skipped=skipped,
    )


# ──────────────────────────────────────────────────────────────────────────────
# POST /api/student/transcript/anchor
# ──────────────────────────────────────────────────────────────────────────────

@router.post(
    "/transcript/anchor",
    response_model=TranscriptAnchorResponse,
    summary="Issue a shareable verification code for the student's own transcript.",
)
async def issue_transcript_anchor(
    user: dict[str, Any] = Depends(_student_guard),
    db: Client = Depends(get_db),
) -> TranscriptAnchorResponse:
    """
    Hashes the student's published results into a SHA-256 digest and stores a
    snapshot of them against it. The digest is the code the student hands to an
    employer, who resolves it at GET /api/public/verify/{digest}.

    Idempotent by construction: the digest is derived from the results
    themselves, so re-issuing with an unchanged record returns the existing
    anchor (`already_issued=True`) rather than minting a duplicate. A grade
    change produces a different digest, leaving anything already verified by a
    third party intact.
    """
    student_id: str = user["id"]

    flat_rows = _fetch_published_results(db, student_id)

    if not flat_rows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You have no published results to verify yet.",
        )

    try:
        profile_res = (
            db.table("srms_profiles")
            .select("full_name, matric_no")
            .eq("id", student_id)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Database error while fetching profile: {exc}")

    if not profile_res.data:
        raise HTTPException(status_code=404, detail="Your profile could not be found.")

    profile = profile_res.data[0]
    cgpa, total_units = compute_cgpa(flat_rows)

    # Only the fields being attested to go into the hash — `result_id` is an
    # internal identifier and would make the digest churn on unrelated writes.
    attested = [
        {
            "course_code": r["course_code"],
            "course_title": r["course_title"],
            "unit_load": r["unit_load"],
            "score": r["score"],
            "letter_grade": r["letter_grade"],
            "session": r["session"],
            "semester": r["semester"],
        }
        for r in flat_rows
    ]

    digest = compute_digest(
        [
            {
                "student_id": student_id,
                "matric_no": profile.get("matric_no"),
                "cgpa": cgpa,
                "total_units": total_units,
                "results": sorted(
                    attested, key=lambda r: (r["session"], r["semester"], r["course_code"])
                ),
            }
        ]
    )

    try:
        existing = (
            supabase_admin.table("transcript_anchors")
            .select("digest, issued_at, chain_tx_hash, chain_network")
            .eq("digest", digest)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Database error while checking anchor: {exc}")

    if existing.data:
        row = existing.data[0]
        tx_hash = row.get("chain_tx_hash")
        network = row.get("chain_network")

        # An anchor issued while the chain was unreachable (or before anchoring
        # was configured) has no transaction. Re-issuing is the natural moment
        # to try again — the digest is unchanged, so this back-fills the same
        # record rather than minting a second one.
        if not tx_hash and chain_is_configured():
            retry = publish_digest(digest)
            if retry.tx_hash:
                tx_hash, network = retry.tx_hash, retry.network
                try:
                    supabase_admin.table("transcript_anchors").update({
                        "chain_tx_hash": tx_hash,
                        "chain_network": network,
                    }).eq("digest", digest).execute()
                except Exception as exc:
                    print(f"[CHAIN] Published {digest[:12]}… but could not store tx hash: {exc}")

        return TranscriptAnchorResponse(
            digest=digest,
            cgpa=cgpa,
            total_units=total_units,
            record_count=len(attested),
            issued_at=row["issued_at"],
            already_issued=True,
            chain_tx_hash=tx_hash,
            chain_network=network,
        )

    now = datetime.now(timezone.utc).isoformat()

    # Publish to the chain before the DB write, so the transaction hash lands in
    # the same row. Deliberately best-effort: a failed or unconfigured chain
    # must not stop a student getting a verification code — the database record
    # is authoritative for content, the chain adds independent evidence of
    # timing. `publish_digest` never raises (see app/utils/chain.py).
    publication = publish_digest(digest)
    if publication.error and chain_is_configured():
        print(f"[CHAIN] Anchoring {digest[:12]}… failed: {publication.error}")

    try:
        supabase_admin.table("transcript_anchors").insert({
            "digest": digest,
            "student_id": student_id,
            "full_name": profile["full_name"],
            "matric_no": profile.get("matric_no"),
            "cgpa": cgpa,
            "total_units": total_units,
            "record_count": len(attested),
            "payload": {"results": attested},
            "issued_at": now,
            "chain_tx_hash": publication.tx_hash,
            "chain_network": publication.network if publication.tx_hash else None,
        }).execute()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Database error while issuing anchor: {exc}")

    return TranscriptAnchorResponse(
        digest=digest,
        cgpa=cgpa,
        total_units=total_units,
        record_count=len(attested),
        issued_at=now,
        already_issued=False,
        chain_tx_hash=publication.tx_hash,
        chain_network=publication.network if publication.tx_hash else None,
    )