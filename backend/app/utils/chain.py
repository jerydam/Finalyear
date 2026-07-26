"""
EVM Anchor Client
─────────────────
Publishes SHA-256 digests to the ResultAnchor contract (contracts/ResultAnchor.sol)
and reads them back for verification.

Three properties govern everything here:

1. **Optional.** If the chain settings are absent the module reports itself
   disabled and every caller carries on unchanged. A campus deployment with no
   wallet must keep working exactly as it does today — chain anchoring is
   additional evidence, never a dependency of issuing or reading results.

2. **Never fatal.** Publishing failures are caught and reported, never raised
   into a request. A student issuing a transcript code must not see it fail
   because an RPC endpoint was down; the database record is authoritative for
   *content*, the chain only adds independent evidence of *timing*.

3. **Digest-only.** Nothing but a 32-byte hash is ever sent. See the contract's
   header for why that constraint is not negotiable.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.config import settings

_ARTIFACT = Path(__file__).resolve().parents[2] / "contracts" / "ResultAnchor.json"


@dataclass(frozen=True)
class PublishResult:
    """Outcome of an attempt to anchor a digest."""

    tx_hash: str | None
    network: str | None
    error: str | None = None

    @property
    def published(self) -> bool:
        return self.tx_hash is not None


@dataclass(frozen=True)
class OnChainRecord:
    """What the contract says about a digest."""

    anchored: bool
    anchored_at: int | None = None
    error: str | None = None


def is_configured() -> bool:
    """True when every setting needed to publish is present."""
    return bool(
        settings.BLOCKCHAIN_RPC_URL
        and settings.RESULT_ANCHOR_CONTRACT_ADDRESS
        and settings.BLOCKCHAIN_PRIVATE_KEY
    )


def is_readable() -> bool:
    """True when we can at least *read* the chain (no signing key required)."""
    return bool(settings.BLOCKCHAIN_RPC_URL and settings.RESULT_ANCHOR_CONTRACT_ADDRESS)


@lru_cache(maxsize=1)
def _abi() -> list[dict[str, Any]]:
    return json.loads(_ARTIFACT.read_text())["abi"]


@lru_cache(maxsize=1)
def _error_selectors() -> dict[str, str]:
    """
    Map each custom error's 4-byte selector to its name.

    Solidity custom errors revert with a selector, not a readable string — a
    failed `recordHash` surfaces as `execution reverted: b'l\\xc8\\x88:'`. Without
    this table every contract rejection would be reported as an opaque blob,
    including the common and entirely benign "already anchored" case.
    """
    from eth_utils import keccak

    selectors: dict[str, str] = {}
    for entry in _abi():
        if entry.get("type") != "error":
            continue
        signature = f"{entry['name']}({','.join(i['type'] for i in entry['inputs'])})"
        selectors[keccak(text=signature)[:4].hex()] = entry["name"]
    return selectors


def _revert_reason(exc: Exception) -> str | None:
    """Name of the custom error a contract reverted with, if identifiable."""
    text = str(exc)
    for selector, name in _error_selectors().items():
        raw = bytes.fromhex(selector)
        # Match the hex form and the repr'd-bytes form different clients use.
        if selector in text.lower() or repr(raw)[2:-1] in text:
            return name
    return None


def _digest_to_bytes32(digest: str) -> bytes:
    """'a1b2…' or '0xa1b2…' -> 32 raw bytes."""
    raw = bytes.fromhex(digest[2:] if digest.startswith("0x") else digest)
    if len(raw) != 32:
        raise ValueError(f"Expected a 32-byte SHA-256 digest, got {len(raw)} bytes.")
    return raw


def _connect():
    """Build a Web3 instance and the contract handle. Import is deliberately
    local so `web3` stays an optional dependency — a deployment that never
    anchors does not need it installed."""
    from web3 import Web3

    w3 = Web3(Web3.HTTPProvider(settings.BLOCKCHAIN_RPC_URL, request_kwargs={"timeout": 15}))
    contract = w3.eth.contract(
        address=Web3.to_checksum_address(settings.RESULT_ANCHOR_CONTRACT_ADDRESS),
        abi=_abi(),
    )
    return w3, contract


def network_label() -> str:
    """Human-readable chain name for storage and display."""
    return settings.BLOCKCHAIN_NETWORK_NAME or (
        f"chain-{settings.BLOCKCHAIN_CHAIN_ID}" if settings.BLOCKCHAIN_CHAIN_ID else "unknown"
    )


def publish_digest(digest: str) -> PublishResult:
    """
    Anchor `digest` on-chain and return the transaction hash.

    Submits the signed transaction and returns as soon as the node accepts it —
    it deliberately does NOT wait for a receipt. Block times of several seconds
    would otherwise be paid by whoever clicked the button, and confirmation is
    verifiable later by reading the contract (`lookup_digest`).
    """
    if not is_configured():
        return PublishResult(tx_hash=None, network=None, error="Chain anchoring is not configured.")

    try:
        from eth_account import Account

        w3, contract = _connect()
        account = Account.from_key(settings.BLOCKCHAIN_PRIVATE_KEY)

        tx = contract.functions.recordHash(_digest_to_bytes32(digest)).build_transaction(
            {
                "from": account.address,
                # 'pending' so several anchors issued back-to-back don't collide
                # on a stale nonce.
                "nonce": w3.eth.get_transaction_count(account.address, "pending"),
                "chainId": settings.BLOCKCHAIN_CHAIN_ID or w3.eth.chain_id,
                # Legacy pricing: universally accepted, including on the
                # EIP-1559 chains the report names (Celo, Polygon, BNB).
                "gasPrice": w3.eth.gas_price,
            }
        )

        signed = account.sign_transaction(tx)
        raw = getattr(signed, "raw_transaction", None) or signed.rawTransaction
        tx_hash = w3.eth.send_raw_transaction(raw)

        # web3 v7's HexBytes.hex() omits the 0x prefix that v6 included. Store
        # the conventional prefixed form so the value is usable as-is in
        # explorer URLs, logs and the UI regardless of web3 version.
        as_hex = tx_hash.hex()
        return PublishResult(
            tx_hash=as_hex if as_hex.startswith("0x") else f"0x{as_hex}",
            network=network_label(),
        )

    except Exception as exc:  # noqa: BLE001 — see property 2 in the module docstring
        reason = _revert_reason(exc)

        # Translate the contract's own rejections into something actionable.
        # "Already anchored" in particular is the immutability guarantee working
        # as designed, not a fault worth alarming about.
        explanations = {
            "AlreadyAnchored": "Digest is already anchored on-chain.",
            "NotPublisher": (
                "The configured signing key is not an authorised publisher on this "
                "contract. Grant it with setPublisher(), or check "
                "RESULT_ANCHOR_CONTRACT_ADDRESS points at the right deployment."
            ),
            "ZeroDigest": "Refused to anchor an empty digest.",
        }

        return PublishResult(
            tx_hash=None,
            network=network_label(),
            error=explanations.get(reason, str(exc)[:300]),
        )


def lookup_digest(digest: str) -> OnChainRecord:
    """
    Ask the contract whether `digest` is anchored. Read-only and gas-free.

    Returns `anchored=False` with an `error` when the chain can't be reached, so
    callers can distinguish "definitely not on-chain" from "couldn't check" and
    avoid reporting an outage as a failed verification.
    """
    if not is_readable():
        return OnChainRecord(anchored=False, error="Chain verification is not configured.")

    try:
        _, contract = _connect()
        anchored, timestamp = contract.functions.verify(_digest_to_bytes32(digest)).call()
        return OnChainRecord(anchored=bool(anchored), anchored_at=int(timestamp) or None)
    except Exception as exc:  # noqa: BLE001
        return OnChainRecord(anchored=False, error=str(exc)[:300])


def explorer_url(tx_hash: str) -> str | None:
    """Block-explorer link for a transaction, when an explorer is configured."""
    base = (settings.BLOCKCHAIN_EXPLORER_URL or "").rstrip("/")
    if not base or not tx_hash:
        return None
    tx = tx_hash if tx_hash.startswith("0x") else f"0x{tx_hash}"
    return f"{base}/tx/{tx}"
