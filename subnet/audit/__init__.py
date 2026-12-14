"""Deterministic L0/L1/L2 audit engine for AnimaRig miner GLB/VRM submissions.

Phase 0/1 scope (honest boundary): byte-level GLB v2 container closure, exact
geometry/material/skin accounting, commit-reveal integrity, 3-modal
anti-plagiarism/sybil fingerprints, and a *static* geometry + skin-weight
proxy for L2. Headless-Unity animated 4-clip stress testing is Phase 2 and is
never claimed here.
"""

from subnet.audit.l0_loader import (
    BoneInfo,
    GLBValidationError,
    ParsedGLB,
    PrimitiveInfo,
    parse_glb_bytes,
    run_l0_audit,
)
from subnet.audit.l1_fingerprint import (
    AssetFingerprint,
    L1Submission,
    compute_commit_hash,
    extract_fingerprint,
    fingerprint_similarity,
    run_l1_batch,
)
from subnet.audit.l2_metrics import (
    L2Metrics,
    compute_l2_metrics,
    run_l2_audit,
    scaled_tech_quality,
)
from subnet.audit.pipeline import AuditEngine

__all__ = [
    "AssetFingerprint",
    "AuditEngine",
    "BoneInfo",
    "GLBValidationError",
    "L1Submission",
    "L2Metrics",
    "ParsedGLB",
    "PrimitiveInfo",
    "compute_commit_hash",
    "compute_l2_metrics",
    "extract_fingerprint",
    "fingerprint_similarity",
    "parse_glb_bytes",
    "run_l0_audit",
    "run_l1_batch",
    "run_l2_audit",
    "scaled_tech_quality",
]
