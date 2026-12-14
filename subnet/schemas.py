"""Shared Pydantic v2 wire schemas for Bittensor v11 AnimaRig HTTP (btauth/1) & AuditEngine."""

from __future__ import annotations

from typing import Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel, Field


class AuditChallenge(BaseModel):
    """Validator -> Miner challenge payload sent over POST /audit with btauth/1 headers."""

    task_id: str = Field(..., min_length=1, max_length=128)
    prompt: str = Field(default="Stylized anime 3D character, game-ready rig, clean skirt physics")
    envelope_name: str = Field(default="vtuber_demo")
    commit_deadline_ts: float = Field(default=0.0)
    reveal_deadline_ts: float = Field(default=0.0)
    nonce: str = Field(default="")
    validator_hotkey: str = Field(default="")


class MinerAssetResponse(BaseModel):
    """Miner -> Validator response containing commit metadata and real GLB/VRM asset bytes."""

    task_id: str
    miner_hotkey: str
    asset_id: str
    filename: str
    nonce: str
    commit_hash: str
    commit_ts: float
    asset_sha256: str
    asset_b64: str = Field(..., description="Base64-encoded .glb / .vrm binary payload")
    declared_envelope: str = Field(default="vtuber_demo")
    claimed_metrics: Dict[str, float] = Field(default_factory=dict)


class L0Report(BaseModel):
    """L0 deterministic container, topology closure, and task-envelope gate report."""

    passed: bool
    format_version: str = "glTF 2.0 GLB"
    byte_size: int = 0
    buffer_closed: bool = False
    height_m: float = 0.0
    bbox_min: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    bbox_max: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    triangle_count: int = 0
    vertex_count: int = 0
    material_count: int = 0
    mesh_count: int = 0
    bone_count: int = 0
    humanoid_matched: int = 0
    blendshape_count: int = 0
    texture_count: int = 0
    vram_estimate_mb: float = 0.0
    reasons: List[str] = Field(default_factory=list)


class L1Report(BaseModel):
    """L1 commit-reveal integrity, multi-modal fingerprint anti-plagiarism, and Sybil clustering."""

    passed: bool
    commit_verified: bool = False
    asset_sha256: str = ""
    mesh_spectral_hash: str = ""
    skeleton_hash: str = ""
    material_hash: str = ""
    s_pub: float = 0.0
    s_peer: float = 0.0
    late_copy_rejected: bool = False
    cluster_size: int = 1
    sybil_multiplier: float = 1.0
    plagiarism_slashed: bool = False
    reasons: List[str] = Field(default_factory=list)


class L2Report(BaseModel):
    """L2 geometry/rig/physics audit report (explicitly tagged static_geometry_proxy in Phase 0/1)."""

    passed: bool
    l2_mode: Literal["static_geometry_proxy", "headless_unity"] = "static_geometry_proxy"
    rho_clip: float = 0.0
    theta_twist: float = 0.0
    u_orphan: float = 0.0
    triangle_count: int = 0
    draw_calls: int = 0
    vram_mb: float = 0.0
    vrm_expressions_matched: int = 0
    b_arkit: float = 0.0
    q_tech: float = 0.0
    reasons: List[str] = Field(default_factory=list)


class AuditResult(BaseModel):
    """Complete per-miner deterministic audit verdict and composite score."""

    task_id: str
    miner_uid: int
    miner_hotkey: str
    asset_id: str
    envelope_name: str
    l0: L0Report
    l1: L1Report
    l2: L2Report
    g_all: int = 0
    q_tech: float = 0.0
    q_sem: float = 0.78
    q_aes: float = 0.50
    sybil_phi: float = 1.0
    final_score: float = 0.0
    bond_forfeited: float = 0.0
    stake_slashed_ratio: float = 0.0
    verdict: Literal["PASS", "FAIL_L0", "FAIL_L1", "FAIL_L2"] = "FAIL_L0"
    reasons: List[str] = Field(default_factory=list)


class WeightSnapshot(BaseModel):
    """Validator epoch weight vector ready for Bittensor v11 bt.SetWeights."""

    netuid: int
    epoch: int
    task_id: str
    uids: List[int]
    weights: List[float]
    scores: Dict[int, float] = Field(default_factory=dict)
    audits: List[AuditResult] = Field(default_factory=list)
    chain_mode: Literal["testnet", "mock"] = "mock"
    tx_block_hash: Optional[str] = None
    timestamp: float = 0.0
