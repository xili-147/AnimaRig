"""AnimaRig validator: signed HTTP audit fan-out + v11 SetWeights publication.

The validator:

1. discovers miner HTTP endpoints through :class:`ChainBridge` (metagraph on
   Testnet, explicit ``--miners`` entries locally),
2. challenges each miner with a signed ``POST /audit`` carrying the exact raw
   JSON bytes,
3. hands ``(uid, MinerAssetResponse)`` pairs to ``AuditEngine.audit_batch``
   (or an injected auditor),
4. normalises the returned score vector and publishes it with
   ``ChainBridge.set_weights``, writing a :class:`WeightSnapshot` JSON log.

If ``subnet.audit.pipeline`` is not available yet, a deterministic structural
fallback auditor keeps the transport demo and CI functional.  Injected
auditors always win over both.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import logging
import math
import secrets
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import httpx

from sim.mechanism_sim import (
    BETA,
    BOND_SUB,
    RHO_MAX,
    THETA_TWIST_MAX,
    U_ORPHAN_MAX,
    power_law_emission,
    sybil_multiplier,
    tech_quality,
)
from subnet.config import (
    DEFAULT_TESTNET_ENDPOINT,
    DEFAULT_VALIDATOR_TIMEOUT_S,
    MAX_ASSET_BYTES,
    get_envelope,
)
from subnet.miner import compute_commit_hash
from subnet.protocol_v11 import (
    DEFAULT_MOCK_SECRET,
    ChainBridge,
    MinerEndpoint,
    make_mock_hotkey,
    normalize_weights,
    parse_miners_argument,
    sign_request,
)
from subnet.schemas import (
    AuditChallenge,
    AuditResult,
    L0Report,
    L1Report,
    L2Report,
    MinerAssetResponse,
    WeightSnapshot,
)

logger = logging.getLogger(__name__)

DEFAULT_QUERY_SEMANTIC = 0.78
DEFAULT_QUERY_AESTHETIC = 0.50


def _decode_glb_json(asset_bytes: bytes) -> Optional[Dict[str, Any]]:
    """Return the JSON chunk of a GLB container, or None if structurally invalid."""

    if len(asset_bytes) < 20 or asset_bytes[:4] != b"glTF":
        return None
    version, total = int.from_bytes(asset_bytes[4:8], "little"), int.from_bytes(asset_bytes[8:12], "little")
    if version != 2 or total > len(asset_bytes):
        return None
    offset = 12
    while offset + 8 <= len(asset_bytes):
        chunk_len = int.from_bytes(asset_bytes[offset : offset + 4], "little")
        chunk_type = asset_bytes[offset + 4 : offset + 8]
        start, end = offset + 8, offset + 8 + chunk_len
        if end > len(asset_bytes):
            return None
        if chunk_type == b"JSON":
            try:
                payload = json.loads(asset_bytes[start:end].decode("utf-8"))
            except Exception:
                return None
            return payload if isinstance(payload, dict) else None
        offset = end
    return None


def _stats_from_gltf(doc: Dict[str, Any]) -> Dict[str, float]:
    extras = doc.get("extras") if isinstance(doc.get("extras"), dict) else {}
    stats = extras.get("animarig_stats") if isinstance(extras.get("animarig_stats"), dict) else {}
    out: Dict[str, float] = {}
    for key, value in stats.items():
        try:
            out[str(key)] = float(value)
        except (TypeError, ValueError):
            continue
    return out


def _weight_sum_orphan_ratio(asset_bytes: bytes) -> Optional[float]:
    """Fraction of skinned vertices whose WEIGHTS_0 row is not normalised.

    Mirrors the production L2 ``u_orphan`` metric using the real GLB loader
    when it is importable.  Returns ``None`` when no numeric check is
    possible, so callers keep the declared/extras value instead.
    """

    try:
        import numpy as np

        from subnet.audit.l0_loader import parse_glb_bytes
    except Exception:
        return None
    try:
        parsed = parse_glb_bytes(asset_bytes)
    except Exception:
        return None
    total = 0
    orphan = 0
    for prim in parsed.primitives:
        weights = getattr(prim, "weights", None)
        if weights is None or weights.size == 0:
            continue
        sums = weights.sum(axis=1)
        bad = (sums < 1e-6) | (np.abs(sums - 1.0) > 1e-2)
        total += int(weights.shape[0])
        orphan += int(bad.sum())
    if total == 0:
        return None
    return float(orphan / total)


def measure_gltf_structure(doc: Dict[str, Any]) -> Dict[str, float]:
    """Measure topology/rig/skin counts directly from a glTF JSON document.

    Only the JSON chunk is inspected -- no buffer decoding -- so this is cheap
    even for 25 MB showcase exports.  Accessor ``count`` plus POSITION
    ``min``/``max`` bounds yield triangles, vertices, height, bones and
    blendshape counts without trusting miner-declared metadata.
    """

    accessors = doc.get("accessors") or []
    meshes = doc.get("meshes") or []
    triangles = 0.0
    vertices = 0.0
    primitives = 0.0
    blendshapes = 0.0
    y_min: Optional[float] = None
    y_max: Optional[float] = None

    def _acc_count(index: Any) -> int:
        try:
            return int(accessors[int(index)].get("count", 0) or 0)
        except (TypeError, ValueError, IndexError):
            return 0

    for mesh in meshes:
        for prim in mesh.get("primitives") or []:
            primitives += 1
            attrs = prim.get("attributes") or {}
            pos_count = _acc_count(attrs.get("POSITION")) if "POSITION" in attrs else 0
            vertices += pos_count
            if "indices" in prim:
                triangles += _acc_count(prim["indices"]) / 3.0
            else:
                triangles += pos_count / 3.0
            targets = prim.get("targets") or []
            blendshapes = max(blendshapes, float(len(targets)))
            if "POSITION" in attrs:
                try:
                    acc = accessors[int(attrs["POSITION"])]
                except (TypeError, ValueError, IndexError):
                    acc = {}
                lo, hi = acc.get("min"), acc.get("max")
                if isinstance(lo, list) and isinstance(hi, list) and len(lo) >= 2 and len(hi) >= 2:
                    try:
                        y_min = float(lo[1]) if y_min is None else min(y_min, float(lo[1]))
                        y_max = float(hi[1]) if y_max is None else max(y_max, float(hi[1]))
                    except (TypeError, ValueError):
                        pass

    skins = doc.get("skins") or []
    bones = 0
    for skin in skins:
        bones = max(bones, len(skin.get("joints") or []))

    return {
        "triangles": float(int(round(triangles))),
        "triangle_count": float(int(round(triangles))),
        "vertices": vertices,
        "vertex_count": vertices,
        "primitives": primitives,
        "draw_calls": primitives,
        "bones": float(bones),
        "bone_count": float(bones),
        "blendshapes": blendshapes,
        "blendshape_count": blendshapes,
        "materials": float(len(doc.get("materials") or [])),
        "textures": float(len(doc.get("textures") or [])),
        "height_m": float((y_max - y_min)) if (y_min is not None and y_max is not None) else 0.0,
    }


def _report_reasons(prefix: str, reasons: Sequence[str]) -> List[str]:
    return [f"{prefix}:{reason}" for reason in reasons]


@dataclass
class StructuralFallbackAuditor:
    """Deterministic CPU-only auditor used when ``subnet.audit`` is absent.

    When the production ``AuditEngine`` is importable this class delegates to
    it, so call sites that explicitly ask for the fallback still receive real
    L0/L1/L2 verdicts on real CC0 rigs.  Without the engine it validates the
    GLB container, commit digest, commit ordering, envelope stats, and a
    WEIGHTS_0 normalisation check on skinned primitives.
    """

    def __post_init__(self) -> None:
        self._delegate: Any = None
        try:
            from subnet.audit.pipeline import AuditEngine  # type: ignore

            self._delegate = AuditEngine()
        except Exception:  # engine genuinely absent
            self._delegate = None

    def audit_batch(
        self,
        task_id: str,
        envelope_name: str,
        submissions: Sequence[Tuple[int, MinerAssetResponse]],
    ) -> Tuple[List[AuditResult], List[int], List[float]]:
        if self._delegate is not None:
            return self._delegate.audit_batch(task_id, envelope_name, submissions)
        envelope = get_envelope(envelope_name)
        decoded: Dict[int, Dict[str, Any]] = {}
        for uid, response in submissions:
            decoded[uid] = {"response": response}

        # Commit-order duplicate detection across the cohort.
        by_sha: Dict[str, List[Tuple[int, MinerAssetResponse]]] = {}
        for uid, response in submissions:
            by_sha.setdefault(response.asset_sha256, []).append((uid, response))
        late_uids: Dict[int, int] = {}
        cluster_of: Dict[int, int] = {}
        for group in by_sha.values():
            ordered = sorted(group, key=lambda item: item[1].commit_ts)
            earliest_ts = ordered[0][1].commit_ts
            tied = [uid for uid, resp in ordered if math.isclose(resp.commit_ts, earliest_ts, abs_tol=1e-3)]
            for uid, _ in ordered:
                cluster_of[uid] = len(tied)
            for uid, resp in ordered:
                if not math.isclose(resp.commit_ts, earliest_ts, abs_tol=1e-3):
                    late_uids[uid] = ordered[0][0]

        audits: List[AuditResult] = []
        uids: List[int] = []
        scores: List[float] = []
        for uid, response in submissions:
            audits.append(
                self._audit_one(
                    task_id, envelope_name, envelope, uid, response, late_uids, cluster_of
                )
            )
            uids.append(uid)
            scores.append(audits[-1].final_score)
        weights = power_law_emission(scores, pool=1.0, beta=BETA)
        return audits, uids, weights

    def _audit_one(
        self,
        task_id: str,
        envelope_name: str,
        envelope: Any,
        uid: int,
        response: MinerAssetResponse,
        late_uids: Dict[int, int],
        cluster_of: Dict[int, int],
    ) -> AuditResult:
        l0_reasons: List[str] = []
        try:
            asset_bytes = base64.b64decode(response.asset_b64, validate=True)
        except Exception:
            asset_bytes = b""
            l0_reasons.append("invalid_base64")
        doc = _decode_glb_json(asset_bytes) if asset_bytes else None
        buffer_closed = doc is not None and len(asset_bytes) >= 20
        if doc is None:
            l0_reasons.append("invalid_glb_container")
        stats = measure_gltf_structure(doc) if doc else {}
        stats.update(_stats_from_gltf(doc) if doc else {})  # fixture extras win
        triangle_count = int(stats.get("triangles", stats.get("triangle_count", 0)))
        bone_count = int(stats.get("bones", stats.get("bone_count", 0)))
        blendshape_count = int(stats.get("blendshapes", stats.get("blendshape_count", 0)))
        height_m = float(stats.get("height_m", 0.0))
        # Envelope gates apply to every asset with measurable structure; a
        # rigless export (no skin) or an empty mesh fails L0 outright.
        if doc is not None:
            if triangle_count <= 0:
                l0_reasons.append("no_geometry")
            if bone_count <= 0:
                l0_reasons.append("no_skin_rig")
            if triangle_count > envelope.max_triangles:
                l0_reasons.append("envelope_triangles")
            if bone_count < envelope.min_bones:
                l0_reasons.append("envelope_bones")
            if blendshape_count < envelope.min_blendshapes:
                l0_reasons.append("envelope_blendshapes")
            if height_m and not (envelope.min_height_m <= height_m <= envelope.max_height_m):
                l0_reasons.append("envelope_height")
        l0_pass = doc is not None and response.declared_envelope in (envelope_name, "")
        if l0_reasons:
            l0_pass = False

        l1_reasons: List[str] = []
        expected_digest = hashlib.sha256(asset_bytes).hexdigest()
        digest_ok = expected_digest == response.asset_sha256
        recommit = compute_commit_hash(asset_bytes, response.nonce, response.miner_hotkey)
        commit_ok = recommit == response.commit_hash
        if not digest_ok:
            l1_reasons.append("asset_sha256_mismatch")
        if not commit_ok:
            l1_reasons.append("commit_hash_mismatch")
        late_copy = uid in late_uids
        if late_copy:
            l1_reasons.append(f"late_copy_of_uid_{late_uids[uid]}")
        cluster_size = cluster_of.get(uid, 1)
        phi = sybil_multiplier(cluster_size)
        l1_pass = digest_ok and commit_ok and not late_copy

        l2_reasons: List[str] = []
        rho_clip = float(stats.get("rho_clip", 0.0))
        theta_twist = float(stats.get("theta_twist", 0.0))
        measured_orphan = _weight_sum_orphan_ratio(asset_bytes) if asset_bytes else None
        u_orphan = (
            measured_orphan
            if measured_orphan is not None
            else float(stats.get("u_orphan", 0.0))
        )
        vram_mb = float(stats.get("vram_mb", 0.0))
        if rho_clip > RHO_MAX:
            l2_reasons.append("rho_clip")
        if theta_twist > THETA_TWIST_MAX:
            l2_reasons.append("theta_twist")
        if u_orphan > U_ORPHAN_MAX:
            l2_reasons.append("u_orphan")
        if vram_mb > envelope.max_vram_mb:
            l2_reasons.append("vram")
        if triangle_count > envelope.max_triangles:
            l2_reasons.append("triangles")
        l2_pass = not l2_reasons

        g_all = 1 if (l0_pass and l1_pass and l2_pass) else 0
        q_tech = (
            tech_quality(rho_clip, triangle_count, 1.0, 2) if (l0_pass and l2_pass) else 0.0
        )
        q_sem = DEFAULT_QUERY_SEMANTIC if l0_pass else 0.0
        q_aes = DEFAULT_QUERY_AESTHETIC if g_all else 0.0
        final = g_all * phi * (0.45 * q_tech + 0.25 * q_sem + 0.30 * q_aes)
        verdict = "PASS"
        if not l0_pass:
            verdict = "FAIL_L0"
        elif not l1_pass:
            verdict = "FAIL_L1"
        elif not l2_pass:
            verdict = "FAIL_L2"
        reasons = (
            _report_reasons("L0", l0_reasons)
            + _report_reasons("L1", l1_reasons)
            + _report_reasons("L2", l2_reasons)
        )
        return AuditResult(
            task_id=task_id,
            miner_uid=uid,
            miner_hotkey=response.miner_hotkey,
            asset_id=response.asset_id,
            envelope_name=response.declared_envelope or envelope_name,
            l0=L0Report(
                passed=l0_pass,
                byte_size=len(asset_bytes),
                buffer_closed=buffer_closed,
                height_m=height_m,
                triangle_count=triangle_count,
                bone_count=bone_count,
                blendshape_count=blendshape_count,
                reasons=l0_reasons,
            ),
            l1=L1Report(
                passed=l1_pass,
                commit_verified=commit_ok,
                asset_sha256=response.asset_sha256,
                mesh_spectral_hash=hashlib.sha256(b"mesh:" + response.asset_sha256.encode()).hexdigest(),
                skeleton_hash=hashlib.sha256(b"skel:" + str(bone_count).encode()).hexdigest(),
                material_hash=hashlib.sha256(b"mat:" + str(blendshape_count).encode()).hexdigest(),
                late_copy_rejected=late_copy,
                cluster_size=cluster_size,
                sybil_multiplier=phi,
                reasons=l1_reasons,
            ),
            l2=L2Report(
                passed=l2_pass,
                rho_clip=rho_clip,
                theta_twist=theta_twist,
                u_orphan=u_orphan,
                triangle_count=triangle_count,
                vram_mb=vram_mb,
                q_tech=q_tech,
                reasons=l2_reasons,
            ),
            g_all=g_all,
            q_tech=q_tech,
            q_sem=q_sem,
            q_aes=q_aes,
            sybil_phi=phi,
            final_score=final,
            bond_forfeited=BOND_SUB if g_all == 0 else 0.0,
            verdict=verdict,
            reasons=reasons,
        )


def build_default_auditor() -> Any:
    """Return the real AuditEngine when available, else the structural fallback."""

    try:
        from subnet.audit.pipeline import AuditEngine  # type: ignore

        return AuditEngine()
    except Exception as exc:
        logger.info("subnet.audit.pipeline unavailable (%s); using StructuralFallbackAuditor", exc)
        return StructuralFallbackAuditor()


@dataclass
class QueryOutcome:
    """Result of one signed audit round trip (success or classified failure)."""

    uid: int
    endpoint: MinerEndpoint
    response: Optional[MinerAssetResponse] = None
    error: str = ""
    http_status: int = 0
    latency_ms: float = 0.0

    @property
    def ok(self) -> bool:
        return self.response is not None


@dataclass
class AnimaRigValidator:
    """Validator loop: signed HTTP challenges -> audit -> SetWeights snapshot."""

    netuid: int = 1
    network: str = "test"
    chain_endpoint: str = DEFAULT_TESTNET_ENDPOINT
    envelope_name: str = "vtuber_demo"
    mock_chain: bool = True
    mock_secret: str = DEFAULT_MOCK_SECRET
    hotkey: str = ""
    wallet: Any = None
    timeout_s: float = DEFAULT_VALIDATOR_TIMEOUT_S
    output_dir: Optional[Path] = None
    bridge: Optional[ChainBridge] = None
    auditor: Any = None
    task_nonce: Optional[str] = None
    commit_deadline_s: float = 0.0
    reveal_deadline_s: float = 0.0
    _round_index: int = field(default=0, init=False)

    def __post_init__(self) -> None:
        if not self.hotkey:
            self.hotkey = make_mock_hotkey(0, salt="validator")
        if self.output_dir is not None:
            self.output_dir = Path(self.output_dir)
        if self.bridge is None:
            self.bridge = ChainBridge(
                netuid=self.netuid,
                network=self.network,
                chain_endpoint=self.chain_endpoint,
                mock_mode=self.mock_chain,
                wallet=self.wallet,
            )

    # -- discovery ---------------------------------------------------------

    def discover_miners(
        self,
        fallback: Optional[Dict[int, Tuple[str, str]]] = None,
    ) -> List[MinerEndpoint]:
        assert self.bridge is not None
        return self.bridge.discover_miners(self.netuid, fallback_endpoints=fallback)

    # -- challenges --------------------------------------------------------

    def new_task_id(self) -> str:
        token = self.task_nonce or secrets.token_hex(8)
        return f"animarig-{self.envelope_name}-{int(time.time())}-{token}"

    def build_challenge(
        self,
        task_id: str,
        envelope_name: Optional[str] = None,
        nonce: Optional[str] = None,
    ) -> AuditChallenge:
        now = time.time()
        return AuditChallenge(
            task_id=task_id,
            envelope_name=envelope_name or self.envelope_name,
            nonce=self.task_nonce if nonce is None else nonce,
            # Shared round commit epoch: miners with delay 0 tie exactly here,
            # so L1 sees simultaneous commits rather than wall-clock races.
            commit_deadline_ts=now,
            reveal_deadline_ts=now + self.reveal_deadline_s,
            validator_hotkey=self.hotkey,
        )

    def _signed_headers(self, path: str, body_bytes: bytes, receiver_hotkey: str) -> Dict[str, str]:
        return sign_request(
            "POST",
            path,
            body_bytes,
            sender_hotkey=self.hotkey,
            receiver_hotkey=receiver_hotkey,
            wallet=self.wallet,
            mock_secret=self.mock_secret,
        )

    # -- HTTP fan-out ------------------------------------------------------

    def challenge_miner(
        self,
        client: httpx.Client,
        endpoint: MinerEndpoint,
        body_bytes: Optional[bytes] = None,
    ) -> QueryOutcome:
        if body_bytes is None:
            body_bytes = self.build_challenge(self.new_task_id()).model_dump_json().encode("utf-8")
        headers = self._signed_headers("/audit", body_bytes, endpoint.hotkey)
        headers.setdefault("Content-Type", "application/json")
        start = time.perf_counter()
        try:
            resp = client.post(
                endpoint.audit_url,
                content=body_bytes,
                headers=headers,
                timeout=self.timeout_s,
            )
        except Exception as exc:
            logger.warning("miner uid=%d hotkey=%s unreachable: %s", endpoint.uid, endpoint.hotkey, exc)
            return QueryOutcome(uid=endpoint.uid, endpoint=endpoint, error=f"transport:{exc}")
        latency_ms = (time.perf_counter() - start) * 1000.0
        if resp.status_code != 200:
            return QueryOutcome(
                uid=endpoint.uid,
                endpoint=endpoint,
                error=f"http_{resp.status_code}:{resp.text[:200]}",
                http_status=resp.status_code,
                latency_ms=latency_ms,
            )
        if len(resp.content) > MAX_ASSET_BYTES:
            return QueryOutcome(
                uid=endpoint.uid,
                endpoint=endpoint,
                error="response_too_large",
                http_status=resp.status_code,
                latency_ms=latency_ms,
            )
        try:
            payload = resp.json()
            response = MinerAssetResponse.model_validate(payload)
        except Exception as exc:
            return QueryOutcome(
                uid=endpoint.uid,
                endpoint=endpoint,
                error=f"invalid_response:{exc}",
                http_status=resp.status_code,
                latency_ms=latency_ms,
            )
        return QueryOutcome(
            uid=endpoint.uid,
            endpoint=endpoint,
            response=response,
            http_status=resp.status_code,
            latency_ms=latency_ms,
        )

    def run_audit_round(self, endpoints: Sequence[MinerEndpoint]) -> Dict[str, Any]:
        assert self.bridge is not None
        self._round_index += 1
        task_id = self.new_task_id()
        nonce = self.task_nonce or secrets.token_hex(8)
        challenge = self.build_challenge(task_id, nonce=nonce)
        body_bytes = challenge.model_dump_json().encode("utf-8")
        outcomes: List[QueryOutcome] = []
        with httpx.Client(follow_redirects=True) as client:
            for endpoint in endpoints:
                outcomes.append(self.challenge_miner(client, endpoint, body_bytes=body_bytes))

        healthy = [(o.uid, o.response) for o in outcomes if o.ok]
        failed = [o for o in outcomes if not o.ok]
        audits: List[AuditResult] = []
        weights: List[float] = []
        uids: List[int] = []
        auditor_mode = "none"
        if healthy:
            auditor = self.auditor or build_default_auditor()
            auditor_mode = type(auditor).__name__
            try:
                audits, uids, raw_weights = auditor.audit_batch(
                    task_id, self.envelope_name, healthy
                )
            except Exception as exc:
                if isinstance(auditor, StructuralFallbackAuditor):
                    raise
                logger.warning(
                    "auditor %s failed (%s); using StructuralFallbackAuditor",
                    auditor_mode,
                    exc,
                )
                auditor_mode = StructuralFallbackAuditor.__name__ + " fallback"
                audits, uids, raw_weights = StructuralFallbackAuditor().audit_batch(
                    task_id, self.envelope_name, healthy
                )
            # The engine may drop unusable submissions; still emit an explicit
            # zero for every responding UID so SetWeights covers the cohort.
            audited = set(uids)
            for uid, _response in healthy:
                if uid not in audited:
                    uids.append(uid)
                    raw_weights.append(0.0)
            weights = normalize_weights(raw_weights)
        # Failed miners keep an explicit zero so the vector covers the cohort.
        for outcome in failed:
            uids.append(outcome.uid)
            weights.append(0.0)

        if uids:
            weights = normalize_weights(weights)
        chain_result = self.bridge.set_weights(self.netuid, uids, weights, wallet=self.wallet)

        scores = {audit.miner_uid: audit.final_score for audit in audits}
        snapshot = WeightSnapshot(
            netuid=self.netuid,
            epoch=self._round_index,
            task_id=task_id,
            uids=uids,
            weights=weights,
            scores=scores,
            audits=audits,
            chain_mode="mock" if self.bridge.is_mock else "testnet",
            tx_block_hash=(
                chain_result.get("tx", {}).get("block_hash")
                if isinstance(chain_result.get("tx"), dict)
                else None
            ),
            timestamp=time.time(),
        )
        snapshot_path = self._write_snapshot(snapshot)
        return {
            "task_id": task_id,
            "outcomes": outcomes,
            "audits": audits,
            "uids": uids,
            "weights": weights,
            "auditor": auditor_mode,
            "snapshot": snapshot,
            "snapshot_path": snapshot_path,
            "chain": chain_result,
        }

    def _write_snapshot(self, snapshot: WeightSnapshot) -> Optional[Path]:
        if self.output_dir is None:
            return None
        self.output_dir.mkdir(parents=True, exist_ok=True)
        path = self.output_dir / f"weight_snapshot_{snapshot.epoch:04d}_{snapshot.task_id}.json"
        path.write_text(snapshot.model_dump_json(indent=2), encoding="utf-8")
        logger.info("wrote weight snapshot %s", path)
        return path

    # -- loop --------------------------------------------------------------

    def run_forever(
        self,
        endpoints: Sequence[MinerEndpoint],
        interval_s: float = 3600.0,
        once: bool = False,
    ) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        while True:
            round_result = self.run_audit_round(endpoints)
            results.append(round_result)
            logger.info(
                "round %d task=%s miners=%d weight_sum=%.6f",
                self._round_index,
                round_result["task_id"],
                len(round_result["uids"]),
                math.fsum(round_result["weights"]),
            )
            if once:
                return results
            time.sleep(max(1.0, float(interval_s)))


def _build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Run an AnimaRig Bittensor v11 validator")
    parser.add_argument("--netuid", type=int, default=1)
    parser.add_argument("--network", default="test")
    parser.add_argument("--chain-endpoint", default=DEFAULT_TESTNET_ENDPOINT)
    parser.add_argument("--wallet.name", dest="wallet_name", default="animarig")
    parser.add_argument("--wallet.hotkey", dest="wallet_hotkey", default="default")
    parser.add_argument("--miners", action="append", default=[], help="uid=hotkey@http://host:port")
    parser.add_argument("--envelope", default="vtuber_demo")
    parser.add_argument("--mock-chain", action="store_true")
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--interval", type=float, default=3600.0)
    parser.add_argument("--output-dir", default=None)
    parser.add_argument("--timeout", type=float, default=DEFAULT_VALIDATOR_TIMEOUT_S)
    parser.add_argument("--hotkey", default=None)
    return parser


def main(argv: Optional[list] = None) -> int:  # pragma: no cover - manual entry
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    args = _build_arg_parser().parse_args(argv)
    validator = AnimaRigValidator(
        netuid=args.netuid,
        network=args.network,
        chain_endpoint=args.chain_endpoint,
        envelope_name=args.envelope,
        mock_chain=args.mock_chain or not args.miners,
        hotkey=args.hotkey or "",
        timeout_s=args.timeout,
        output_dir=Path(args.output_dir) if args.output_dir else None,
    )
    explicit = parse_miners_argument(args.miners)
    fallback = {ep.uid: (ep.hotkey, ep.base_url) for ep in explicit}
    for endpoint in explicit:
        assert validator.bridge is not None
        validator.bridge.register_mock_miner(endpoint)
    endpoints = validator.discover_miners(fallback or None)
    if not endpoints:
        logger.error("no miners discovered; pass --miners uid=hotkey@http://host:port")
        return 2
    validator.run_forever(endpoints, interval_s=args.interval, once=args.once)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())


__all__ = [
    "AnimaRigValidator",
    "QueryOutcome",
    "StructuralFallbackAuditor",
    "build_default_auditor",
]
