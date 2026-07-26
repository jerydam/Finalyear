"""
Bootstrap Script — Create the first admin account.
────────────────────────────────────────────────────
Run once, before anyone can use the system:
    python -m app.create_first_admin

Every other account (students, lecturers, additional admins) is created
afterwards through the admin API (`POST /api/admin/users`) — there is no
open self-registration or bulk seed script by design, since admin is meant
to be the sole entry point for provisioning accounts.

Requires your .env to contain:
    SUPABASE_URL
    SUPABASE_SERVICE_ROLE_KEY
"""

import getpass
import os
import sys

from dotenv import load_dotenv
from supabase import Client, create_client

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
    print("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env")
    sys.exit(1)

supabase: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)


def main() -> None:
    print("Create the first admin account\n")

    email = input("Admin email: ").strip()
    full_name = input("Admin full name: ").strip()
    password = getpass.getpass("Admin password (min 8 chars): ").strip()

    if not email or not full_name or len(password) < 8:
        print("Email, full name, and an 8+ character password are all required.")
        sys.exit(1)

    try:
        response = supabase.auth.admin.create_user({
            "email": email,
            "password": password,
            "email_confirm": True,
            "app_metadata": {"role": "admin"},
            "user_metadata": {"full_name": full_name},
        })
    except Exception as exc:
        print(f"Failed to create auth account: {exc}")
        sys.exit(1)

    user_id = response.user.id

    try:
        supabase.table("srms_profiles").upsert({
            "id": user_id,
            "email": email,
            "full_name": full_name,
            "role": "admin",
            "is_active": True,
        }).execute()
    except Exception as exc:
        print(f"Auth account created ({user_id}) but profile upsert failed: {exc}")
        sys.exit(1)

    print(f"\nAdmin account created: {email} [{user_id}]")
    print("Log in at /login, then use the Admin > Users page to create everyone else.")


if __name__ == "__main__":
    main()
