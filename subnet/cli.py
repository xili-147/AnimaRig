"""AnimaRig subnet CLI: ``python -m subnet.cli <command>``.

Commands
--------
``audit <file.glb> [--envelope ...] [--json]``
    Run the local L0/L1/L2 audit pipeline on one asset.

``demo-e2e [--asset-dir ...] [--json]``
    Start three in-process HTTP miners (honest, clipping, late plagiarist),
    drive them through real ``httpx`` + signed ``POST /audit`` calls, and print
    the audit verdicts plus the normalised SetWeights vector.

``verify-testnet-rpc``
    Read-only TCP/TLS/JSON-RPC reachability check of the Bittensor testnet.
"""

from __future__ import annotations

import argparse
import json
import logging
import socket
import ssl
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence
from urllib.parse import urlparse

from subnet.config import DEFAULT_TESTNET_ENDPOINT, TASK_ENVELOPES
from subnet.miner import AnimaRigMiner, start_stdlib_server
from subnet.protocol_v11 import ChainBridge, MinerEndpoint, make_mock_hotkey
from subnet.validator import AnimaRigValidator, build_default_auditor

logger = logging.getLogger(__name__)

DEFAULT_ASSET_DIR = Path(__file__).resolve().parent / "test_assets"
REPO_ROOT = Path(__file__).resolve().parents[1]
CC0_ASSET_GENERATOR = REPO_ROOT / "scripts" / "generate_test_assets.py"

# Canonical CC0 fixtures produced by scripts/generate_test_assets.py.  The
# demo must always use these real rigs: the header-only structural fixture
# (generate_reference_glb) has no vertex buffers, so the production
# AuditEngine correctly rejects it at L0 and it cannot demo an L2 failure.
DEMO_FIXTURES: Dict[str, str] = {
    "honest": "honest_rig.glb",
    "clipping": "clipping_lazy.glb",
    "plagiarist": "plagiarist_clone.glb",
}


def _json_default(value: Any) -> Any:
    if hasattr(value, "model_dump"):
        return value.model_dump()
    if isinstance(value, Path):
        return str(value)
    raise TypeError(f"not JSON serialisable: {type(value)!r}")


def _print_json(payload: Any) -> None:
    print(json.dumps(payload, indent=2, default=_json_default, ensure_ascii=False))


def _regenerate_cc0_fixtures(asset_dir: Path) -> None:
    """Invoke the sibling's CC0 fixture generator into ``asset_dir``."""

    if not CC0_ASSET_GENERATOR.is_file():
        raise FileNotFoundError(
            f"missing CC0 fixtures in {asset_dir} and generator not found at {CC0_ASSET_GENERATOR}"
        )
    proc = subprocess.run(
        [sys.executable, str(CC0_ASSET_GENERATOR), "--out", str(asset_dir)],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=300,
    )
    if proc.returncode != 0:
        raise RuntimeError(
            f"scripts/generate_test_assets.py failed (rc={proc.returncode}): {proc.stderr.strip()}"
        )
    logger.info("regenerated CC0 test fixtures in %s", asset_dir)


def _ensure_demo_assets(asset_dir: Path) -> Dict[str, Path]:
    """Resolve the three real CC0 demo rigs, regenerating them if missing.

    Returns ``{"honest": ..., "clipping": ..., "plagiarist": ...}`` mapped to
    the canonical ``subnet/test_assets`` filenames.  A cache-safety guard
    rewrites any suspiciously small (< 4 KiB, i.e. header-only) file with
    real fixtures.  Never writes the legacy
    header-only ``clipping_rig.glb`` / ``late_plagiarist_rig.glb`` fixtures,
    because the production AuditEngine rejects bufferless GLBs at L0.
    """

    asset_dir.mkdir(parents=True, exist_ok=True)
    paths = {name: asset_dir / filename for name, filename in DEMO_FIXTURES.items()}
    for path in paths.values():
        if path.is_file() and path.stat().st_size < 4096:
            path.unlink()
    missing = [path.name for path in paths.values() if not path.is_file()]
    if missing:
        logger.info("demo fixtures missing (%s); regenerating via scripts", ", ".join(missing))
        _regenerate_cc0_fixtures(asset_dir)
    still_missing = [path.name for path in paths.values() if not path.is_file()]
    if still_missing:
        raise FileNotFoundError(
            f"CC0 demo fixtures still missing after generation: {', '.join(still_missing)}"
        )
    return paths


def cmd_audit(args: argparse.Namespace) -> int:
    asset_path = Path(args.asset)
    if not asset_path.is_file():
        print(f"error: asset not found: {asset_path}", file=sys.stderr)
        return 2
    miner = AnimaRigMiner(
        hotkey=make_mock_hotkey(0, salt="cli-audit"),
        envelope_name=args.envelope,
        mock_mode=True,
    )
    bundle = miner.load_asset(asset_path, args.envelope)
    from subnet.schemas import AuditChallenge

    challenge = AuditChallenge(
        task_id=f"cli-audit-{int(time.time())}",
        envelope_name=args.envelope,
        nonce=args.nonce or "",
    )
    response = miner.build_response(challenge)
    auditor = build_default_auditor()
    audits, uids, weights = auditor.audit_batch(challenge.task_id, args.envelope, [(0, response)])
    result = audits[0]
    payload = {
        "asset": str(bundle.path),
        "asset_sha256": bundle.asset_sha256,
        "commit_hash": response.commit_hash,
        "envelope": args.envelope,
        "verdict": result.verdict,
        "final_score": round(result.final_score, 6),
        "l0_passed": result.l0.passed,
        "l1_passed": result.l1.passed,
        "l2_passed": result.l2.passed,
        "weights": dict(zip(uids, [round(w, 6) for w in weights])),
        "reasons": result.reasons,
        "report": result.model_dump(),
    }
    if args.json:
        _print_json(payload)
    else:
        print(f"AnimaRig audit: {bundle.filename}")
        print(f"  envelope     : {args.envelope}")
        print(f"  asset sha256 : {bundle.asset_sha256}")
        print(f"  commit hash  : {response.commit_hash}")
        print(f"  verdict      : {result.verdict}  score={result.final_score:.6f}")
        print(f"  L0={result.l0.passed} L1={result.l1.passed} L2={result.l2.passed}")
        if result.reasons:
            print("  reasons      : " + ", ".join(result.reasons))
    return 0 if result.verdict == "PASS" else 1


def _format_verdict_table(audits: Sequence[Any], weights: Sequence[float], uids: Sequence[int]) -> str:
    weight_by_uid = dict(zip(uids, weights))
    header = f"{'UID':>4}  {'VERDICT':<9} {'SCORE':>9} {'WEIGHT':>8}  {'L0':<6} {'L1':<6} {'L2':<6}  MINER"
    lines = [header, "-" * len(header)]
    for audit in audits:
        lines.append(
            f"{audit.miner_uid:>4}  {audit.verdict:<9} {audit.final_score:>9.6f} "
            f"{weight_by_uid.get(audit.miner_uid, 0.0):>8.4f}  "
            f"{str(audit.l0.passed):<6} {str(audit.l1.passed):<6} {str(audit.l2.passed):<6}  "
            f"{audit.miner_hotkey[:12]}... ({audit.asset_id})"
        )
    return "\n".join(lines)


def cmd_demo_e2e(args: argparse.Namespace) -> int:
    asset_dir = Path(args.asset_dir) if args.asset_dir else DEFAULT_ASSET_DIR
    paths = _ensure_demo_assets(asset_dir)

    # UID 0: honest CC0 rig.  UID 2: vertex-jittered clone of the same rig
    # committing 2s later, so L1 flags a provable late copy.  UID 1: the same
    # skeleton with limbs driven into the torso and zero skin weights -> L2.
    honest = AnimaRigMiner(
        hotkey=make_mock_hotkey(0, salt="demo"),
        envelope_name=args.envelope,
        mock_mode=True,
    )
    honest.load_asset(paths["honest"], args.envelope)

    plagiarist = AnimaRigMiner(
        hotkey=make_mock_hotkey(2, salt="demo"),
        envelope_name=args.envelope,
        mock_mode=True,
        commit_delay=2.0,
    )
    plagiarist.load_asset(paths["plagiarist"], args.envelope)

    clipping = AnimaRigMiner(
        hotkey=make_mock_hotkey(1, salt="demo"),
        envelope_name=args.envelope,
        mock_mode=True,
    )
    clipping.load_asset(paths["clipping"], args.envelope)

    servers = []
    endpoints: List[MinerEndpoint] = []
    try:
        for uid, miner, label in (
            (0, honest, "honest"),
            (1, clipping, "clipping"),
            (2, plagiarist, "late_plagiarist"),
        ):
            server = start_stdlib_server(miner, "127.0.0.1", 0)
            servers.append(server)
            endpoints.append(
                MinerEndpoint(uid=uid, hotkey=miner.hotkey, host="127.0.0.1", port=server.bound_port)
            )
            logger.info("demo miner uid=%d (%s) at http://127.0.0.1:%d", uid, label, server.bound_port)

        bridge = ChainBridge(netuid=args.netuid, mock_mode=True)
        bridge.register_mock_miners(endpoints)
        validator = AnimaRigValidator(
            netuid=args.netuid,
            envelope_name=args.envelope,
            mock_chain=True,
            bridge=bridge,
        )
        discovered = validator.discover_miners()
        result = validator.run_audit_round(discovered)
    finally:
        for server in servers:
            server.stop()

    audits = result["audits"]
    weights = result["weights"]
    uids = result["uids"]
    snapshot = result["snapshot"]

    if args.json:
        _print_json(
            {
                "task_id": result["task_id"],
                "miners": [ep.base_url for ep in endpoints],
                "audits": [a.model_dump() for a in audits],
                "uids": uids,
                "weights": [round(w, 8) for w in weights],
                "weight_sum": round(float(sum(weights)), 8),
                "auditor": result["auditor"],
                "snapshot": snapshot.model_dump(),
            }
        )
        return 0

    print("AnimaRig v11 local E2E: 3 HTTP miners -> signed POST /audit -> audit -> SetWeights\n")
    print(_format_verdict_table(audits, weights, uids))
    print()
    print("SetWeights vector (mock chain):")
    for uid, weight in zip(uids, weights):
        print(f"  uid {uid:>3} -> {weight:.8f}")
    print(f"  sum      -> {sum(weights):.8f}")
    print(f"  auditor  -> {result['auditor']}")
    print(f"  chain    -> {result['chain'].get('mode')} ok={result['chain'].get('ok')}")
    if result["snapshot_path"]:
        print(f"  snapshot -> {result['snapshot_path']}")
    return 0


def _tcp_tls_probe(host: str, port: int, timeout: float = 8.0) -> Dict[str, Any]:
    started = time.perf_counter()
    info: Dict[str, Any] = {"host": host, "port": port}
    try:
        with socket.create_connection((host, port), timeout=timeout) as sock:
            info["tcp_connected"] = True
            context = ssl.create_default_context()
            with context.wrap_socket(sock, server_hostname=host) as tls:
                info["tls"] = True
                info["tls_version"] = tls.version()
                info["peer_cert_subject"] = dict(x[0] for x in tls.getpeercert().get("subject", []))
    except Exception as exc:
        info["tcp_connected"] = info.get("tcp_connected", False)
        info["tls"] = False
        info["error"] = str(exc)
    info["latency_ms"] = round((time.perf_counter() - started) * 1000.0, 2)
    return info


def cmd_verify_testnet_rpc(args: argparse.Namespace) -> int:
    endpoint = args.endpoint or DEFAULT_TESTNET_ENDPOINT
    parsed = urlparse(endpoint)
    host = parsed.hostname or "test.finney.opentensor.ai"
    port = parsed.port or (443 if parsed.scheme in ("wss", "https") else 80)
    result: Dict[str, Any] = {
        "endpoint": endpoint,
        "scheme": parsed.scheme,
        "read_only": True,
        "checks": [],
    }
    tcp = _tcp_tls_probe(host, port, timeout=args.timeout)
    result["checks"].append(tcp)

    if "bittensor" in sys.modules or _bittensor_importable():
        try:  # pragma: no cover - Linux only
            import bittensor as bt

            sub = bt.Subtensor(network=endpoint)
            result["subtensor_block"] = int(sub.block)
            result["checks"].append({"subtensor": "connected", "block": int(sub.block)})
        except Exception as exc:
            result["checks"].append({"subtensor": "unavailable", "error": str(exc)})
    else:
        result["checks"].append(
            {"subtensor": "skipped", "reason": "bittensor not installed (Windows host / mock mode)"}
        )

    ok = bool(tcp.get("tcp_connected"))
    result["ok"] = ok
    if args.json:
        _print_json(result)
    else:
        print(f"AnimaRig testnet RPC check (read-only): {endpoint}")
        print(f"  tcp_connected : {tcp.get('tcp_connected')}")
        print(f"  tls           : {tcp.get('tls')} {tcp.get('tls_version', '')}")
        print(f"  latency_ms    : {tcp.get('latency_ms')}")
        if tcp.get("error"):
            print(f"  error         : {tcp['error']}")
        for check in result["checks"][1:]:
            print(f"  {check}")
        print(f"  result        : {'OK' if ok else 'UNREACHABLE'}")
    return 0 if ok else 1


def _bittensor_importable() -> bool:
    try:
        from subnet.protocol_v11 import is_bittensor_available

        return is_bittensor_available()
    except Exception:
        return False


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m subnet.cli",
        description="AnimaRig Bittensor v11 subnet CLI (btauth/1 + FastAPI/httpx)",
    )
    parser.add_argument("--verbose", action="store_true", help="enable debug logging")
    sub = parser.add_subparsers(dest="command", required=True)

    audit = sub.add_parser("audit", help="audit one .glb/.vrm asset locally")
    audit.add_argument("asset")
    audit.add_argument("--envelope", default="vtuber_demo", choices=sorted(TASK_ENVELOPES))
    audit.add_argument("--nonce", default="")
    audit.add_argument("--json", action="store_true")
    audit.set_defaults(func=cmd_audit)

    demo = sub.add_parser("demo-e2e", help="3 local HTTP miners -> validator E2E demo")
    demo.add_argument("--asset-dir", default=None)
    demo.add_argument("--envelope", default="vtuber_demo", choices=sorted(TASK_ENVELOPES))
    demo.add_argument("--netuid", type=int, default=1)
    demo.add_argument("--json", action="store_true")
    demo.set_defaults(func=cmd_demo_e2e)

    rpc = sub.add_parser("verify-testnet-rpc", help="read-only testnet reachability check")
    rpc.add_argument("--endpoint", default=DEFAULT_TESTNET_ENDPOINT)
    rpc.add_argument("--timeout", type=float, default=8.0)
    rpc.add_argument("--json", action="store_true")
    rpc.set_defaults(func=cmd_verify_testnet_rpc)
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.WARNING,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    return int(args.func(args))


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())


__all__ = ["build_parser", "main"]
