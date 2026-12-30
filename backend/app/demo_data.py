"""
Fill the app with demo registrations and results, by acting as the sample users
───────────────────────────────────────────────────────────────────────────────
Signs in as sample students, who each upload a course-registration PDF, then as
the lecturers, who each upload a CA/exam spreadsheet for their courses. It uses
the same endpoints as the website, so every rule and audit entry applies. The
results are left waiting for an admin to approve.

Import frontend/public/templates/sample-data.xlsx first (Admin > Import data)
and download the login details it gives you. Then, from backend/:

    .venv/bin/python -m app.demo_data ~/Downloads/login-details.csv \
        --api https://resultchain-api.onrender.com

The PDFs and spreadsheets are also saved in ../demo/, for uploading by hand.
Running it twice is safe: registrations repeat harmlessly and published grades
are left alone. The CSV holds real passwords, so never commit it.
"""

import argparse
import io
import random
import sys
import time
from pathlib import Path

import httpx
import pandas as pd

from app.config import settings
from app.utils.grading import CA_MAX, EXAM_MAX

ROOT = Path(__file__).resolve().parents[2]
WORKBOOK = ROOT / "frontend/public/templates/sample-data.xlsx"
OUTPUT = ROOT / "demo"


def registration_pdf(student: dict, courses: list[dict], session: str, semester: str) -> bytes:
    """A one-page registration form, drawn directly so no PDF library is needed."""
    draw: list[str] = ["0.7 w"]

    def text(x: float, y: float, value: object, size: int = 10) -> None:
        safe = str(value).replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
        draw.append(f"BT /F1 {size} Tf {x} {y} Td ({safe}) Tj ET")

    def table(top: float, widths: list[int], rows: list[list[object]]) -> float:
        for number, row in enumerate(rows):
            x, y = 50, top - 22 * (number + 1)
            for width, value in zip(widths, row):
                draw.append(f"{x} {y} {width} 22 re S")
                text(x + 6, y + 7, value)
                x += width
        return top - 22 * len(rows)

    text(50, 790, "Course Registration Form (sample)", 16)
    bottom = table(770, [150, 20, 325], [
        ["Reg/Matriculation No", ":", student["matric_no"]],
        ["Name", ":", student["full_name"]],
        ["Department", ":", student["department"]],
        ["Level", ":", student["level"]],
        ["Session", ":", f"{session}, {semester} Semester"],
    ])
    table(bottom - 25, [90, 285, 50, 70], [
        ["Code", "Title", "Units", "Status"],
        *[[c["course_code"], c["course_title"], c["unit_load"], "Core"] for c in courses],
    ])

    stream = "\n".join(draw).encode("latin-1", "replace")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    pdf, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    start = len(pdf)
    pdf += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % o for o in offsets)
    return pdf + b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % start


def marks(matric_no: str, course_code: str) -> tuple[int, int]:
    """Believable marks that come out the same on every run."""
    ability = random.Random(matric_no).gauss(0.62, 0.13)
    luck = random.Random(matric_no + course_code)
    part = lambda top: round(top * min(0.97, max(0.12, ability + luck.gauss(0, 0.09))))
    return part(CA_MAX), part(EXAM_MAX)


def result_sheet(course_code: str, students: list[dict]) -> bytes:
    rows = []
    for student in students:
        ca_score, exam_score = marks(student["matric_no"], course_code)
        rows.append({"matric_no": student["matric_no"], "course_code": course_code,
                     "ca_score": ca_score, "exam_score": exam_score})
    buffer = io.BytesIO()
    pd.DataFrame(rows).to_excel(buffer, index=False)
    return buffer.getvalue()


def sign_in(http: httpx.Client, login: dict) -> dict[str, str]:
    """Supabase limits sign-ins per address, so wait and retry when told to."""
    while True:
        response = http.post(
            f"{settings.SUPABASE_URL}/auth/v1/token",
            params={"grant_type": "password"},
            headers={"apikey": settings.SUPABASE_ANON_KEY},
            json={"email": login["email"], "password": login["temporary_password"]},
        )
        if response.status_code != 429:
            break
        print("    Supabase asked for a pause between sign-ins. Waiting 30 seconds…")
        time.sleep(30)
    if response.is_error:
        raise RuntimeError(f"could not sign in ({response.status_code})")
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def upload(http: httpx.Client, url: str, headers: dict, name: str, body: bytes, term: dict) -> dict:
    response = http.post(url, params=term, headers=headers, files={"file": (name, body)})
    if response.is_error:
        try:
            detail = response.json().get("detail")
        except ValueError:
            detail = response.text[:200]
        raise RuntimeError(f"{response.status_code}: {detail}")
    return response.json()


def main() -> None:
    parser = argparse.ArgumentParser(description="Add demo registrations and results.")
    parser.add_argument("logins", type=Path, help="login-details.csv from Admin > Import data")
    parser.add_argument("--api", required=True, help="address of the API, e.g. http://localhost:8001")
    parser.add_argument("--per-level", type=int, default=10, help="students to use from each level")
    parser.add_argument("--semester", choices=["First", "Second"], default="First")
    args = parser.parse_args()

    logins = pd.read_csv(args.logins, dtype=str, keep_default_na=False).to_dict("records")
    by_matric = {row["matric_no"]: row for row in logins if row["matric_no"]}
    by_name = {row["full_name"]: row for row in logins if not row["matric_no"]}

    book = pd.read_excel(WORKBOOK, sheet_name=None, dtype=str)
    all_courses = [c for c in book["Courses"].to_dict("records") if c["semester"] == args.semester]
    students = [
        s for _, level in book["Students"].groupby("level", sort=True)
        for s in level.head(args.per_level).to_dict("records")
    ]
    problems = 0

    with httpx.Client(timeout=120) as http:  # a sleeping Render server needs about a minute
        http.get(f"{args.api}/health").raise_for_status()

        print(f"Registering {len(students)} students")
        for student in students:
            courses = [c for c in all_courses if c["level"] == student["level"]]
            term = {"session": courses[0]["session"], "semester": args.semester}
            pdf = registration_pdf(student, courses, **term)
            folder = OUTPUT / "registrations" / f"{student['level']} level, {args.semester} semester"
            folder.mkdir(parents=True, exist_ok=True)
            (folder / f"{student['matric_no']}.pdf").write_bytes(pdf)
            label = f"  {student['matric_no']} {student['full_name']} ({student['level']} level)"
            try:
                headers = sign_in(http, by_matric[student["matric_no"]])
                done = upload(http, f"{args.api}/api/student/courses/upload-registration",
                              headers, "registration.pdf", pdf, term)
                print(f"{label}: {len(done['courses_registered'])} courses")
            except (RuntimeError, KeyError) as exc:
                problems += 1
                print(f"{label}: FAILED, {exc}")

        print(f"Uploading results for {len(all_courses)} courses")
        sessions: dict[str, dict[str, str]] = {}  # one sign-in per lecturer
        for course in all_courses:
            code, name = course["course_code"], course["lecturer_name"]
            term = {"session": course["session"], "semester": args.semester}
            sheet = result_sheet(code, [s for s in students if s["level"] == course["level"]])
            folder = OUTPUT / "results" / f"{course['level']} level, {args.semester} semester"
            folder.mkdir(parents=True, exist_ok=True)
            (folder / f"{code} ({name}).xlsx").write_bytes(sheet)
            try:
                if name not in sessions:
                    sessions[name] = sign_in(http, by_name[name])
                done = upload(http, f"{args.api}/api/lecturer/results/upload-universal",
                              sessions[name], f"{code}.xlsx", sheet, term)
                print(f"  {code}, {name}: {done['mapped_count']} results")
                for message in done["errors"]:
                    problems += 1
                    print(f"    {message}")
            except (RuntimeError, KeyError) as exc:
                problems += 1
                print(f"  {code}, {name}: FAILED, {exc}")

    print(f"Finished with {problems} problem(s). An admin can now approve the results.")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
