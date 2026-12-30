from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field, field_validator

from app.utils.grading import CA_MAX, EXAM_MAX


class ScoreParts(BaseModel):
    """The two marks a lecturer enters. The total and the letter grade are
    always worked out by the server, never accepted from the client."""

    ca_score: float = Field(..., ge=0, le=CA_MAX, description="Continuous assessment mark.")
    exam_score: float = Field(..., ge=0, le=EXAM_MAX, description="Examination mark.")

    @field_validator("ca_score", "exam_score")
    @classmethod
    def _two_decimals(cls, value: float) -> float:
        return round(value, 2)


class ScoreUpdatePayload(ScoreParts):
    """Payload for a lecturer updating a student's score."""

    result_id: UUID = Field(..., description="UUID of the result record to update.")


class BatchGradeItem(ScoreParts):
    """Represents a single row from the lecturer's uploaded spreadsheet."""
    matric_no: str
    course_code: str
    session: str = Field(..., description="Academic session, e.g. '2023/2024'.")
    semester: str = Field(..., pattern="^(First|Second)$")

class BatchUploadResponse(BaseModel):
    """Confirmation payload for the Merge Engine."""
    total_processed: int
    mapped_count: int
    pending_vault_count: int
    errors: list[str]


class GradeEntryPayload(ScoreParts):
    """Payload for a lecturer entering/overwriting one student's score from
    the grading table. Addressed by natural key rather than `result_id`,
    since a registered student may not have a result row yet."""

    student_id: UUID
    course_id: UUID
    session: str = Field(..., description="Academic session, e.g. '2023/2024'.")
    semester: str = Field(..., pattern="^(First|Second)$")


class GradeEntryResponse(BaseModel):
    """Confirmation payload for a single grading-table entry."""

    result_id: str
    student_id: str
    created: bool
    old_score: float | None = None
    old_grade: str | None = None
    new_score: float
    new_grade: str
    registration_status: str


class CourseRosterEntry(BaseModel):
    """One row of a course's grading table: a student, plus their result for
    this term if one exists yet."""

    student_id: str
    matric_no: str | None = None
    full_name: str
    is_registered: bool = Field(
        ..., description="False when a grade exists but the student never registered for the course."
    )
    result_id: str | None = None
    ca_score: float | None = Field(None, description="Null when only a total was recorded.")
    exam_score: float | None = None
    score: float | None = None
    letter_grade: str | None = None
    registration_status: str | None = None
    approval_status: str | None = None
    return_reason: str | None = Field(None, description="Set while the result is RETURNED.")


class ReturnedBatchRecord(BaseModel):
    """A batch an admin sent back, for the lecturer to correct and resubmit."""

    course_id: str
    course_code: str
    course_title: str
    session: str
    semester: str
    returned_count: int
    reason: str
    returned_at: datetime | None = None


class ResubmitResponse(BaseModel):
    resubmitted: int


class ResultRecord(BaseModel):
    """Shape of a single result row as returned to the student."""

    result_id: str
    course_code: str
    course_title: str
    unit_load: int
    ca_score: float | None = Field(None, description="Null when only a total was recorded.")
    exam_score: float | None = None
    score: float
    letter_grade: str
    grade_point: int


class SemesterResult(BaseModel):
    """One session/semester's worth of results, with its own GPA."""

    session: str
    semester: str
    gpa: float
    total_units: int
    results: list[ResultRecord]


class StudentResultsResponse(BaseModel):
    """Full response payload for the student results endpoint."""

    student_id: str
    semesters: list[SemesterResult]
    cgpa: float
    total_units: int


class CourseRegistrationResponse(BaseModel):
    """Confirmation payload for a student's course-registration upload."""

    message: str
    session: str
    semester: str
    courses_registered: list[str]
    results_matched: int = Field(
        ...,
        description=(
            "Grades already on file that were waiting on this registration and "
            "have now been promoted from PENDING_REGISTRATION to MAPPED."
        ),
    )
    skipped: list[str] = Field(
        default_factory=list,
        description="Course codes found in the document but absent from the course catalog.",
    )


class ScoreUpdateResponse(BaseModel):
    """Confirmation payload returned after a successful grade mutation."""

    result_id: str
    old_score: float
    new_score: float
    old_grade: str
    new_grade: str


class CourseRecord(BaseModel):
    """Shape of a single course row as returned to the lecturer."""

    course_id: str
    course_code: str
    course_title: str
    unit_load: int


class HashAnchorResponse(BaseModel):
    """Payload returned by the Web3 proof-anchor utility."""

    sha256_digest: str
    record_count: int
    status: str


# ── Transcript verification ────────────────────────────────────────────────


class VerifiedCourseRecord(BaseModel):
    """One attested course line inside a verification record."""

    course_code: str
    course_title: str
    unit_load: int
    score: float
    letter_grade: str
    session: str
    semester: str


class TranscriptAnchorResponse(BaseModel):
    """Returned to a student when they issue (or re-issue) their verification
    code. `digest` is what they share with a third party."""

    digest: str
    cgpa: float
    total_units: int
    record_count: int
    issued_at: datetime
    already_issued: bool = Field(
        ...,
        description="True when the results were unchanged and an existing anchor was returned.",
    )
    chain_tx_hash: str | None = Field(
        None, description="Transaction hash, when the digest was published on-chain."
    )
    chain_network: str | None = Field(
        None, description="Network the digest was published to, e.g. 'Celo Alfajores'."
    )


class TranscriptVerificationResponse(BaseModel):
    """Public verification result. Deliberately excludes email, department and
    every other field not needed to confirm an academic claim."""

    valid: bool
    digest: str
    full_name: str
    matric_no: str | None = None
    cgpa: float
    total_units: int
    record_count: int
    issued_at: datetime
    results: list[VerifiedCourseRecord]
    chain_tx_hash: str | None = None
    chain_network: str | None = None
    chain_confirmed_at: datetime | None = Field(
        None,
        description=(
            "Block timestamp at which the contract recorded this digest. Set only "
            "once the transaction is confirmed on-chain."
        ),
    )
    chain_explorer_url: str | None = Field(
        None, description="Block-explorer link, so a verifier can check the chain themselves."
    )
    chain_status: str = Field(
        ...,
        description="Whether the digest has been published to a blockchain, or only stored.",
    )


# ── Admin schemas ──────────────────────────────────────────────────────────


class UserCreateRequest(BaseModel):
    """Payload for an admin creating a student or lecturer account."""

    email: str
    full_name: str
    role: str = Field(..., pattern="^(student|lecturer|admin)$")
    department: str | None = None
    matric_no: str | None = Field(None, description="Required when role='student'.")
    level: str | None = None


class UserRecord(BaseModel):
    """Shape of a single user row as returned to the admin."""

    id: str
    email: str
    full_name: str
    role: str
    department: str | None = None
    matric_no: str | None = None
    level: str | None = None
    is_active: bool


class UserCreateResponse(BaseModel):
    id: str
    email: str
    role: str
    temporary_password: str


class UserUpdateRequest(BaseModel):
    """Payload for an admin editing or deactivating an existing account."""

    full_name: str | None = None
    department: str | None = None
    level: str | None = None
    is_active: bool | None = None


class CourseCreateRequest(BaseModel):
    course_code: str
    course_title: str
    unit_load: int = Field(..., gt=0)
    department: str | None = None
    level: str | None = None


class LecturerAssignRequest(BaseModel):
    lecturer_id: UUID
    session: str
    semester: str = Field(..., pattern="^(First|Second)$")


class ResultApprovalRequest(BaseModel):
    course_id: UUID
    session: str
    semester: str = Field(..., pattern="^(First|Second)$")


class ResultRejectionRequest(ResultApprovalRequest):
    reason: str = Field(..., max_length=500, description="Shown to the lecturer.")

    @field_validator("reason")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Say what the lecturer needs to correct.")
        return value.strip()


class ResultRejectionResponse(BaseModel):
    message: str
    record_count: int


class PendingResultGroup(BaseModel):
    """One (course, session, semester) batch awaiting admin approval, or sent
    back and awaiting the lecturer (`returned_count` above zero)."""

    course_id: str
    course_code: str
    course_title: str
    session: str
    semester: str
    submitted_count: int
    returned_count: int = 0
    submitted_by: list[str] = Field(default_factory=list, description="Who entered the marks.")
    return_reason: str | None = None


class ResultApprovalResponse(BaseModel):
    """Confirmation returned after approving and publishing a batch."""

    message: str
    course_id: str
    session: str
    semester: str
    record_count: int
    digest: str = Field(..., description="SHA-256 over the canonical batch payload.")
    chain_tx_hash: str | None = None
    chain_network: str | None = None
    chain_status: str


class ResultBatchAnchorRecord(BaseModel):
    """An approved batch and its anchoring state, for the admin view."""

    digest: str
    course_id: str
    course_code: str
    session: str
    semester: str
    record_count: int
    approved_by: str | None = None
    chain_tx_hash: str | None = None
    chain_network: str | None = None
    chain_confirmed_at: datetime | None = None
    chain_explorer_url: str | None = None
    chain_status: str
    created_at: datetime


class AuditLogRecord(BaseModel):
    id: str
    action: str
    performed_by: str | None = None
    target_id: str | None = None
    old_value: dict | None = None
    new_value: dict | None = None
    timestamp: datetime


# ── Student roster (direct account creation + emailed credentials) ─────────


class ManualHandoffRecord(BaseModel):
    """An account whose credentials couldn't be emailed — surfaced once, right
    after upload (or a reset), for ICT to hand over in person. This is the
    only time a plaintext password is ever exposed by the API."""

    matric_no: str | None = None  # lecturers have none
    full_name: str
    email: str
    temporary_password: str
    reason: str


class RosterUploadResponse(BaseModel):
    """Confirmation payload for a bulk student or lecturer upload."""

    total: int
    accounts_created: int
    already_existed: int = 0
    emails_sent: int
    manual_handoff: list[ManualHandoffRecord]
    errors: list[str]


class StudentAccountRecord(BaseModel):
    """Shape of a single student account as returned to the admin. Never
    includes a password — those are one-time-reveal only, via upload or
    the reset-password endpoint."""

    id: str
    matric_no: str | None = None
    full_name: str
    email: str
    department: str | None = None
    level: str | None = None
    is_active: bool
    credentials_email_sent: bool
    credentials_sent_at: datetime | None = None


class ResetPasswordResponse(BaseModel):
    """Confirmation payload for an admin-triggered password reset."""

    id: str
    email: str
    temporary_password: str
    emailed: bool


# ── Course bulk-upload schemas ──────────────────────────────────────────────


class UnmatchedLecturer(BaseModel):
    """A course row whose lecturer_name couldn't be resolved to exactly
    one lecturer account."""

    course_code: str
    lecturer_name: str
    reason: str


class CourseBulkUploadResponse(BaseModel):
    """Confirmation payload for a bulk course-catalog upload."""

    total: int
    courses_created: int
    courses_updated: int
    lecturers_assigned: int
    unmatched: list[UnmatchedLecturer]
