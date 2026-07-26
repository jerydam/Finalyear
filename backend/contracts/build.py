"""
Compile ResultAnchor.sol into a committed artifact.

    python contracts/build.py

Writes contracts/ResultAnchor.json (ABI + deploy bytecode). The API only ever
needs the ABI, so `solc` is a build-time tool and is deliberately absent from
requirements.txt — nothing at runtime compiles Solidity.

Requires py-solc-x (`pip install py-solc-x`), which fetches the solc binary on
first run.
"""

import json
from pathlib import Path

import solcx

SOLC_VERSION = "0.8.24"
CONTRACT = Path(__file__).parent / "ResultAnchor.sol"
ARTIFACT = Path(__file__).parent / "ResultAnchor.json"


def main() -> None:
    try:
        solcx.set_solc_version(SOLC_VERSION)
    except Exception:
        print(f"Installing solc {SOLC_VERSION}…")
        solcx.install_solc(SOLC_VERSION)
        solcx.set_solc_version(SOLC_VERSION)

    compiled = solcx.compile_files(
        [str(CONTRACT)],
        output_values=["abi", "bin"],
        optimize=True,
        optimize_runs=200,
    )

    key = next(k for k in compiled if k.endswith(":ResultAnchor"))
    contract = compiled[key]

    ARTIFACT.write_text(
        json.dumps(
            {
                "contractName": "ResultAnchor",
                "solcVersion": SOLC_VERSION,
                "optimizer": {"enabled": True, "runs": 200},
                "abi": contract["abi"],
                "bytecode": "0x" + contract["bin"],
            },
            indent=2,
        )
        + "\n"
    )

    print(f"Wrote {ARTIFACT.name} — {len(contract['bin']) // 2} bytes of bytecode")


if __name__ == "__main__":
    main()
