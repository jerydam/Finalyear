"""
Credential Email Utility
────────────────────────
Sends a student's login credentials (matric number + generated password) via
SendGrid's v3 mail/send REST API. Uses httpx directly rather than pulling in
the full `sendgrid` SDK — it's already a project dependency (JWKS fetching in
dependencies/auth.py) and this is a single simple POST.
"""

import httpx

from app.config import settings

_SENDGRID_URL = "https://api.sendgrid.com/v3/mail/send"


def send_credentials_email(to_email: str, full_name: str, matric_no: str | None, password: str) -> None:
    """
    Send login credentials to a student or lecturer (who has no matric number).

    Raises `RuntimeError` if SendGrid isn't configured, or
    `httpx.HTTPStatusError` on any non-2xx response (e.g. unverified sender,
    invalid/rejected recipient) — callers should catch either and route the
    student to manual hand-off instead of silently losing the password.
    """
    # Reserved test domains never deliver, and bounces hurt the sender's reputation.
    if to_email.lower().endswith((".test", ".local", ".invalid", ".example")):
        raise RuntimeError("Sample address — no email was sent.")

    if not settings.SENDGRID_API_KEY or not settings.SENDGRID_FROM_EMAIL:
        raise RuntimeError(
            "SENDGRID_API_KEY / SENDGRID_FROM_EMAIL are not configured — set them in backend/.env."
        )

    subject = "Your Student Result Portal Login Details"
    body = (
        f"Hello {full_name},\n\n"
        f"Your account has been created on the Student Result Management System.\n\n"
        + (f"Matric Number: {matric_no}\n" if matric_no else "")
        + f"Email: {to_email}\n"
        f"Password: {password}\n\n"
        f"Please log in and keep these details safe. If you did not expect this "
        f"email, contact your school's ICT department.\n"
    )

    payload = {
        "personalizations": [{"to": [{"email": to_email}], "subject": subject}],
        "from": {"email": settings.SENDGRID_FROM_EMAIL},
        "content": [{"type": "text/plain", "value": body}],
    }

    response = httpx.post(
        _SENDGRID_URL,
        json=payload,
        headers={"Authorization": f"Bearer {settings.SENDGRID_API_KEY}"},
        timeout=10.0,
    )
    response.raise_for_status()
