"""
Proof-Anchor Service
────────────────────
Turns a set of finalized result records into a deterministic SHA-256 digest.
Identical records always produce an identical digest, so the hash can be
re-derived later to prove a stored record hasn't been altered.

Scope: this module does hashing and status reporting. Actually publishing a
digest lives in app/utils/chain.py, and is optional — with no chain configured
a digest is tamper-evidence backed by the institution's own database rather
than by a public ledger. Callers must not describe an anchor as "on-chain"
unless `chain_tx_hash` is actually set.
"""

import hashlib
import json
from datetime import datetime, timezone

from app.schemas.schemas import HashAnchorResponse


def _stable_serialize(data: list[dict]) -> str:
    """
    Produce a deterministic JSON string from a list of dicts.
    Keys are sorted recursively so identical data always produces
    the same hash regardless of insertion order.
    """
    return json.dumps(data, sort_keys=True, default=str)


def canonical_batch_payload(results: list[dict]) -> list[dict]:
    """
    Reduce raw `results` rows to the academic facts a batch digest attests to,
    in a deterministic order.

    Only the content is included — who got what mark in which course and term.
    Workflow and bookkeeping columns (`result_id`, `approval_status`,
    `approved_by`, `approved_at`, `registration_status`, `created_at`,
    `updated_at`) are deliberately excluded, for one reason: a digest is
    worthless unless it can be recomputed later from the stored rows and still
    match. Hashing `select("*")` would fold in the pre-approval state and
    volatile timestamps, so the digest could never be re-derived — anchoring
    such a hash on-chain would prove nothing at all.

    The exclusion also makes the digest stable across the SUBMITTED -> PUBLISHED
    transition, so a lecturer's preview and the admin's published anchor agree.
    """
    return sorted(
        (
            {
                "student_id": str(r["student_id"]),
                "course_id": str(r["course_id"]),
                "session": r["session"],
                "semester": r["semester"],
                "score": float(r["score"]),
                "letter_grade": r["letter_grade"],
            }
            for r in results
        ),
        key=lambda r: (r["session"], r["semester"], r["course_id"], r["student_id"]),
    )


def generate_result_anchor(results: list[dict]) -> HashAnchorResponse:
    """
    Hash a finalized result set and return the digest metadata.

    Args:
        results: List of result record dicts (as stored in the DB).

    Returns:
        HashAnchorResponse with the SHA-256 hex digest and metadata.
    """
    if not results:
        return HashAnchorResponse(
            sha256_digest="",
            record_count=0,
            status="EMPTY_PAYLOAD — nothing to anchor.",
        )

    return HashAnchorResponse(
        sha256_digest=compute_digest(canonical_batch_payload(results)),
        record_count=len(results),
        status=(
            f"HASHED at {datetime.now(timezone.utc).isoformat()} — "
            f"{CHAIN_STATUS_UNPUBLISHED}"
        ),
    )


def compute_digest(records: list[dict]) -> str:
    """SHA-256 hex digest over the canonical serialization of `records`."""
    return hashlib.sha256(_stable_serialize(records).encode("utf-8")).hexdigest()


# ── On-chain publication ─────────────────────────────────────────────────────
# Delegated to app/utils/chain.py, which talks to the ResultAnchor contract in
# contracts/ResultAnchor.sol. Anchoring is optional: with no chain configured a
# digest is still real tamper-evidence, but only as immutable as the database
# holding it. The status strings below keep that distinction explicit so no
# caller can imply a chain write that did not happen.

CHAIN_STATUS_UNPUBLISHED = (
    "Not published to a blockchain. This record is verified against the "
    "institution's tamper-evident database."
)
CHAIN_STATUS_PUBLISHED = (
    "Anchored on {network} and independently verifiable — the digest was "
    "recorded on-chain at {when} and cannot be altered or back-dated."
)
CHAIN_STATUS_SUBMITTED = (
    "Submitted to {network} and awaiting confirmation. Until the transaction "
    "is mined, this record is verified against the institution's database."
)
CHAIN_STATUS_UNREACHABLE = (
    "A chain record exists for this transcript, but the network could not be "
    "reached to confirm it. Verified against the institution's database."
)


def chain_status_for(
    tx_hash: str | None,
    network: str | None = None,
    confirmed_at: datetime | None = None,
    reachable: bool = True,
) -> str:
    """
    Human-readable publication status for a stored anchor.

    Distinguishes the four states a verifier genuinely cares about: never
    published, submitted but unconfirmed, confirmed on-chain, and "we know it
    was published but couldn't reach the chain to check just now".
    """
    if not tx_hash:
        return CHAIN_STATUS_UNPUBLISHED

    label = network or "the configured network"

    if confirmed_at is not None:
        return CHAIN_STATUS_PUBLISHED.format(
            network=label, when=confirmed_at.strftime("%d %b %Y %H:%M UTC")
        )

    if not reachable:
        return CHAIN_STATUS_UNREACHABLE

    return CHAIN_STATUS_SUBMITTED.format(network=label)
