"""
Shared multi-format tabular file parser.
─────────────────────────────────────────
Used by any bulk-upload endpoint (lecturer grade uploads, student roster
uploads, course catalog uploads) to turn a CSV, Excel, PDF, or Word file
into a list of dicts keyed by lowercased column header — regardless of how
many columns the caller actually needs.

PDF/DOCX tables are read by treating their first row as the header row
(mirroring what pandas already does for CSV/Excel), rather than assuming a
fixed positional column layout.
"""

import io

import pandas as pd
import pdfplumber
from docx import Document


def cell_text(value: object) -> str:
    """A cell as clean text. Excel stores 100 as 100.0 when a column has blanks."""
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def _read_excel(contents: bytes, sheet: str | None) -> pd.DataFrame:
    """Read the sheet called `sheet` (any case), or the first one if absent."""
    with pd.ExcelFile(io.BytesIO(contents)) as book:
        names = {str(n).strip().lower(): n for n in book.sheet_names}
        return book.parse(names.get((sheet or "").lower(), book.sheet_names[0]))


def parse_tabular_file(
    filename: str, contents: bytes, required_columns: set[str], sheet: str | None = None
) -> list[dict]:
    """
    Parse `contents` (from a file named `filename`) into a list of row dicts.

    Args:
        filename: Original filename, used to pick a parser by extension.
        contents: Raw file bytes.
        required_columns: Column names (lowercase) that must be present;
            raises ValueError naming exactly what's missing otherwise.
        sheet: For Excel workbooks, the sheet to read if the workbook has one
            by that name. Lets one workbook hold lecturers, students and courses.

    Returns:
        List of dicts, one per data row, keyed by lowercased column header.
    """
    name = filename.lower()
    rows: list[dict] = []

    if name.endswith((".csv", ".xlsx", ".xls", ".txt")):
        if name.endswith((".csv", ".txt")):
            df = pd.read_csv(io.BytesIO(contents), sep=None, engine="python")
        else:
            df = _read_excel(contents, sheet)

        df.columns = df.columns.str.strip().str.lower()
        df = df.fillna("")  # blank cells come back as NaN, not "" — normalize before use
        for _, row in df.iterrows():
            rows.append({col: row[col] for col in df.columns})

    elif name.endswith(".pdf"):
        with pdfplumber.open(io.BytesIO(contents)) as pdf:
            for page in pdf.pages:
                for table in page.extract_tables():
                    if not table or len(table) < 2:
                        continue
                    headers = [str(h or "").strip().lower() for h in table[0]]
                    for raw_row in table[1:]:
                        rows.append(dict(zip(headers, raw_row)))

    elif name.endswith(".docx"):
        doc = Document(io.BytesIO(contents))
        for table in doc.tables:
            if not table.rows:
                continue
            headers = [cell.text.strip().lower() for cell in table.rows[0].cells]
            for raw_row in table.rows[1:]:
                values = [cell.text.strip() for cell in raw_row.cells]
                rows.append(dict(zip(headers, values)))

    else:
        raise ValueError("Unsupported file format. Please upload CSV, Excel, PDF, TXT, or DOCX.")

    if not rows:
        raise ValueError("No data rows found in the document.")

    missing = required_columns - set(rows[0].keys())
    if missing:
        raise ValueError(f"File must contain columns: {', '.join(sorted(missing))}")

    return rows
