"""
Database clients
────────────────
Two ways to reach Postgres, with a deliberate split between them.

`get_user_client(jwt)` — the default for anything serving a user's request.
Built on the anon key and carrying the caller's own access token, so PostgREST
resolves `auth.uid()` and `auth.jwt()` and the Row Level Security policies in
sql/schema.sql actually execute. A bug in a router's filtering is then still
contained by the database: a lecturer querying another lecturer's course gets
zero rows rather than data.

`supabase_admin` — service role, bypasses RLS completely. Legitimate uses are
narrow and each one is commented at the call site:

  * Supabase Auth admin API (creating accounts, resetting passwords, banning) —
    operates on auth.users, which RLS does not mediate.
  * `audit_logs` inserts — deliberately has no INSERT policy, so the trail
    cannot be forged through the API by any role. Even this client cannot
    change or delete an entry (sql/add_result_security.sql).
  * `transcript_anchors` inserts, and reads for the public /verify endpoint,
    where the caller is unauthenticated and has no JWT to evaluate.
  * Registration reconciliation, where the system promotes a grade the student
    is not themselves permitted to modify.

Anything else reaching for `supabase_admin` is almost certainly a mistake.
"""

from supabase import Client, create_client

from app.config import settings


def get_user_client(access_token: str) -> Client:
    """
    A client scoped to one caller, for the duration of one request.

    Deliberately not cached or shared: the token differs per request, and a
    module-level client mutated per request would leak one user's credentials
    into another's concurrent query.
    """
    client = create_client(settings.SUPABASE_URL, settings.SUPABASE_ANON_KEY)
    # Attaches the token to PostgREST calls, which is what makes auth.uid()
    # and auth.jwt() resolve inside the policies.
    client.postgrest.auth(access_token)
    return client


# Privileged service-role client — bypasses RLS entirely. See module docstring
# for the exhaustive list of situations where reaching for this is correct.
supabase_admin: Client = create_client(
    settings.SUPABASE_URL,
    settings.SUPABASE_SERVICE_ROLE_KEY,
)
