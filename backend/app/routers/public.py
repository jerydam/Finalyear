"""
Public Router
─────────────
The only unauthenticated surface in the API. Exposes transcript verification
so a third party (an employer, another institution) can confirm an academic
record a student has handed them, without holding an account here.

Authorisation model: the 64-character SHA-256 digest IS the credential. It's
256 bits of unguessable entropy, issued by the student for their own record,
and nothing in the system maps a student back to their digest — so possession
of the code is what grants the read, exactly as with a capability URL. Records
are never enumerable and the response is deliberately minimal (name, matric,
grades — no email, no department, no account identifiers).

Reads go through the service-role client because the caller has no JWT for RLS
to evaluate; the digest lookup is the access check.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Path, status

from app.database import supabase_admin
from app.schemas.schemas import TranscriptVerificationResponse, VerifiedCourseRecord
from app.utils.chain import explorer_url, lookup_digest
from app.utils.web3_anchor import chain_status_for

router = APIRouter(prefix="/api/public", tags=["Public"])


@router.get(
    "/verify/{digest}",
    response_model=TranscriptVerificationResponse,
    summary="Verify an academic record from its verification code.",
    responses={404: {"description": "No record matches this verification code."}},
)
async def verify_transcript(
    digest: str = Path(
        ...,
        min_length=64,
        max_length=64,
        pattern="^[a-fA-F0-9]{64}$",
        description="The 64-character SHA-256 verification code from the transcript.",
    ),
) -> TranscriptVerificationResponse:
    """
    Looks up the anchor issued for this digest and returns the snapshot of
    results it attests to.

    The snapshot is what was certified at issue time — if the student's record
    has changed since, this still reports the original attested figures, and
    the newer record carries a different digest. That's the property that makes
    a verification meaningful rather than merely current.
    """
    try:
        response = (
            supabase_admin.table("transcript_anchors")
            .select("*")
            .eq("digest", digest.lower())
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Verification service is temporarily unavailable: {exc}",
        )

    rows = response.data or []
    if not rows:
        # Same response shape and timing for "never existed" as for "revoked" —
        # there's nothing to learn from probing this endpoint.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No academic record matches this verification code.",
        )

    anchor = rows[0]
    payload = anchor.get("payload") or {}
    tx_hash = anchor.get("chain_tx_hash")
    network = anchor.get("chain_network")

    # ── Confirm against the contract ─────────────────────────────────────────
    # The chain is authoritative for whether a digest is anchored, so ask it
    # directly rather than trusting our own cached flag. Best-effort by design:
    # if the RPC endpoint is unreachable the verification still succeeds on the
    # database record and says so, because an infrastructure outage is not
    # evidence that a transcript is forged.
    confirmed_at: datetime | None = None
    reachable = True

    if tx_hash:
        cached = anchor.get("chain_confirmed_at")
        if cached:
            confirmed_at = cached if isinstance(cached, datetime) else datetime.fromisoformat(cached)
        else:
            record = lookup_digest(anchor["digest"])
            if record.error:
                reachable = False
            elif record.anchored and record.anchored_at:
                confirmed_at = datetime.fromtimestamp(record.anchored_at, tz=timezone.utc)
                # Cache it: a confirmed anchor can never become unconfirmed, so
                # this spares every future verifier an RPC round trip.
                try:
                    supabase_admin.table("transcript_anchors").update(
                        {"chain_confirmed_at": confirmed_at.isoformat()}
                    ).eq("digest", anchor["digest"]).execute()
                except Exception as exc:  # noqa: BLE001
                    print(f"[CHAIN] Could not cache confirmation for {anchor['digest'][:12]}…: {exc}")

    return TranscriptVerificationResponse(
        valid=True,
        digest=anchor["digest"],
        full_name=anchor["full_name"],
        matric_no=anchor.get("matric_no"),
        cgpa=float(anchor["cgpa"]),
        total_units=int(anchor["total_units"]),
        record_count=int(anchor["record_count"]),
        issued_at=anchor["issued_at"],
        results=[VerifiedCourseRecord(**r) for r in payload.get("results", [])],
        chain_tx_hash=tx_hash,
        chain_network=network,
        chain_confirmed_at=confirmed_at,
        chain_explorer_url=explorer_url(tx_hash) if tx_hash else None,
        chain_status=chain_status_for(tx_hash, network, confirmed_at, reachable),
    )
