"""End-to-end deterministic L0 -> L1 -> L2 audit pipeline.

``AuditEngine`` is pure CPU and side-effect free: it never touches the
network, never launches Unity, and never writes files. Every score component
comes from :mod:`sim.mechanism_sim` canonical functions so parity with the
mechanism simulator is exact where the simulator defines the formula.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import math
from dataclasses import dataclass
from typing import List, Optional, Sequence, Tuple

from sim.mechanism_sim import BETA, BOND_SUB, LAMBDA_PLAG, final_score, power_law_emission
from subnet.audit.l0_loader import ParsedGLB, run_l0_audit
from subnet.audit.l1_fingerprint import (
    AssetFingerprint,
    L1Submission,
    compute_commit_hash,
    extract_fingerprint,
    run_l1_batch,
)
from subnet.audit.l2_metrics import run_l2_audit
from subnet.config import MAX_ASSET_BYTES, get_envelope
from subnet.schemas import AuditResult, L0Report, L1Report, L2Report, MinerAssetResponse


@dataclass
class _Prepared:
    uid: str
    hotkey: str
    nonce: str
    commit_hash: str
    commit_ts: float
    asset_sha256: str
    asset_bytes: bytes
    parsed: Optional[ParsedGLB]
    fingerprint: Optional[AssetFingerprint]
    l0: L0Report


def _decode_asset(response: MinerAssetResponse) -> Tuple[bytes, Optional[str]]:
    if not response.asset_b64:
        return b"", "empty_asset_b64"
    try:
        raw = base64.b64decode(response.asset_b64, validate=True)
    except (binascii.Error, ValueError):
        return b"", "invalid_base64"
    if len(raw) > MAX_ASSET_BYTES:
        return b"", f"asset_too_large:{len(raw)}>{MAX_ASSET_BYTES}"
    return raw, None


class AuditEngine:
    """Deterministic CPU audit engine for AnimaRig submissions."""

    def __init__(self, public_corpus: Optional[List[AssetFingerprint]] = None) -> None:
        self.public_corpus: List[AssetFingerprint] = list(public_corpus or [])

    # -- single-file entry point ------------------------------------------
    def audit_file(
        self,
        path: str,
        envelope_name: str = "vtuber_demo",
        miner_uid: int = 0,
        miner_hotkey: str = "local",
    ) -> AuditResult:
        with open(path, "rb") as handle:
            data = handle.read()
        response = MinerAssetResponse(
            task_id="local-file",
            miner_hotkey=miner_hotkey,
            asset_id=path,
            filename=path.rsplit("/", 1)[-1].rsplit("\\", 1)[-1],
            nonce="local",
            commit_hash=compute_commit_hash(data, "local", miner_hotkey),
            commit_ts=0.0,
            asset_sha256=hashlib.sha256(data).hexdigest(),
            asset_b64=base64.b64encode(data).decode("ascii"),
            declared_envelope=envelope_name,
        )
        results, _uids, _weights = self.audit_batch("local-file", envelope_name, [(miner_uid, response)])
        return results[0]

    # -- batch entry point ------------------------------------------------
    def audit_batch(
        self,
        task_id: str,
        envelope_name: str,
        submissions: Sequence[Tuple[int, MinerAssetResponse]],
    ) -> Tuple[List[AuditResult], List[int], List[float]]:
        envelope = get_envelope(envelope_name)
        prepared: List[_Prepared] = []

        for uid, response in submissions:
            data, decode_error = _decode_asset(response)
            l0: L0Report
            parsed: Optional[ParsedGLB] = None
            fingerprint: Optional[AssetFingerprint] = None
            if decode_error:
                l0 = L0Report(passed=False, byte_size=len(data), buffer_closed=False, reasons=[f"L0:{decode_error}"])
            else:
                l0, parsed = run_l0_audit(data, envelope)
                if parsed is not None:
                    fingerprint = extract_fingerprint(parsed, data)
            prepared.append(
                _Prepared(
                    uid=str(uid),
                    hotkey=response.miner_hotkey,
                    nonce=response.nonce,
                    commit_hash=response.commit_hash,
                    commit_ts=float(response.commit_ts),
                    asset_sha256=response.asset_sha256,
                    asset_bytes=data,
                    parsed=parsed,
                    fingerprint=fingerprint,
                    l0=l0,
                )
            )

        reveal_items = [
            L1Submission(
                uid=item.uid,
                miner_hotkey=item.hotkey,
                nonce=item.nonce,
                commit_hash=item.commit_hash,
                commit_ts=item.commit_ts,
                asset_sha256=item.asset_sha256,
                asset_bytes=item.asset_bytes,
                parsed=item.parsed,
                fingerprint=item.fingerprint,
            )
            for item in prepared
            if item.parsed is not None and item.fingerprint is not None
        ]
        l1_reports = run_l1_batch(reveal_items, self.public_corpus) if reveal_items else {}

        results: List[AuditResult] = []
        uids: List[int] = []
        scores: List[float] = []
        for position, (uid, response) in enumerate(submissions):
            item = prepared[position]
            uids.append(int(uid))
            l1 = l1_reports.get(item.uid, L1Report(passed=False, reasons=["L1:unparsable_or_missing_asset"]))
            if item.parsed is not None and item.l0.passed and l1.passed:
                l2 = run_l2_audit(item.parsed, envelope)
            else:
                l2 = L2Report(passed=False, l2_mode="static_geometry_proxy", reasons=["L2:skipped_upstream_gate"])

            g_all = 1 if (item.l0.passed and l1.passed and l2.passed) else 0
            q_tech = l2.q_tech if g_all else 0.0
            q_sem = 0.78
            q_aes = 0.50
            phi = l1.sybil_multiplier if l1.passed else 1.0
            score = final_score(g_all, phi, q_tech, q_sem, q_aes)

            if not item.l0.passed:
                verdict = "FAIL_L0"
            elif not l1.passed:
                verdict = "FAIL_L1"
            elif not l2.passed:
                verdict = "FAIL_L2"
            else:
                verdict = "PASS"

            bond = BOND_SUB if verdict != "PASS" else 0.0
            slash = LAMBDA_PLAG if l1.plagiarism_slashed else 0.0
            reasons: List[str] = []
            reasons.extend(item.l0.reasons)
            reasons.extend(l1.reasons)
            reasons.extend(l2.reasons)

            results.append(
                AuditResult(
                    task_id=task_id,
                    miner_uid=int(uid),
                    miner_hotkey=item.hotkey,
                    asset_id=response.asset_id,
                    envelope_name=envelope_name,
                    l0=item.l0,
                    l1=l1,
                    l2=l2,
                    g_all=g_all,
                    q_tech=round(q_tech, 6),
                    q_sem=q_sem,
                    q_aes=q_aes,
                    sybil_phi=round(phi, 6),
                    final_score=round(score, 6),
                    bond_forfeited=round(bond, 6),
                    stake_slashed_ratio=round(slash, 6),
                    verdict=verdict,
                    reasons=reasons,
                )
            )
            scores.append(score)

        weights = self.power_law_weights(scores)
        return results, uids, weights

    @staticmethod
    def power_law_weights(scores: Sequence[float]) -> List[float]:
        """Normalised power-law weights: ``S**BETA / sum`` matching the simulator."""

        rewards = power_law_emission(scores, pool=1.0, beta=BETA)
        total = math.fsum(rewards)
        if total <= 0.0:
            return [0.0 for _ in rewards]
        return [r / total for r in rewards]
