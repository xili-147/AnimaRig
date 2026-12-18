"""AnimaRig Bittensor v11 miner entrypoint.

Run on a Linux/Testnet host with Bittensor v11 installed::

    python neurons/miner.py --netuid 1 --network test \
        --wallet.name animarig --wallet.hotkey miner0 \
        --axon.ip 0.0.0.0 --axon.port 8091 \
        --asset-path subnet/test_assets/honest_rig.glb --mock-chain

The miner announces its HTTP endpoint with ``ServeAxon`` (or records it in
the mock ledger), then serves signed ``GET /health`` and ``POST /audit``.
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

from subnet.miner import AnimaRigMiner, run_miner_server
from subnet.protocol_v11 import ChainBridge, is_bittensor_available, make_mock_hotkey

logger = logging.getLogger("animarig.miner")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="AnimaRig v11 miner neuron")
    parser.add_argument("--netuid", type=int, default=1)
    parser.add_argument("--network", default="test")
    parser.add_argument("--chain-endpoint", default="wss://test.finney.opentensor.ai:443")
    parser.add_argument("--wallet.name", dest="wallet_name", default="animarig")
    parser.add_argument("--wallet.hotkey", dest="wallet_hotkey", default="default")
    parser.add_argument("--axon.ip", dest="axon_ip", default="0.0.0.0", help="public IP announced via ServeAxon")
    parser.add_argument("--axon.port", dest="axon_port", type=int, default=8091)
    parser.add_argument("--bind-host", dest="bind_host", default="0.0.0.0", help="local interface to bind HTTP server")
    parser.add_argument("--asset-path", default=None, help="path to .glb/.vrm to serve")
    parser.add_argument("--asset-dir", default=None, help="directory to auto-select an asset from")
    parser.add_argument("--commit-delay", type=float, default=0.0, help="seconds to delay commit_ts")
    parser.add_argument("--envelope", default="vtuber_demo")
    parser.add_argument("--mock-chain", action="store_true", help="in-memory ledger + HMAC auth")
    parser.add_argument("--hotkey", default=None, help="explicit hotkey (mock mode)")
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


def _resolve_hotkey(wallet: Any, explicit: Optional[str]) -> str:
    if explicit:
        return explicit
    if wallet is not None:
        try:
            return str(wallet.hotkey.ss58_address)
        except Exception:
            pass
    return make_mock_hotkey(0, salt="neuron-miner")


def run(args: argparse.Namespace) -> int:
    wallet = _load_wallet(args)
    mock_mode = bool(args.mock_chain) or not is_bittensor_available()
    hotkey = _resolve_hotkey(wallet, args.hotkey)
    miner = AnimaRigMiner(
        hotkey=hotkey,
        envelope_name=args.envelope,
        commit_delay=args.commit_delay,
        mock_mode=mock_mode,
    )
    if args.asset_path:
        miner.load_asset(args.asset_path, args.envelope)
        logger.info("loaded asset %s sha256=%s", args.asset_path, miner.bundle.asset_sha256)
    elif args.asset_dir:
        miner.select_asset(args.asset_dir)
        logger.info("auto-selected asset %s", miner.bundle.filename)
    else:
        logger.warning("no --asset-path/--asset-dir; /audit returns 503 until an asset exists")

    bridge = ChainBridge(
        netuid=args.netuid,
        network=args.network,
        chain_endpoint=args.chain_endpoint,
        mock_mode=mock_mode,
        wallet=wallet,
    )
    receipt = bridge.serve_axon(args.netuid, args.axon_ip, args.axon_port, wallet=wallet)
    logger.info("serve_axon receipt: %s", receipt)

    run_miner_server(miner, args.bind_host, args.axon_port, mock_mode=mock_mode)
    return 0


def main(argv: Optional[list] = None) -> int:
    args = build_parser().parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    return run(args)


if __name__ == "__main__":
    sys.exit(main())


__all__ = ["build_parser", "main", "run"]
