"""Read-only AnimaRig L0–L2 audits. Run with python -m subnet.b2b_api."""

import argparse
import base64
import hashlib
import json
import struct
import time
from pathlib import Path
from typing import Literal

from subnet.audit import AuditEngine, compute_commit_hash
from subnet.config import DEFAULT_SUBTENSOR_NETWORK, TASK_ENVELOPES
from subnet.schemas import AuditResult, MinerAssetResponse

ROOT = Path(__file__).resolve().parents[1]
NETUID = 736
VERSION = "0.1.0"
SERVICE = "animarig-b2b-audit-api"
L2_MODE = "static_geometry_proxy"
DEFAULT_ENVELOPE = "vtuber_demo"
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64 * 1024
Fixture = Literal["honest_rig", "clipping_lazy", "plagiarist_clone", "invalid_schema"]


class AuditReport(AuditResult):
    netuid: int
    asset_sha256: str
    report_sha256: str
    elapsed_ms: float
    l2_mode: str
    l1_context: str


def _read_snapshot(path: Path) -> dict:
    try:
        data = json.loads(path.read_bytes())
    except (OSError, ValueError):
        return {}
    if not isinstance(data, dict) or data.get("netuid") != NETUID:
        return {}
    return data


def _latest_weights(directory: Path, validator_uid: int) -> dict | None:
    try:
        paths = sorted(directory.glob("*.json"), key=lambda path: path.stat().st_mtime_ns, reverse=True)
    except OSError:
        return None
    for path in paths:
        snapshot = _read_snapshot(path)
        if snapshot.get("chain_mode") != "testnet":
            continue
        fields = ("epoch", "timestamp", "uids", "weights", "scores", "tx_block_hash", "chain_mode")
        return {"validator_uid": validator_uid, **{key: snapshot.get(key) for key in fields}}
    return None


def _status(root: Path) -> dict:
    logs = root / "logs"
    snapshots = (
        _read_snapshot(root / "docs" / "evidence" / "metagraph_netuid_736.json"),
        _read_snapshot(logs / "metagraph_736.json"),
        _read_snapshot(logs / "metagraph_live_736.json"),
    )
    graph = max(snapshots, key=lambda snapshot: snapshot.get("block", 0))
    graph_fields = (
        "netuid", "name", "block", "tempo", "num_uids", "validator_permit", "last_update",
        "weights_rate_limit", "commit_reveal_weights_enabled",
    )
    validators = [
        entry for entry in (_latest_weights(logs / "weights", 0), _latest_weights(logs / "weights_uid1", 1))
        if entry is not None
    ]
    return {
        "service": SERVICE,
        "version": VERSION,
        "network": DEFAULT_SUBTENSOR_NETWORK,
        "netuid": NETUID,
        "metagraph": {key: graph.get(key) for key in graph_fields} if graph else None,
        "latest_weights": validators[0] if validators and validators[0]["validator_uid"] == 0 else None,
        "validator_snapshots": validators,
        "envelopes": list(TASK_ENVELOPES),
        "max_upload_bytes": MAX_UPLOAD_BYTES,
        "l2_mode": L2_MODE,
        "pricing_status": "pilot_estimates_no_billing",
        "pricing_tiers": {
            "standard": {"cny_per_asset": 39},
            "rush": {"cny_per_asset": 79},
            "subscription": {"cny_per_month": 299, "included_assets": 10, "cny_per_extra_asset": 29},
        },
    }


def _submission(data: bytes, envelope: str, commit_ts: float) -> MinerAssetResponse:
    digest = hashlib.sha256(data).hexdigest()
    return MinerAssetResponse(
        task_id=SERVICE,
        miner_hotkey="local",
        asset_id=digest,
        filename="asset.glb",
        nonce="local",
        commit_hash=compute_commit_hash(data, "local", "local"),
        commit_ts=commit_ts,
        asset_sha256=digest,
        asset_b64=base64.b64encode(data).decode("ascii"),
        declared_envelope=envelope,
    )


def audit_bytes(data: bytes, envelope: str = DEFAULT_ENVELOPE, *, earlier_peer: bytes | None = None) -> AuditReport:
    """Hash the canonical report without timing or the digest itself, not a server path."""
    started = time.perf_counter()
    if envelope not in TASK_ENVELOPES:
        raise ValueError("unknown task envelope")
    if not data or len(data) > MAX_UPLOAD_BYTES:
        raise ValueError("expected a nonempty GLB or VRM of at most 25 MiB")
    submission = _submission(data, envelope, 1.0)
    batch = [(0, submission)]
    if earlier_peer is not None:
        batch.append((1, _submission(earlier_peer, envelope, 0.0)))
    results, _, _ = AuditEngine().audit_batch(SERVICE, envelope, batch)
    result = results[0]
    report = {
        **result.model_dump(mode="json"),
        "netuid": NETUID,
        "asset_sha256": submission.asset_sha256,
        "l2_mode": result.l2.l2_mode,
        "l1_context": "earlier_honest_peer" if earlier_peer is not None else "single_asset",
    }
    canonical = json.dumps(report, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return AuditReport(
        **report,
        elapsed_ms=round((time.perf_counter() - started) * 1000, 3),
        report_sha256=hashlib.sha256(canonical.encode()).hexdigest(),
    )


def create_b2b_app(*, root: Path = ROOT):
    """Create the public API without importing FastAPI or starting a server at module import."""
    from fastapi import APIRouter, FastAPI, File, Form, HTTPException, Request, UploadFile
    from fastapi.exceptions import RequestValidationError
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.routing import APIRoute
    from starlette.formparsers import MultiPartParser

    root = Path(root)
    assets = root / "subnet" / "test_assets"
    app = FastAPI(
        title="AnimaRig · Continuous Rig Audit",
        version=VERSION,
        description=(
            "Run a CC0 sample or upload a GLB/VRM (25 MiB maximum, in memory only). "
            "L0 schema and budgets, L1 fingerprint, L2 static geometry proxy, not Unity physics. "
            "Scores use default semantic and aesthetic priors; audits do not submit chain transactions."
        ),
    )
    app.add_middleware(
        CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST"], allow_headers=["*"]
    )

    @app.get("/")
    def service_card():
        return {
            "service": SERVICE, "docs": "/docs", "health": "/health", "status": "/api/v1/status",
            "audit": "/api/v1/audit", "sample": "/api/v1/sample-audit/honest_rig",
        }

    @app.get("/health")
    def health():
        return {
            "status": "ok", "service": SERVICE, "netuid": NETUID,
            "network": DEFAULT_SUBTENSOR_NETWORK, "version": VERSION,
        }

    @app.get("/api/v1/status")
    def status():
        """Latest local Testnet evidence, including each validator's own weight snapshot."""
        return _status(root)

    @app.get("/api/v1/sample-audit/{fixture_name}")
    def sample_audit(fixture_name: Fixture, envelope: str = DEFAULT_ENVELOPE) -> AuditReport:
        """Audit a CC0 fixture now. The late clone is compared against an earlier honest peer."""
        if envelope not in TASK_ENVELOPES:
            raise HTTPException(400, "Unknown task envelope")
        try:
            data = (assets / f"{fixture_name}.glb").read_bytes()
            peer = (assets / "honest_rig.glb").read_bytes() if fixture_name == "plagiarist_clone" else None
        except OSError as exc:
            raise HTTPException(503, "Sample asset unavailable") from exc
        return audit_bytes(data, envelope, earlier_peer=peer)

    class MemoryParser(MultiPartParser):
        """The bounded stream stops before either Starlette spool threshold can roll to disk."""
        spool_max_size = max_file_size = MAX_REQUEST_BYTES
        complete = False

        def on_end(self):
            self.complete = True

    class UploadRequest(Request):
        async def bounded_stream(self):
            total = 0
            async for chunk in self.stream():
                total += len(chunk)
                if total > MAX_REQUEST_BYTES:
                    raise HTTPException(413, "Upload exceeds 25 MiB")
                yield chunk

        async def _get_form(self, **limits):
            if self._form is None:
                if int(self.headers.get("content-length", 0)) > MAX_REQUEST_BYTES:
                    raise HTTPException(413, "Upload exceeds 25 MiB")
                if self.headers.get("content-type", "").split(";")[0].strip().lower() != "multipart/form-data":
                    raise HTTPException(400, "Expected multipart/form-data")
                parser = MemoryParser(self.headers, self.bounded_stream(), max_files=1, max_fields=1)
                self._form = await parser.parse()
                if not parser.complete:
                    await self._form.close()
                    raise HTTPException(400, "Incomplete multipart body")
            return self._form

    class UploadRoute(APIRoute):
        def get_route_handler(self):
            handler = super().get_route_handler()

            async def handle(request: Request):
                try:
                    return await handler(UploadRequest(request.scope, request.receive))
                except RequestValidationError as exc:
                    raise HTTPException(400, "Expected a file and optional envelope") from exc

            return handle

    uploads = APIRouter(route_class=UploadRoute)

    @uploads.post("/api/v1/audit", responses={400: {"description": "Invalid upload"}, 413: {"description": "Over 25 MiB"}})
    def audit(
        request: Request,
        file: UploadFile = File(...),
        envelope: str = Form(DEFAULT_ENVELOPE),
    ) -> AuditReport:
        """Audit one file. Query envelope overrides form envelope. File names are not retained."""
        envelope = request.query_params.get("envelope", envelope)
        if envelope not in TASK_ENVELOPES:
            raise HTTPException(400, "Unknown task envelope")
        if not file.filename or not file.filename.lower().endswith((".glb", ".vrm")):
            raise HTTPException(400, "Expected a .glb or .vrm file")
        if file.size is not None and file.size > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Upload exceeds 25 MiB")
        data = file.file.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Upload exceeds 25 MiB")
        try:
            report = audit_bytes(data, envelope)
        except (ValueError, TypeError, LookupError, ArithmeticError, AttributeError, RecursionError, struct.error) as exc:
            raise HTTPException(400, "Invalid GLB/VRM payload") from exc
        if not report.l0.buffer_closed:
            raise HTTPException(400, "Invalid GLB/VRM container or buffers")
        return report

    app.include_router(uploads)
    return app


if __name__ == "__main__":
    import uvicorn

    parser = argparse.ArgumentParser(description="AnimaRig continuous rig audit API")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", default=8090, type=int)
    args = parser.parse_args()
    uvicorn.run(create_b2b_app(), host=args.host, port=args.port, limit_concurrency=8)
