-- ============================================================================
-- On-chain anchoring metadata
-- ============================================================================
-- Run this in the Supabase SQL Editor.
--
-- `transcript_anchors.chain_tx_hash` already existed as a placeholder. These
-- columns record which network a digest went to and when the chain confirmed
-- it, so /verify can distinguish four states a verifier genuinely cares about:
--
--   chain_tx_hash IS NULL                        -> never published
--   chain_tx_hash set, chain_confirmed_at NULL   -> submitted, awaiting mining
--   chain_confirmed_at set                       -> confirmed on-chain
--   set but RPC unreachable                      -> known published, unverified now
--
-- Nothing here duplicates on-chain state as a source of truth: the contract is
-- always authoritative for whether a digest is anchored. These are a cache, so
-- a verification does not fail merely because an RPC endpoint is down.
-- ============================================================================

alter table transcript_anchors
    add column if not exists chain_network      text,
    add column if not exists chain_confirmed_at timestamptz;

comment on column transcript_anchors.chain_tx_hash is
    'Transaction hash from ResultAnchor.recordHash(). Null when never published.';
comment on column transcript_anchors.chain_network is
    'Human-readable network label, e.g. "Celo Alfajores". Display only.';
comment on column transcript_anchors.chain_confirmed_at is
    'Block timestamp the contract recorded for this digest; null until confirmed.';

-- Lets a background reconciler find anchors still awaiting confirmation.
create index if not exists transcript_anchors_awaiting_confirmation_idx
    on transcript_anchors (issued_at)
    where chain_tx_hash is not null and chain_confirmed_at is null;
