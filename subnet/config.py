"""Shared configuration, task envelopes, and canonical mechanism constants for AnimaRig Subnet."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict

from sim.mechanism_sim import (
    ARKIT_MANDATORY,
    BETA,
    BOND_SUB,
    D_MAX,
    ETA_HONEYPOT,
    GAMMA,
    HP_ACCURACY_MIN,
    LAMBDA_HP,
    LAMBDA_PLAG,
    RHO_MAX,
    S360_MIN,
    SPROMPT_MIN,
    T_MAX,
    TAU_PEER,
    TAU_PUB,
    THETA_TWIST_MAX,
    U_ORPHAN_MAX,
    VRAM_MAX_MB,
    VRM_EXPRESSIONS_MANDATORY,
    W_AES,
    W_SEM,
    W_TECH,
)

DEFAULT_SUBTENSOR_NETWORK: str = "test"
DEFAULT_TESTNET_ENDPOINT: str = "wss://test.finney.opentensor.ai:443"
DEFAULT_MINER_PORT: int = 8091
DEFAULT_VALIDATOR_TIMEOUT_S: float = 30.0
BTAUTH_VERSION: str = "btauth/1"
MAX_ASSET_BYTES: int = 50 * 1024 * 1024  # 50 MiB safety cap for HTTP MVP


@dataclass(frozen=True)
class TaskEnvelope:
    """Task-scoped geometric & performance acceptance envelope (matches canonical WHITEPAPER.md)."""

    name: str
    min_height_m: float
    max_height_m: float
    max_triangles: int
    max_draw_calls: int
    max_vram_mb: float
    min_bones: int
    min_humanoid_bones: int
    min_blendshapes: int
    rho_max: float = RHO_MAX
    theta_twist_max: float = THETA_TWIST_MAX
    u_orphan_max: float = U_ORPHAN_MAX


TASK_ENVELOPES: Dict[str, TaskEnvelope] = {
    # Strict mobile game tier matching sim/mechanism_sim.py defaults
    "mobile_vrm": TaskEnvelope(
        name="mobile_vrm",
        min_height_m=1.45,
        max_height_m=1.85,
        max_triangles=T_MAX,
        max_draw_calls=D_MAX,
        max_vram_mb=VRAM_MAX_MB,
        min_bones=55,
        min_humanoid_bones=50,
        min_blendshapes=VRM_EXPRESSIONS_MANDATORY,
    ),
    # PC / VTuber high-detail tier accommodating real Unity showcase models (Eku / Chocolat / Nemesis)
    "pc_high": TaskEnvelope(
        name="pc_high",
        min_height_m=1.00,
        max_height_m=2.10,
        max_triangles=200_000,
        max_draw_calls=32,
        max_vram_mb=64.0,
        min_bones=20,
        min_humanoid_bones=10,
        min_blendshapes=0,
    ),
    # Lightweight redistributable CC0 / testnet demo envelope
    "vtuber_demo": TaskEnvelope(
        name="vtuber_demo",
        min_height_m=1.00,
        max_height_m=2.10,
        max_triangles=65_000,
        max_draw_calls=12,
        max_vram_mb=32.0,
        min_bones=10,
        min_humanoid_bones=8,
        min_blendshapes=4,
    ),
}


def get_envelope(name: str) -> TaskEnvelope:
    if name not in TASK_ENVELOPES:
        raise KeyError(f"Unknown task envelope {name!r}; expected one of {sorted(TASK_ENVELOPES)}")
    return TASK_ENVELOPES[name]


__all__ = [
    "ARKIT_MANDATORY",
    "BETA",
    "BOND_SUB",
    "BTAUTH_VERSION",
    "D_MAX",
    "DEFAULT_MINER_PORT",
    "DEFAULT_SUBTENSOR_NETWORK",
    "DEFAULT_TESTNET_ENDPOINT",
    "DEFAULT_VALIDATOR_TIMEOUT_S",
    "ETA_HONEYPOT",
    "GAMMA",
    "HP_ACCURACY_MIN",
    "LAMBDA_HP",
    "LAMBDA_PLAG",
    "MAX_ASSET_BYTES",
    "RHO_MAX",
    "S360_MIN",
    "SPROMPT_MIN",
    "T_MAX",
    "TASK_ENVELOPES",
    "TAU_PEER",
    "TAU_PUB",
    "THETA_TWIST_MAX",
    "TaskEnvelope",
    "U_ORPHAN_MAX",
    "VRAM_MAX_MB",
    "VRM_EXPRESSIONS_MANDATORY",
    "W_AES",
    "W_SEM",
    "W_TECH",
    "get_envelope",
]
