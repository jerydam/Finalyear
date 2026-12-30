"""
Grading utilities shared across the application.
All grading business logic lives here to keep routers clean.
"""

# Grade-point mapping used for GPA calculations.
GRADE_POINT_MAP: dict[str, int] = {
    "A": 5,
    "B": 4,
    "C": 3,
    "D": 2,
    "E": 1,
    "F": 0,
}


# Marks available for each part of a score. The database enforces the same split
# (sql/add_result_security.sql), and the site shows it (frontend/lib/academics.ts).
CA_MAX = 40
EXAM_MAX = 60


def total_score(ca_score: float, exam_score: float) -> float:
    """CA plus exam, to the two decimal places the database stores."""
    return round(ca_score + exam_score, 2)


def compute_letter_grade(score: float) -> str:
    """
    Convert a numeric score (0–100) to its letter grade.

    Boundaries:
        A  ≥ 70
        B  60–69
        C  50–59
        D  45–49
        E  40–44
        F  < 40
    """
    if score >= 70:
        return "A"
    if score >= 60:
        return "B"
    if score >= 50:
        return "C"
    if score >= 45:
        return "D"
    if score >= 40:
        return "E"
    return "F"


def compute_gpa(results: list[dict]) -> tuple[float, int]:
    """
    Calculate GPA from a list of result records.

    Each record must contain:
        - `letter_grade` (str)  — e.g. "A", "B", "F"
        - `unit_load`   (int)   — credit units for that course

    Returns:
        (gpa, total_units) where gpa is rounded to 2 decimal places.
    """
    total_weighted_points = 0
    total_units = 0

    for record in results:
        grade_point = GRADE_POINT_MAP.get(record.get("letter_grade", "F"), 0)
        unit_load: int = record.get("unit_load", 0)
        total_weighted_points += grade_point * unit_load
        total_units += unit_load

    if total_units == 0:
        return 0.0, 0

    gpa = round(total_weighted_points / total_units, 2)
    return gpa, total_units


def compute_cgpa(all_results: list[dict]) -> tuple[float, int]:
    """
    Calculate the cumulative GPA across every semester's result records.

    Takes the same record shape as `compute_gpa` (all results flattened
    across all semesters, not the pre-aggregated per-semester GPAs) so the
    figure is computed from raw grade points rather than re-averaging
    already-rounded per-semester GPAs, which would compound rounding error.

    Returns:
        (cgpa, total_units) rounded to 2 decimal places.
    """
    return compute_gpa(all_results)
