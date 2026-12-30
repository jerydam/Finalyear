"""
Deploy ResultAnchor to an EVM network.

    python contracts/deploy.py

Reads BLOCKCHAIN_RPC_URL, BLOCKCHAIN_CHAIN_ID and BLOCKCHAIN_PRIVATE_KEY from
backend/.env, deploys the contract, waits for the receipt, and prints the
address to paste into RESULT_ANCHOR_CONTRACT_ADDRESS.

The deploying key becomes both `owner` and the first authorised publisher, so
the same key the API signs anchors with is the one to deploy from.

Testnet first. Suggested faucets for the networks the project targets:
  Celo Sepolia    — https://faucet.celo.org/celo-sepolia (chain id 11142220)
  Polygon Amoy    — https://faucet.polygon.technology/  (chain id 80002)
  BNB testnet     — https://testnet.bnbchain.org/faucet-smart (chain id 97)
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import settings  # noqa: E402

ARTIFACT = Path(__file__).parent / "ResultAnchor.json"


def main() -> None:
    if not settings.BLOCKCHAIN_RPC_URL:
        sys.exit("BLOCKCHAIN_RPC_URL is not set in backend/.env")
    if not settings.BLOCKCHAIN_PRIVATE_KEY:
        sys.exit("BLOCKCHAIN_PRIVATE_KEY is not set in backend/.env")
    if not ARTIFACT.exists():
        sys.exit(f"{ARTIFACT.name} missing — run `python contracts/build.py` first")

    from eth_account import Account
    from web3 import Web3

    artifact = json.loads(ARTIFACT.read_text())
    w3 = Web3(Web3.HTTPProvider(settings.BLOCKCHAIN_RPC_URL, request_kwargs={"timeout": 30}))

    if not w3.is_connected():
        sys.exit(f"Could not reach {settings.BLOCKCHAIN_RPC_URL}")

    account = Account.from_key(settings.BLOCKCHAIN_PRIVATE_KEY)
    chain_id = settings.BLOCKCHAIN_CHAIN_ID or w3.eth.chain_id
    balance = w3.eth.get_balance(account.address)

    print(f"Network   : {settings.BLOCKCHAIN_NETWORK_NAME or chain_id} (chain id {chain_id})")
    print(f"Deployer  : {account.address}")
    print(f"Balance   : {w3.from_wei(balance, 'ether')}")

    if balance == 0:
        sys.exit("Deployer has no funds — top it up from a faucet and retry.")

    contract = w3.eth.contract(abi=artifact["abi"], bytecode=artifact["bytecode"])
    tx = contract.constructor().build_transaction(
        {
            "from": account.address,
            "nonce": w3.eth.get_transaction_count(account.address),
            "chainId": chain_id,
            "gasPrice": w3.eth.gas_price,
        }
    )

    signed = account.sign_transaction(tx)
    raw = getattr(signed, "raw_transaction", None) or signed.rawTransaction
    tx_hash = w3.eth.send_raw_transaction(raw)
    print(f"\nDeploying — tx {tx_hash.hex()}")

    receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=300)
    if receipt.status != 1:
        sys.exit("Deployment transaction reverted.")

    print(f"Deployed  : {receipt.contractAddress}")
    print(f"Gas used  : {receipt.gasUsed:,}")
    print("\nAdd to backend/.env:")
    print(f"  RESULT_ANCHOR_CONTRACT_ADDRESS={receipt.contractAddress}")


if __name__ == "__main__":
    main()
