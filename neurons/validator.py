"""AnimaRig Bittensor v11 validator entrypoint.

Run on a Linux/Testnet host with Bittensor v11 installed::

    python neurons/validator.py --netuid 1 --network test \
        --wallet.name animarig --wallet.hotkey validator0 \
        --once --output-dir runs/weights

In mock/local mode pass explicit miners instead of relying on the metagraph::

    python neurons/validator.py --mock-chain --once \
        --miners 0=5F...@http://127.0.0.1:8091 --miners 1=5F...@http://127.0.0.1:8092
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path
from typing import Any, Optional

_REPO_ROOT = Path(__file__).resolve().parents[1]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from subnet.protocol_v11 import ChainBridge, is_bittensor_available, parse_miners_argument
from subnet.validator import AnimaRigValidator

logger = logging.getLogger("animarig.validator")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="AnimaRig v11 validator neuron")
    parser.add_argument("--netuid", type=int, default=1)
    parser.add_argument("--network", default="test")
    parser.add_argument("--chain-endpoint", default="wss://test.finney.opentensor.ai:443")
    parser.add_argument("--wallet.name", dest="wallet_name", default="animarig")
    parser.add_argument("--wallet.hotkey", dest="wallet_hotkey", default="default")
    parser.add_argument(
        "--miners",
        action="append",
        default=[],
        help="explicit miner endpoint uid=hotkey@http://host:port (repeatable)",
    )
    parser.add_argument("--envelope", default="vtuber_demo")
    parser.add_argument("--mock-chain", action="store_true")
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--interval", type=float, default=3600.0)
    parser.add_argument("--output-dir", default=None)
    parser.add_argument("--timeout", type=float, default=30.0)
    parser.add_argument("--hotkey", default=None)
    return parser


def _load_wallet(args: argparse.Namespace) -> Any:
    if args.mock_chain or not is_bittensor_available():
        return None
    try:
        try:
            from bittensor.wallet import Wallet
        except ImportError:
            import bittensor as bt
            Wallet = bt.Wallet  # type: ignore[attr-defined]
        return Wallet(name=args.wallet_name, hotkey=args.wallet_hotkey)
    except Exception as exc:  # pragma: no cover - requires bittensor
        logger.error("failed to load wallet: %s", exc)
        raise


def run(args: argparse.Namespace) -> int:
    wallet = _load_wallet(args)
    mock_mode = bool(args.mock_chain) or not is_bittensor_available()
    bridge = ChainBridge(
        netuid=args.netuid,
        network=args.network,
        chain_endpoint=args.chain_endpoint,
        mock_mode=mock_mode,
        wallet=wallet,
    )
    explicit = parse_miners_argument(args.miners)
    for endpoint in explicit:
        bridge.register_mock_miner(endpoint)
    fallback = {ep.uid: (ep.hotkey, ep.base_url) for ep in explicit}

    resolved_hotkey = args.hotkey or (str(wallet.hotkey.ss58_address) if wallet is not None else "")
    validator = AnimaRigValidator(
        netuid=args.netuid,
        network=args.network,
        chain_endpoint=args.chain_endpoint,
        envelope_name=args.envelope,
        mock_chain=mock_mode,
        hotkey=resolved_hotkey,
        wallet=wallet,
        timeout_s=args.timeout,
        output_dir=Path(args.output_dir) if args.output_dir else None,
        bridge=bridge,
    )
    endpoints = validator.discover_miners(fallback or None)
    if not endpoints:
        logger.error("no miners discovered; pass --miners uid=hotkey@http://host:port")
        return 2
    results = validator.run_forever(endpoints, interval_s=args.interval, once=args.once)
    for result in results:
        logger.info(
            "task=%s uids=%s weights=%s chain=%s",
            result["task_id"],
            result["uids"],
            [round(w, 6) for w in result["weights"]],
            result["chain"].get("mode"),
        )
    return 0


def main(argv: Optional[list] = None) -> int:
    args = build_parser().parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    return run(args)


if __name__ == "__main__":
    sys.exit(main())


__all__ = ["build_parser", "main", "run"]
