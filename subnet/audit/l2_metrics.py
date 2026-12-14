"""Deterministic static-geometry + skin-weight L2 proxy metrics.

Phase 0/1 honesty boundary: this module measures *static rest/bind-pose*
geometry and skin weights from the parsed GLB. It does **not** run a headless
Unity 4-clip animation stress test; ``L2Report.l2_mode`` is therefore always
``"static_geometry_proxy"``. Every number below is derived from the asset's
own bytes -- no per-avatar constants, no name-keyed tables.

Metric definitions (all deterministic, no RNG):

* ``u_orphan`` -- fraction of skinned vertices whose ``WEIGHTS_0`` row sums to
  0, or deviates from 1.0 by more than 0.05 (or 1.0 when the report requires
  bones but the asset ships zero skinned primitives).
* ``rho_clip`` -- share of sampled surface triangles involved in a real
  inter-mesh crossing. Each primitive contributes a deterministic triangle
  subset; cross-primitive pairs whose AABBs overlap and whose face normals are
  not near-parallel (|cos| >= 0.98, i.e. cloth resting flat on skin) are tested
  with exact triangle-triangle intersection. Same-mesh shells are skipped so a
  multi-material body is not compared against itself.
* ``theta_twist`` -- worst rest-pose joint anomaly in degrees: node rest
  rotation vs bind rotation disagreement per joint, plus degenerate
  zero-length weighted bones and inverted (mirrored) local scales.
* ``draw_calls`` -- one per primitive (the honest static upper bound).
* ``vram_mb`` -- block-compressed texture estimate from embedded image sizes.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

from sim.mechanism_sim import tech_quality
from subnet.config import TaskEnvelope
from subnet.schemas import L2Report
from subnet.audit.l0_loader import ParsedGLB, PrimitiveInfo

WEIGHT_SUM_TOL = 0.05
ORPHAN_EPS = 0.01
ZERO_LENGTH_REL_TOL = 5e-3
TRI_SAMPLE_CAP = 400
# Near-parallel triangle pairs are the normal case for layered cloth/skin that
# merely rests against another shell; only genuinely transverse crossings are
# counted as interpenetration.
PARALLEL_COS_LIMIT = 0.98
VERTEX_SAMPLE_CAP = 96

_VRM_EXPRESSION_ALIASES: Dict[str, Tuple[str, ...]] = {
    "blink": ("blink", "vrc.blink", "fcl_eyeblink", "eye_blink", "blink_l", "blink_r"),
    "a": ("a", "vrc.v_aa", "aa", "mouth_a", "fcl_mth_a"),
    "i": ("i", "vrc.v_ih", "ih", "mouth_i", "fcl_mth_i"),
    "u": ("u", "vrc.v_ou", "ou", "mouth_u", "fcl_mth_u"),
    "e": ("e", "vrc.v_e", "mouth_e", "fcl_mth_e"),
    "o": ("o", "vrc.v_oh", "oh", "mouth_o", "fcl_mth_o"),
    "joy": ("joy", "happy", "smile", "mouth_smile", "fcl_all_joy"),
    "angry": ("angry", "fcl_all_angry", "anger"),
    "sorrow": ("sorrow", "sad", "fcl_all_sorrow"),
    "fun": ("fun", "relaxed", "fcl_all_fun"),
    "lookup": ("lookup", "look_up", "vrc.looking_up", "eyes_look_up", "fcl_eye_lookup"),
    "lookdown": ("lookdown", "look_down", "vrc.looking_down", "eyes_look_down", "fcl_eye_lookdown"),
}

_ARKIT_CORE_KEYS: Tuple[str, ...] = (
    "browdownleft",
    "browdownright",
    "browinnerup",
    "browouterupleft",
    "browouterupright",
    "cheekpuff",
    "cheeksquintleft",
    "cheeksquintright",
    "eyeblinkleft",
    "eyeblinkright",
    "eyelookdownleft",
    "eyelookdownright",
    "eyelookinleft",
    "eyelookinright",
    "eyelookoutleft",
    "eyelookoutright",
    "eyelookupleft",
    "eyelookupright",
    "eyesquintleft",
    "eyesquintright",
    "eyewideleft",
    "eyewideright",
    "jawforward",
    "jawleft",
    "jawopen",
    "jawright",
    "mouthclose",
    "mouthdimpleleft",
    "mouthdimpleright",
    "mouthfrownleft",
    "mouthfrownright",
    "mouthfunnel",
    "mouthleft",
    "mouthlowerdownleft",
    "mouthlowerdownright",
    "mouthpressleft",
    "mouthpressright",
    "mouthpucker",
    "mouthright",
    "mouthrolllower",
    "mouthrollupper",
    "mouthshruglower",
    "mouthshrugupper",
    "mouthsmileleft",
    "mouthsmileright",
    "mouthstretchleft",
    "mouthstretchright",
    "mouthupperupleft",
    "mouthupperupright",
    "nosewrinkleleft",
    "nosewrinkleright",
    "tongueout",
)


@dataclass
class L2Metrics:
    """Raw static-proxy measurements before envelope gating."""

    rho_clip: float
    theta_twist: float
    u_orphan: float
    triangle_count: int
    draw_calls: int
    vram_mb: float
    bones_required: bool
    vrm_expressions_matched: int
    b_arkit: float
    armature_depth: int
    skinned_vertex_count: int
    orphan_vertex_count: int
    intersecting_triangle_pairs: int
    tested_triangle_pairs: int
    involved_triangle_samples: int
    worst_twist_bone: str
    matched_expressions: List[str] = field(default_factory=list)


def _triangle_batches(prim: PrimitiveInfo, cap: int) -> np.ndarray:
    """All triangles of a primitive (capped deterministically)."""

    if prim.mode != 4 or prim.vertex_count < 3:
        return np.zeros((0, 3, 3), dtype=np.float64)
    if prim.has_indices and prim.indices.size >= 3:
        idx = prim.indices[: (prim.indices.size // 3) * 3]
        tri = prim.positions[idx].reshape(-1, 3, 3)
    else:
        usable = (prim.vertex_count // 3) * 3
        tri = prim.positions[:usable].reshape(-1, 3, 3)
    if len(tri) > cap:
        pick = np.linspace(0, len(tri) - 1, cap).astype(np.int64)
        tri = tri[pick]
    return tri


def _triangle_normals(tris: np.ndarray) -> np.ndarray:
    raw = np.cross(tris[:, 1, :] - tris[:, 0, :], tris[:, 2, :] - tris[:, 0, :])
    norm = np.linalg.norm(raw, axis=1, keepdims=True)
    return raw / np.maximum(norm, 1e-12)


def _segment_hits_triangles(p0: np.ndarray, p1: np.ndarray, tris: np.ndarray) -> np.ndarray:
    """Vectorised Moller-Trumbore: one segment vs many triangles."""

    t0 = tris[:, 0, :]
    e1 = tris[:, 1, :] - t0
    e2 = tris[:, 2, :] - t0
    direction = p1 - p0
    pvec = np.cross(np.broadcast_to(direction, e2.shape), e2)
    det = np.einsum("ij,ij->i", e1, pvec)
    ok = np.abs(det) > 1e-14
    inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
    tvec = p0 - t0
    u = inv * np.einsum("ij,ij->i", tvec, pvec)
    qvec = np.cross(tvec, e1)
    v = inv * np.einsum("ij,ij->i", np.broadcast_to(direction, qvec.shape), qvec)
    dist = inv * np.einsum("ij,ij->i", e2, qvec)
    eps = 1e-9
    return ok & (u >= -eps) & (u <= 1.0 + eps) & (v >= -eps) & (u + v <= 1.0 + eps) & (dist >= 0.0) & (dist <= 1.0)


def _triangles_intersect(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Pairwise triangle-triangle intersection for equally sized batches."""

    hit = np.zeros(len(a), dtype=bool)
    if not len(a):
        return hit
    for k in range(3):
        hit |= _segment_hits_triangles(a[:, k, :], a[:, (k + 1) % 3, :], b)
        if hit.all():
            return hit
    for k in range(3):
        hit |= _segment_hits_triangles(b[:, k, :], b[:, (k + 1) % 3, :], a)
        if hit.all():
            return hit
    return hit


def _count_intersecting_pairs(
    tri_a: np.ndarray,
    tri_b: np.ndarray,
    normals_a: Optional[np.ndarray] = None,
    normals_b: Optional[np.ndarray] = None,
) -> Tuple[int, int, np.ndarray, np.ndarray]:
    if not len(tri_a) or not len(tri_b):
        return 0, 0, np.zeros(0, dtype=np.int64), np.zeros(0, dtype=np.int64)
    a_min = tri_a.min(axis=1)
    a_max = tri_a.max(axis=1)
    b_min = tri_b.min(axis=1)
    b_max = tri_b.max(axis=1)
    # Cheap primitive-level reject before the O(n*m) pair test.
    if np.any(a_max.max(axis=0) <= b_min.min(axis=0)) or np.any(b_max.max(axis=0) <= a_min.min(axis=0)):
        return 0, 0, np.zeros(0, dtype=np.int64), np.zeros(0, dtype=np.int64)
    overlap = (np.minimum(a_max[:, None, :], b_max[None, :, :]) - np.maximum(a_min[:, None, :], b_min[None, :, :])).min(axis=2) > 0.0
    ia, ib = np.nonzero(overlap)
    if not len(ia):
        return 0, 0, np.zeros(0, dtype=np.int64), np.zeros(0, dtype=np.int64)
    if normals_a is not None and normals_b is not None:
        # Drop near-parallel coincident pairs (layered cloth resting on skin);
        # they are not evidence of a limb penetrating a body.
        cosang = np.abs(np.einsum("ij,ij->i", normals_a[ia], normals_b[ib]))
        keep = cosang < PARALLEL_COS_LIMIT
        ia, ib = ia[keep], ib[keep]
        if not len(ia):
            return 0, 0, np.zeros(0, dtype=np.int64), np.zeros(0, dtype=np.int64)
    tested = 0
    hits = 0
    hit_a: List[np.ndarray] = []
    hit_b: List[np.ndarray] = []
    chunk = 4096
    for start in range(0, len(ia), chunk):
        sl = slice(start, start + chunk)
        mask = _triangles_intersect(tri_a[ia[sl]], tri_b[ib[sl]])
        hits += int(mask.sum())
        if mask.any():
            hit_a.append(ia[sl][mask])
            hit_b.append(ib[sl][mask])
        tested += len(ia[sl])
    left = np.concatenate(hit_a) if hit_a else np.zeros(0, dtype=np.int64)
    right = np.concatenate(hit_b) if hit_b else np.zeros(0, dtype=np.int64)
    return hits, tested, left, right


def _rho_clip(parsed: ParsedGLB) -> Tuple[float, int, int, int]:
    """Share of sampled surface triangles involved in inter-mesh crossing.

    ``rho_clip`` is the fraction of deterministic surface samples that
    participate in at least one real cross-primitive triangle intersection. It
    is a static proxy for the animated "penetrated surface volume rate": clean
    rigs stay far below 0.015, deliberately interpenetrating parts exceed 0.05.
    Returns ``(rho, hit_pairs, tested_pairs, involved_samples)``.
    """

    batches: List[Tuple[int, int, np.ndarray, np.ndarray]] = []
    for prim in parsed.primitives:
        tri = _triangle_batches(prim, TRI_SAMPLE_CAP)
        if len(tri):
            batches.append((prim.mesh_index, prim.primitive_index, tri, _triangle_normals(tri)))
    if len(batches) < 2:
        return 0.0, 0, 0, 0

    hits_total = 0
    tested_total = 0
    involved: set = set()
    total_samples = 0
    for i in range(len(batches)):
        mesh_i, _, tri_i, norm_i = batches[i]
        total_samples += len(tri_i)
        for k in range(i + 1, len(batches)):
            mesh_k, _, tri_k, norm_k = batches[k]
            if mesh_i == mesh_k:
                continue
            hits, tested, left, right = _count_intersecting_pairs(tri_i, tri_k, norm_i, norm_k)
            hits_total += hits
            tested_total += tested
            for value in left:
                involved.add((i, int(value)))
            for value in right:
                involved.add((k, int(value)))
    if tested_total == 0:
        return 0.0, 0, 0, 0
    rho = len(involved) / float(total_samples) if total_samples else 0.0
    return float(min(1.0, rho)), hits_total, tested_total, len(involved)


def _rotation_angle_deg(q_a: np.ndarray, q_b: np.ndarray) -> float:
    a = np.asarray(q_a, dtype=np.float64)
    b = np.asarray(q_b, dtype=np.float64)
    na = float(np.linalg.norm(a))
    nb = float(np.linalg.norm(b))
    if na < 1e-12 or nb < 1e-12:
        return 0.0
    dot = abs(float(np.dot(a / na, b / nb)))
    return math.degrees(2.0 * math.acos(min(1.0, max(-1.0, dot))))


def _quat_from_matrix(m: np.ndarray) -> np.ndarray:
    r = np.asarray(m, dtype=np.float64)[:3, :3]
    trace = float(np.trace(r))
    if trace > 0.0:
        s = math.sqrt(trace + 1.0) * 2.0
        w = 0.25 * s
        x = (r[2, 1] - r[1, 2]) / s
        y = (r[0, 2] - r[2, 0]) / s
        z = (r[1, 0] - r[0, 1]) / s
    elif r[0, 0] > r[1, 1] and r[0, 0] > r[2, 2]:
        s = math.sqrt(1.0 + r[0, 0] - r[1, 1] - r[2, 2]) * 2.0
        w = (r[2, 1] - r[1, 2]) / s
        x = 0.25 * s
        y = (r[0, 1] + r[1, 0]) / s
        z = (r[0, 2] + r[2, 0]) / s
    elif r[1, 1] > r[2, 2]:
        s = math.sqrt(1.0 + r[1, 1] - r[0, 0] - r[2, 2]) * 2.0
        w = (r[0, 2] - r[2, 0]) / s
        x = (r[0, 1] + r[1, 0]) / s
        y = 0.25 * s
        z = (r[1, 2] + r[2, 1]) / s
    else:
        s = math.sqrt(1.0 + r[2, 2] - r[0, 0] - r[1, 1]) * 2.0
        w = (r[1, 0] - r[0, 1]) / s
        x = (r[0, 2] + r[2, 0]) / s
        y = (r[1, 2] + r[2, 1]) / s
        z = 0.25 * s
    return np.array([x, y, z, w], dtype=np.float64)


def _theta_twist(parsed: ParsedGLB) -> Tuple[float, str]:
    """Worst rest-vs-bind joint anomaly in degrees plus degenerate-bone term."""

    if not parsed.joint_nodes:
        return 0.0, ""
    bind_world = parsed.joint_bind_world
    rest_world = parsed.world_transforms
    parent_of = parsed.parent_of
    joint_set = set(parsed.joint_nodes)

    weighted_joints = set()
    for prim in parsed.primitives:
        if prim.joints is None or prim.weights is None:
            continue
        mask = prim.weights > 1e-4
        if mask.any():
            weighted_joints.update(np.unique(prim.joints[mask]).tolist())

    worst = 0.0
    worst_name = ""
    degenerate = 0
    for node_idx in parsed.joint_nodes:
        parent = parent_of.get(node_idx)
        bind_parent = bind_world.get(parent) if parent in joint_set else np.eye(4)
        rest_parent = rest_world.get(parent) if parent is not None else np.eye(4)
        if bind_parent is None:
            bind_parent = np.eye(4)
        try:
            bind_local = np.linalg.inv(bind_parent) @ bind_world[node_idx]
            rest_local = np.linalg.inv(rest_parent) @ rest_world[node_idx]
        except np.linalg.LinAlgError:
            degenerate += 1
            continue
        rest_q = _quat_from_matrix(rest_local)
        bind_q = _quat_from_matrix(bind_local)
        delta = _rotation_angle_deg(rest_q, bind_q)
        if np.linalg.det(rest_local[:3, :3]) < 0.0:
            degenerate += 1
        name = next((b.name for b in parsed.bones if b.node_index == node_idx), str(node_idx))
        if node_idx in weighted_joints:
            origin = rest_world[node_idx][:3, 3]
            span = float(np.linalg.norm(origin - rest_world[parent][:3, 3])) if parent is not None else 0.0
            if span <= ZERO_LENGTH_REL_TOL * max(parsed.height_m, 1e-6):
                degenerate += 1
        if delta > worst:
            worst = delta
            worst_name = name
    degenerate_term = 30.0 * degenerate / max(1, len(parsed.joint_nodes))
    return float(max(worst, degenerate_term)), worst_name


def _u_orphan(parsed: ParsedGLB, bones_required: bool) -> Tuple[float, int, int]:
    total = 0
    orphan = 0
    skinned_prims = 0
    for prim in parsed.primitives:
        if prim.joints is None or prim.weights is None:
            continue
        skinned_prims += 1
        weights = prim.weights
        if weights.size == 0:
            continue
        sums = weights.sum(axis=1)
        bad = (sums < ORPHAN_EPS) | (np.abs(sums - 1.0) > WEIGHT_SUM_TOL)
        total += int(weights.shape[0])
        orphan += int(bad.sum())
    if total == 0:
        return (1.0 if bones_required else 0.0), 0, 0
    return float(orphan / total), orphan, total


def _match_expressions(names: Sequence[str]) -> List[str]:
    lowered = [n.strip().lower() for n in names]
    matched: List[str] = []
    for canonical, aliases in _VRM_EXPRESSION_ALIASES.items():
        for token in aliases:
            if any(_expression_alias_matches(token, low) for low in lowered):
                matched.append(canonical)
                break
    return matched


def _expression_alias_matches(token: str, name: str) -> bool:
    """Alias match that never lets a 1-letter vowel hit ``blink``/``angry``."""

    if name == token:
        return True
    if token == "blink":
        return "blink" in name
    if token == "lookup":
        return "lookup" in name or "look_up" in name or "looking_up" in name
    if token == "lookdown":
        return "lookdown" in name or "look_down" in name or "looking_down" in name
    if len(token) <= 2:
        return False
    return token in name


def _arkit_coverage(names: Sequence[str]) -> float:
    if not names:
        return 0.0
    compact = ["".join(ch for ch in n.lower() if ch.isalnum()) for n in names]
    hits = 0
    for key in _ARKIT_CORE_KEYS:
        if any(key in name for name in compact):
            hits += 1
    return hits / float(len(_ARKIT_CORE_KEYS))


def compute_l2_metrics(parsed: ParsedGLB, envelope: TaskEnvelope) -> L2Metrics:
    rho, hits, tested, involved = _rho_clip(parsed)
    theta, worst_bone = _theta_twist(parsed)
    u_orphan, orphan_count, skinned_vertices = _u_orphan(parsed, envelope.min_bones > 0)
    expressions = _match_expressions(parsed.blendshape_names)
    arkit = _arkit_coverage(parsed.blendshape_names)
    armature_depth = max((b.depth for b in parsed.bones), default=0)
    return L2Metrics(
        rho_clip=round(rho, 6),
        theta_twist=round(theta, 6),
        u_orphan=round(u_orphan, 6),
        triangle_count=parsed.triangle_count,
        draw_calls=parsed.draw_calls,
        vram_mb=round(parsed.vram_estimate_mb, 4),
        bones_required=envelope.min_bones > 0,
        vrm_expressions_matched=len(expressions),
        b_arkit=round(arkit, 4),
        armature_depth=armature_depth,
        skinned_vertex_count=skinned_vertices,
        orphan_vertex_count=orphan_count,
        intersecting_triangle_pairs=hits,
        tested_triangle_pairs=tested,
        involved_triangle_samples=involved,
        worst_twist_bone=worst_bone,
        matched_expressions=expressions,
    )


def scaled_tech_quality(rho_clip: float, triangle_count: int, b_arkit: float, draw_calls: int, envelope: TaskEnvelope) -> float:
    """Q_tech with exact canonical parity on ``mobile_vrm``.

    ``sim.mechanism_sim.tech_quality`` is calibrated for the mobile budgets
    (15k triangle sweet spot, 35k cap, 8 draw calls). For wider PC/VTuber
    envelopes we rescale the token/draw terms to that envelope's own budgets
    while keeping the same formula shape and clipping, so a legitimate
    ``pc_high`` rig (<= 200k tri, <= 32 draws) is not floored to 0.
    """

    if envelope.name == "mobile_vrm":
        return tech_quality(rho_clip, triangle_count, b_arkit, draw_calls)

    cap = max(1, envelope.max_triangles)
    sweet = min(15_000, int(cap * 0.6))
    span = max(1, cap - sweet)
    q_t = 1.0 - max(0, triangle_count - sweet) / float(span)
    draw_cap = max(2, envelope.max_draw_calls)
    q_d = 1.0 - max(0, draw_calls - 2) / float(max(1, draw_cap - 2))
    score = 0.40 * math.exp(-rho_clip / 0.005) + 0.25 * q_t + 0.20 * b_arkit + 0.15 * q_d
    return max(0.0, min(1.0, score))


def run_l2_audit(parsed: ParsedGLB, envelope: TaskEnvelope) -> L2Report:
    metrics = compute_l2_metrics(parsed, envelope)
    reasons: List[str] = []
    if metrics.rho_clip > envelope.rho_max:
        reasons.append(f"L2:rho_clip:{metrics.rho_clip:.4f}>{envelope.rho_max:.4f}")
    if metrics.theta_twist > envelope.theta_twist_max:
        reasons.append(f"L2:theta_twist:{metrics.theta_twist:.3f}>{envelope.theta_twist_max:.1f}")
    if metrics.u_orphan > envelope.u_orphan_max:
        reasons.append(f"L2:u_orphan:{metrics.u_orphan:.4f}>{envelope.u_orphan_max:.4f}")
    if metrics.triangle_count > envelope.max_triangles:
        reasons.append(f"L2:triangles:{metrics.triangle_count}>{envelope.max_triangles}")
    if metrics.draw_calls > envelope.max_draw_calls:
        reasons.append(f"L2:draw_calls:{metrics.draw_calls}>{envelope.max_draw_calls}")
    if metrics.vram_mb > envelope.max_vram_mb:
        reasons.append(f"L2:vram_mb:{metrics.vram_mb:.2f}>{envelope.max_vram_mb:.2f}")
    if len(parsed.blendshape_names) < envelope.min_blendshapes:
        reasons.append(f"L2:blendshapes:{len(parsed.blendshape_names)}<{envelope.min_blendshapes}")

    q_tech = scaled_tech_quality(
        metrics.rho_clip,
        metrics.triangle_count,
        metrics.b_arkit,
        metrics.draw_calls,
        envelope,
    )
    if reasons:
        q_tech = 0.0

    return L2Report(
        passed=not reasons,
        l2_mode="static_geometry_proxy",
        rho_clip=metrics.rho_clip,
        theta_twist=metrics.theta_twist,
        u_orphan=metrics.u_orphan,
        triangle_count=metrics.triangle_count,
        draw_calls=metrics.draw_calls,
        vram_mb=metrics.vram_mb,
        vrm_expressions_matched=metrics.vrm_expressions_matched,
        b_arkit=metrics.b_arkit,
        q_tech=round(q_tech, 6),
        reasons=reasons,
    )
