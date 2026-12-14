"""AnimaRig miner: serves ``GET /health`` and signed ``POST /audit`` over HTTP.

Two interchangeable transports are provided:

* :func:`create_fastapi_app` -- FastAPI/uvicorn when those packages exist.
* :func:`start_stdlib_server` -- zero-dependency ``ThreadingHTTPServer`` used on
  Windows CI and by the local E2E demo.  It implements identical routes and
  raw-body verification semantics.

Both paths verify ``btauth/1`` headers against the exact raw request body
bytes before any JSON parsing.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import logging
import os
import threading
import time
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

from subnet.config import MAX_ASSET_BYTES, get_envelope
from subnet.protocol_v11 import (
    DEFAULT_MOCK_SECRET,
    AuthError,
    body_sha256_hex,
    make_mock_hotkey,
    sign_request,
    verify_request,
)
from subnet.schemas import AuditChallenge, MinerAssetResponse

logger = logging.getLogger(__name__)

DEFAULT_ASSET_SUFFIXES = (".glb", ".vrm", ".gltf")


def compute_commit_hash(asset_bytes: bytes, nonce: str, miner_hotkey: str) -> str:
    """Canonical AnimaRig L1 commit digest: sha256(asset | nonce | hotkey)."""

    return hashlib.sha256(
        asset_bytes + b"|" + nonce.encode("utf-8") + b"|" + miner_hotkey.encode("utf-8")
    ).hexdigest()


def _read_asset(asset_path: Path) -> bytes:
    data = asset_path.read_bytes()
    if not data:
        raise ValueError(f"asset {asset_path} is empty")
    if len(data) > MAX_ASSET_BYTES:
        raise ValueError(f"asset {asset_path} exceeds {MAX_ASSET_BYTES} byte cap")
    return data


@dataclass
class AssetBundle:
    """A locally held asset file plus its digest metadata."""

    asset_id: str
    path: Path
    data: bytes
    asset_sha256: str
    filename: str
    declared_envelope: str

    @classmethod
    def from_path(
        cls, asset_path: os.PathLike | str, declared_envelope: str = "vtuber_demo"
    ) -> "AssetBundle":
        path = Path(asset_path)
        if not path.is_file():
            raise FileNotFoundError(f"asset not found: {path}")
        suffix = path.suffix.lower()
        if suffix not in DEFAULT_ASSET_SUFFIXES:
            raise ValueError(
                f"unsupported asset extension {suffix!r}; expected {DEFAULT_ASSET_SUFFIXES}"
            )
        data = _read_asset(path)
        return cls(
            asset_id=path.stem,
            path=path,
            data=data,
            asset_sha256=body_sha256_hex(data),
            filename=path.name,
            declared_envelope=declared_envelope,
        )


def generate_reference_glb(
    out_path: os.PathLike | str,
    *,
    triangles: int = 12_000,
    bones: int = 64,
    blendshapes: int = 52,
    height_m: float = 1.62,
    extra_stats: Optional[Dict[str, float]] = None,
) -> Path:
    """Write a minimal, valid glTF 2.0 binary (GLB) structural test fixture.

    No geometry buffers are emitted; requested stats are stored under
    ``extras.animarig_stats`` so tooling can read them back.
    """

    stats = {
        "triangles": triangles,
        "bones": bones,
        "blendshapes": blendshapes,
        "height_m": height_m,
        "generator": "animarig-test-fixture",
    }
    if extra_stats:
        stats.update({str(k): float(v) for k, v in extra_stats.items()})
    gltf = {
        "asset": {"version": "2.0", "generator": "AnimaRig test fixture"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "Armature"}],
        "meshes": [],
        "extras": {"animarig_stats": stats},
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    total = 12 + 8 + len(json_bytes)
    header = b"glTF" + (2).to_bytes(4, "little") + total.to_bytes(4, "little")
    chunk = len(json_bytes).to_bytes(4, "little") + b"JSON" + json_bytes
    path = Path(out_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(header + chunk)
    return path


@dataclass
class AnimaRigMiner:
    """Miner service state: identity, asset bundle and commit-reveal clock."""

    hotkey: str = ""
    asset_path: Optional[Path] = None
    envelope_name: str = "vtuber_demo"
    mock_secret: str = DEFAULT_MOCK_SECRET
    mock_mode: bool = True
    commit_delay: float = 0.0
    commit_ts_override: Optional[float] = None
    validator_hotkey: str = ""
    bundle: Optional[AssetBundle] = field(default=None, repr=False)
    _nonce_cache: Dict[str, str] = field(default_factory=dict, repr=False)

    def __post_init__(self) -> None:
        if not self.hotkey:
            self.hotkey = make_mock_hotkey(0, salt="miner-default")
        if self.asset_path is not None:
            self.bundle = AssetBundle.from_path(
                self.asset_path, declared_envelope=self.envelope_name
            )

    # -- asset / commit ----------------------------------------------------

    def load_asset(
        self, asset_path: os.PathLike | str, envelope_name: Optional[str] = None
    ) -> AssetBundle:
        env = envelope_name or self.envelope_name
        get_envelope(env)
        self.envelope_name = env
        self.bundle = AssetBundle.from_path(asset_path, declared_envelope=env)
        self.asset_path = Path(asset_path)
        return self.bundle

    def select_asset(
        self, asset_dir: os.PathLike | str, preferred: Optional[str] = None
    ) -> AssetBundle:
        directory = Path(asset_dir)
        if not directory.is_dir():
            raise FileNotFoundError(f"asset dir not found: {directory}")
        candidates = sorted(
            p
            for p in directory.iterdir()
            if p.is_file() and p.suffix.lower() in DEFAULT_ASSET_SUFFIXES
        )
        if not candidates:
            raise FileNotFoundError(f"no .glb/.vrm assets found in {directory}")
        if preferred:
            for candidate in candidates:
                if candidate.name == preferred or candidate.stem == preferred:
                    return self.load_asset(candidate)
            raise FileNotFoundError(f"preferred asset {preferred!r} not found in {directory}")
        return self.load_asset(candidates[0])

    def _require_bundle(self) -> AssetBundle:
        if self.bundle is None:
            raise RuntimeError("miner has no asset loaded; call load_asset() or select_asset()")
        return self.bundle

    def commit_nonce(self, challenge: AuditChallenge) -> str:
        """Reuse the validator nonce when given, else a deterministic local one."""

        if challenge.nonce:
            self._nonce_cache[challenge.task_id] = challenge.nonce
            return challenge.nonce
        nonce = self._nonce_cache.get(challenge.task_id)
        if nonce is None:
            nonce = hashlib.sha256(
                f"{challenge.task_id}:{self.hotkey}".encode("utf-8")
            ).hexdigest()[:32]
            self._nonce_cache[challenge.task_id] = nonce
        return nonce

    def current_commit_ts(self) -> float:
        """Commit timestamp; a positive ``commit_delay`` means a *later* commit.

        This makes adversarial late-commit demos deterministic: an honest
        miner commits at t0, a plagiarist with ``commit_delay=2`` at t0+2.
        """

        if self.commit_ts_override is not None:
            return float(self.commit_ts_override)
        return time.time() + max(0.0, float(self.commit_delay))

    # -- handlers ----------------------------------------------------------

    def handle_health(self) -> Dict[str, Any]:
        bundle = self.bundle
        return {
            "status": "ok",
            "service": "animarig-miner",
            "hotkey": self.hotkey,
            "envelope": self.envelope_name,
            "mock_mode": bool(self.mock_mode),
            "asset_loaded": bundle is not None,
            "asset_sha256": bundle.asset_sha256 if bundle else "",
            "asset_filename": bundle.filename if bundle else "",
            "version": "btauth/1",
        }

    def build_response(self, challenge: AuditChallenge) -> MinerAssetResponse:
        bundle = self._require_bundle()
        nonce = self.commit_nonce(challenge)
        commit_hash = compute_commit_hash(bundle.data, nonce, self.hotkey)
        # The validator publishes one round-wide commit epoch in the
        # challenge's commit_deadline_ts slot.  Binding to it (instead of
        # per-request wall clock) makes genuinely equal-work miners tie in L1
        # commit order; a positive commit_delay still marks a late copy.
        baseline = challenge.commit_deadline_ts or time.time()
        return MinerAssetResponse(
            task_id=challenge.task_id,
            miner_hotkey=self.hotkey,
            asset_id=bundle.asset_id,
            filename=bundle.filename,
            nonce=nonce,
            commit_hash=commit_hash,
            commit_ts=baseline + max(0.0, float(self.commit_delay)),
            asset_sha256=bundle.asset_sha256,
            asset_b64=base64.b64encode(bundle.data).decode("ascii"),
            declared_envelope=challenge.envelope_name or self.envelope_name,
            claimed_metrics={
                "commit_delay_s": float(self.commit_delay),
                "asset_bytes": float(len(bundle.data)),
                "commit_baseline_ts": float(baseline),
            },
        )

    def handle_audit_raw(
        self,
        headers: Dict[str, str],
        raw_body_bytes: bytes,
        path: str = "/audit",
    ) -> Tuple[int, bytes]:
        """Verify the signed raw body, then answer with MinerAssetResponse JSON."""

        if raw_body_bytes and len(raw_body_bytes) > MAX_ASSET_BYTES:
            return self._error(413, "request body too large")
        try:
            identity = verify_request(
                headers,
                raw_body_bytes,
                method="POST",
                path=path,
                self_hotkey=self.hotkey,
                mock_mode=self.mock_mode,
                mock_secret=self.mock_secret,
            )
        except AuthError as exc:
            logger.warning("audit rejected hotkey=%s reason=%s", self.hotkey, exc)
            return self._error(403, str(exc))
        except Exception as exc:
            logger.warning("audit auth error hotkey=%s reason=%s", self.hotkey, exc)
            return self._error(403, f"authentication failed: {exc}")

        self.validator_hotkey = identity.hotkey_ss58
        try:
            payload = json.loads(raw_body_bytes.decode("utf-8") or "{}")
            challenge = AuditChallenge.model_validate(payload)
        except Exception as exc:
            return self._error(400, f"invalid AuditChallenge: {exc}")
        if not self.bundle:
            return self._error(503, "miner asset not loaded")
        try:
            response = self.build_response(challenge)
        except Exception as exc:
            logger.exception("failed to build miner response")
            return self._error(500, f"miner build failed: {exc}")
        return 200, response.model_dump_json().encode("utf-8")

    @staticmethod
    def _error(status: int, message: str) -> Tuple[int, bytes]:
        return status, json.dumps({"error": message, "status": status}).encode("utf-8")

    def sign_outbound(
        self,
        method: str,
        path: str,
        body_bytes: bytes,
        receiver_hotkey: str,
        wallet: Any = None,
    ) -> Dict[str, str]:
        return sign_request(
            method,
            path,
            body_bytes,
            sender_hotkey=self.hotkey,
            receiver_hotkey=receiver_hotkey,
            wallet=wallet,
            mock_secret=self.mock_secret,
        )


# ---------------------------------------------------------------------------
# FastAPI transport (lazy import)
# ---------------------------------------------------------------------------


def create_fastapi_app(miner: AnimaRigMiner, *, mock_mode: bool = True):
    """Build a FastAPI app exposing ``GET /health`` and ``POST /audit``."""

    try:
        from fastapi import FastAPI, Request
        from fastapi.responses import JSONResponse, Response
    except Exception as exc:  # pragma: no cover - optional dependency
        raise RuntimeError(
            "FastAPI is not installed; use start_stdlib_server() or install fastapi/uvicorn"
        ) from exc

    miner.mock_mode = mock_mode
    app = FastAPI(title="AnimaRig Miner", version="0.1.0")

    async def health():
        return JSONResponse(miner.handle_health())

    async def audit(request):
        raw_body = await request.body()
        status, body = miner.handle_audit_raw(
            dict(request.headers), raw_body, path=request.url.path
        )
        return Response(content=body, status_code=status, media_type="application/json")

    # ``from __future__ import annotations`` would store annotations as strings,
    # and FastAPI resolves those against module globals where these lazily
    # imported classes do not exist.  Bind real classes *before* registering.
    health.__annotations__ = {"return": JSONResponse}
    audit.__annotations__ = {"request": Request, "return": Response}
    app.get("/health")(health)
    app.post("/audit")(audit)
    return app


# ---------------------------------------------------------------------------
# Stdlib transport (zero dependencies)
# ---------------------------------------------------------------------------


class _MinerRequestHandler(BaseHTTPRequestHandler):
    server_version = "AnimaRigMiner/0.1.0"
    protocol_version = "HTTP/1.1"

    @property
    def anima_miner(self) -> AnimaRigMiner:
        return self.server.miner  # type: ignore[attr-defined]

    def _write(self, status: int, body: bytes, content_type: str = "application/json") -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?", 1)[0] == "/health":
            body = json.dumps(self.anima_miner.handle_health()).encode("utf-8")
            self._write(200, body)
            return
        self._write(404, json.dumps({"error": "not found", "status": 404}).encode("utf-8"))

    def do_POST(self) -> None:  # noqa: N802
        if self.path.split("?", 1)[0] != "/audit":
            self._write(404, json.dumps({"error": "not found", "status": 404}).encode("utf-8"))
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            self._write(400, json.dumps({"error": "bad Content-Length"}).encode("utf-8"))
            return
        if length > MAX_ASSET_BYTES:
            self._write(413, json.dumps({"error": "request body too large"}).encode("utf-8"))
            return
        raw_body = self.rfile.read(length) if length else b""
        status, body = self.anima_miner.handle_audit_raw(
            {str(k): str(v) for k, v in self.headers.items()}, raw_body, path="/audit"
        )
        self._write(status, body)

    def log_message(self, fmt: str, *args: Any) -> None:
        logger.debug("miner-http %s - %s", self.address_string(), fmt % args)


class MinerHTTPServer(ThreadingHTTPServer):
    """ThreadingHTTPServer carrying its miner instance and bound port."""

    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, addr: Tuple[str, int], miner: AnimaRigMiner) -> None:
        super().__init__(addr, _MinerRequestHandler)
        self.miner = miner
        self.thread: Optional[threading.Thread] = None

    def start(self) -> "MinerHTTPServer":
        self.thread = threading.Thread(
            target=self.serve_forever, name="animarig-miner", daemon=True
        )
        self.thread.start()
        return self

    def stop(self) -> None:
        self.shutdown()
        self.server_close()
        if self.thread is not None:
            self.thread.join(timeout=5.0)

    @property
    def bound_port(self) -> int:
        return int(self.server_address[1])


def start_stdlib_server(
    miner: AnimaRigMiner,
    host: str = "127.0.0.1",
    port: int = 0,
) -> MinerHTTPServer:
    """Start the dependency-free HTTP miner adapter (port 0 = ephemeral)."""

    server = MinerHTTPServer((host, int(port)), miner)
    return server.start()


def run_miner_server(
    miner: AnimaRigMiner,
    host: str = "127.0.0.1",
    port: int = 8091,
    *,
    mock_mode: bool = True,
) -> None:
    """Serve the miner with uvicorn/FastAPI when available, else stdlib."""

    try:
        import uvicorn  # noqa: F401

        app = create_fastapi_app(miner, mock_mode=mock_mode)
        uvicorn.run(app, host=host, port=int(port), log_level="info")
        return
    except Exception as exc:
        logger.info("uvicorn/FastAPI unavailable (%s); falling back to stdlib HTTP", exc)
    miner.mock_mode = mock_mode
    server = start_stdlib_server(miner, host, port)
    logger.info("stdlib miner listening on http://%s:%d", host, server.bound_port)
    try:
        while True:
            time.sleep(1.0)
    except KeyboardInterrupt:
        logger.info("shutting down miner")
    finally:
        server.stop()


def _build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run an AnimaRig Bittensor v11 HTTP miner")
    parser.add_argument("--netuid", type=int, default=1)
    parser.add_argument("--network", default="test")
    parser.add_argument("--chain-endpoint", default="wss://test.finney.opentensor.ai:443")
    parser.add_argument("--wallet.name", dest="wallet_name", default="animarig")
    parser.add_argument("--wallet.hotkey", dest="wallet_hotkey", default="default")
    parser.add_argument("--axon.ip", dest="axon_ip", default="127.0.0.1")
    parser.add_argument("--axon.port", dest="axon_port", type=int, default=8091)
    parser.add_argument("--asset-path", default=None)
    parser.add_argument("--asset-dir", default=None)
    parser.add_argument("--commit-delay", type=float, default=0.0)
    parser.add_argument("--envelope", default="vtuber_demo")
    parser.add_argument("--hotkey", default=None)
    parser.add_argument("--mock-chain", action="store_true")
    return parser


def main(argv: Optional[list] = None) -> int:  # pragma: no cover - manual entry
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    args = _build_arg_parser().parse_args(argv)
    miner = AnimaRigMiner(
        hotkey=args.hotkey or make_mock_hotkey(0, salt="miner"),
        envelope_name=args.envelope,
        commit_delay=args.commit_delay,
        mock_mode=True,
    )
    if args.asset_path:
        miner.load_asset(args.asset_path, args.envelope)
    elif args.asset_dir:
        miner.select_asset(args.asset_dir)
    run_miner_server(miner, args.axon_ip, args.axon_port, mock_mode=True)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
