// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ResultAnchor
/// @notice Append-only registry of SHA-256 digests of finalized academic
///         records, used to make transcript verification independent of the
///         issuing institution's own database.
///
/// @dev Design notes, because what this contract deliberately does NOT do
///      matters as much as what it does:
///
///      1. ONLY DIGESTS ARE STORED. No name, matric number, grade or CGPA ever
///         touches the chain. A public ledger is permanent and world-readable,
///         so putting student data on it would be irreversible and unlawful in
///         most jurisdictions. The digest is meaningless without the record it
///         was computed from, which stays in the institution's database and is
///         disclosed only by the student.
///
///      2. WRITES ARE ACCESS-CONTROLLED. If anyone could anchor an arbitrary
///         digest, a forger would simply anchor the hash of their fabricated
///         transcript and any verifier would find it "on-chain". Restricting
///         writes to institution-controlled addresses is precisely what makes
///         the presence of a digest here evidence of anything.
///
///      3. WRITES ARE IMMUTABLE. A digest can be recorded once and can never be
///         overwritten, re-timestamped or deleted — not even by the owner. That
///         is the property the whole verification scheme rests on: if a grade
///         is altered after issue, the new record hashes differently and cannot
///         inherit the original digest's timestamp.
contract ResultAnchor {
    /// @notice Address permitted to manage the authorised-publisher set.
    address public owner;

    /// @notice Addresses permitted to record digests (the institution's
    ///         backend signing key, typically exactly one).
    mapping(address => bool) public isPublisher;

    /// @dev digest => block timestamp at which it was first recorded.
    ///      Zero means "never anchored"; block.timestamp is never zero on a
    ///      live chain, so zero is an unambiguous sentinel.
    mapping(bytes32 => uint256) private _anchoredAt;

    /// @notice Total digests recorded, for cheap off-chain sanity checks.
    uint256 public totalAnchored;

    event Anchored(bytes32 indexed digest, uint256 timestamp, address indexed publishedBy);
    event PublisherSet(address indexed account, bool allowed);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error NotPublisher();
    error ZeroDigest();
    error ZeroAddress();
    error AlreadyAnchored(bytes32 digest, uint256 anchoredAtTimestamp);
    error EmptyBatch();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyPublisher() {
        if (!isPublisher[msg.sender]) revert NotPublisher();
        _;
    }

    constructor() {
        owner = msg.sender;
        isPublisher[msg.sender] = true;
        emit OwnershipTransferred(address(0), msg.sender);
        emit PublisherSet(msg.sender, true);
    }

    // ── Administration ──────────────────────────────────────────────────────

    /// @notice Grant or revoke a publisher. Revoking does not affect digests
    ///         that address already recorded — past anchors stay valid, which
    ///         is what lets a compromised key be retired without invalidating
    ///         every transcript it ever signed.
    function setPublisher(address account, bool allowed) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        isPublisher[account] = allowed;
        emit PublisherSet(account, allowed);
    }

    /// @notice Hand the registry to a new owner (e.g. a multisig).
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    // ── Anchoring ───────────────────────────────────────────────────────────

    /// @notice Record one digest. Reverts if it has already been anchored, so
    ///         a replayed or duplicated submission can never move a timestamp.
    function recordHash(bytes32 digest) external onlyPublisher {
        _record(digest);
    }

    /// @notice Record many digests in one transaction. Materially cheaper than
    ///         one transaction each when publishing a whole approved batch.
    ///         All-or-nothing: if any digest in the batch is already anchored
    ///         the whole call reverts, so a partial batch never lands.
    function recordHashes(bytes32[] calldata digests) external onlyPublisher {
        if (digests.length == 0) revert EmptyBatch();
        for (uint256 i = 0; i < digests.length; i++) {
            _record(digests[i]);
        }
    }

    function _record(bytes32 digest) private {
        if (digest == bytes32(0)) revert ZeroDigest();

        uint256 existing = _anchoredAt[digest];
        if (existing != 0) revert AlreadyAnchored(digest, existing);

        _anchoredAt[digest] = block.timestamp;
        unchecked {
            totalAnchored++;
        }
        emit Anchored(digest, block.timestamp, msg.sender);
    }

    // ── Verification ────────────────────────────────────────────────────────

    /// @notice Check a digest. Free to call — a verifier needs no account, no
    ///         gas, and no permission from the institution.
    /// @return anchored             True if this digest was recorded.
    /// @return anchoredAtTimestamp  Block timestamp of the recording, else 0.
    function verify(bytes32 digest)
        external
        view
        returns (bool anchored, uint256 anchoredAtTimestamp)
    {
        uint256 t = _anchoredAt[digest];
        return (t != 0, t);
    }

    /// @notice Timestamp for a digest, or 0 if never anchored.
    function anchoredAt(bytes32 digest) external view returns (uint256) {
        return _anchoredAt[digest];
    }
}
