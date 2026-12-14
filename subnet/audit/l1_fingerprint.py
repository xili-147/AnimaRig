"""L1 commit-reveal verification, 3-modal fingerprints, and Sybil clustering.

Commitment (byte-exact, per the task contract):

    commit_hash = SHA256(asset_bytes + b"|" + nonce + b"|" + miner_hotkey)

Similarity uses three independent modalities:

* mesh: a vertex-neighbourhood-invariant geometric histogram (normalised
  bounding-box height distribution, radial mass distribution, triangle-area
  quantiles, aspect ratios) so a jittered clone still scores high while a
  different character scores low;
* skeleton: humanoid-slot set, bone-count ratio, hierarchy depth/degree
  histograms and normalised bone-length ratio fingerprint;
* material: material/primitive structure plus a texture byte signature.

All hashes are deterministic hex digests; ``fingerprint_similarity`` is a
weighted mean in ``[0, 1]``.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

import numpy as np

from sim.mechanism_sim import LAMBDA_PLAG, TAU_PEER, TAU_PUB, sybil_multiplier
from subnet.schemas import L1Report
from subnet.audit.l0_loader import ParsedGLB

MESH_WEIGHT = 0.55
SKELETON_WEIGHT = 0.30
MATERIAL_WEIGHT = 0.15
SPECIAL_LATE_DELTA_S = 0.001
HIST_BINS = 16


def compute_commit_hash(asset_bytes: bytes, nonce: str, miner_hotkey: str) -> str:
    """Exact contract SHA-256 of ``asset_bytes | nonce | miner_hotkey``."""

    digest = hashlib.sha256()
    digest.update(asset_bytes)
    digest.update(b"|")
    digest.update(nonce.encode("utf-8"))
    digest.update(b"|")
    digest.update(miner_hotkey.encode("utf-8"))
    return digest.hexdigest()


def _hash_vector(values: Sequence[float], precision: int = 5) -> str:
    payload = ",".join(f"{float(v):.{precision}f}" for v in values)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _normalised_histogram(values: np.ndarray, lo: float, hi: float, bins: int) -> np.ndarray:
    if values.size == 0 or hi <= lo:
        return np.zeros(bins, dtype=np.float64)
    clipped = np.clip(values.astype(np.float64), lo, hi)
    hist, _ = np.histogram(clipped, bins=bins, range=(lo, hi))
    total = float(hist.sum())
    return hist / total if total > 0 else np.zeros(bins, dtype=np.float64)


def _mesh_spectrum(parsed: ParsedGLB, bins: int = HIST_BINS) -> np.ndarray:
    """Deterministic geometric spectrum invariant to small vertex jitter."""

    all_positions = np.concatenate([p.positions for p in parsed.primitives], axis=0)
    if len(all_positions) == 0:
        return np.zeros(bins * 4, dtype=np.float64)
    mins = parsed.bbox_min
    maxs = parsed.bbox_max
    extent = np.maximum(maxs - mins, 1e-9)
    normalised = (all_positions - mins) / extent

    height_hist = _normalised_histogram(normalised[:, 1], 0.0, 1.0, bins)
    radial = np.sqrt(normalised[:, 0] ** 2 + normalised[:, 2] ** 2)
    radial = radial / max(float(np.max(radial)) if len(radial) else 1.0, 1e-9)
    radial_hist = _normalised_histogram(radial, 0.0, 1.0, bins)

    areas = []
    aspect = []
    for prim in parsed.primitives:
        positions = prim.positions
        if prim.has_indices and prim.indices.size >= 3:
            idx = prim.indices[: (prim.indices.size // 3) * 3]
            tri = positions[idx].reshape(-1, 3, 3)
        elif prim.vertex_count >= 3:
            usable = (prim.vertex_count // 3) * 3
            tri = positions[:usable].reshape(-1, 3, 3)
        else:
            continue
        if len(tri) > 4000:
            tri = tri[np.linspace(0, len(tri) - 1, 4000).astype(np.int64)]
        cross = np.cross(tri[:, 1, :] - tri[:, 0, :], tri[:, 2, :] - tri[:, 0, :])
        areas.append(np.linalg.norm(cross, axis=1) * 0.5)
        edge_a = np.linalg.norm(tri[:, 1, :] - tri[:, 0, :], axis=1)
        edge_b = np.linalg.norm(tri[:, 2, :] - tri[:, 0, :], axis=1)
        ratio = np.minimum(edge_a, edge_b) / np.maximum(np.maximum(edge_a, edge_b), 1e-9)
        aspect.append(ratio)
    areas_arr = np.concatenate(areas) if areas else np.zeros(1)
    aspect_arr = np.concatenate(aspect) if aspect else np.zeros(1)
    area_scale = float(np.max(areas_arr)) if areas_arr.size else 1.0
    area_hist = _normalised_histogram(np.sqrt(areas_arr / max(area_scale, 1e-12)), 0.0, 1.0, bins)
    aspect_hist = _normalised_histogram(aspect_arr, 0.0, 1.0, bins)
    return np.concatenate([height_hist, radial_hist, area_hist, aspect_hist])


def _skeleton_signature(parsed: ParsedGLB, bins: int = 8) -> np.ndarray:
    """Hierarchy depth/degree histograms plus normalised bone-length ratios."""

    bones = parsed.bones
    if not bones:
        return np.zeros(bins * 2 + 3, dtype=np.float64)
    depths = np.array([b.depth for b in bones], dtype=np.float64)
    degrees = np.array([b.child_count for b in bones], dtype=np.float64)
    lengths = np.array([b.world_length_m for b in bones], dtype=np.float64)
    non_zero = lengths[lengths > 1e-9]
    mean_len = float(np.mean(non_zero)) if non_zero.size else 1.0
    depth_hist = _normalised_histogram(depths, 0.0, max(float(depths.max()), 1.0), bins)
    degree_hist = _normalised_histogram(degrees, 0.0, max(float(degrees.max()), 1.0), bins)
    length_hist = _normalised_histogram(lengths / max(mean_len, 1e-9), 0.0, 4.0, bins)
    slots = sorted(parsed.humanoid_slots)
    slot_ratio = len(slots) / 55.0
    bone_ratio = min(parsed.bone_count / 500.0, 1.0)
    prism = float(np.mean(non_zero / max(mean_len, 1e-9))) if non_zero.size else 0.0
    return np.concatenate([depth_hist, degree_hist, length_hist, np.array([slot_ratio, bone_ratio, min(prism, 4.0) / 4.0])])


def _material_signature(parsed: ParsedGLB, asset_bytes: bytes) -> np.ndarray:
    """Material/primitive structure vector; texture bytes are hashed separately."""

    vec = [
        parsed.material_count / 64.0,
        parsed.mesh_count / 64.0,
        parsed.texture_count / 32.0,
        parsed.texture_bytes / (32.0 * 1024 * 1024),
        parsed.draw_calls / 128.0,
        parsed.triangle_count / 200_000.0,
        parsed.vertex_count / 200_000.0,
        parsed.morph_target_count / 256.0,
    ]
    return np.clip(np.array(vec, dtype=np.float64), 0.0, 1.0)


@dataclass
class AssetFingerprint:
    """Deterministic 3-modal fingerprint of a parsed asset."""

    mesh_spectral_hash: str
    mesh_vector: np.ndarray
    skeleton_hash: str
    skeleton_vector: np.ndarray
    material_hash: str
    material_vector: np.ndarray
    texture_hash: str
    asset_sha256: str
    bone_count: int
    humanoid_matched: int
    triangle_count: int


def _texture_byte_hash(parsed: ParsedGLB) -> str:
    digest = hashlib.sha256()
    for image in parsed.gltf.get("images", []) or []:
        bv_idx = image.get("bufferView")
        if bv_idx is None:
            continue
        bv = parsed.gltf["bufferViews"][int(bv_idx)]
        start = int(bv.get("byteOffset", 0))
        length = int(bv.get("byteLength", 0))
        digest.update(parsed.bin_chunk[start : start + length])
    return digest.hexdigest()


def extract_fingerprint(parsed: ParsedGLB, asset_bytes: bytes) -> AssetFingerprint:
    mesh_vec = _mesh_spectrum(parsed)
    skel_vec = _skeleton_signature(parsed)
    mat_vec = _material_signature(parsed, asset_bytes)
    texture_hash = _texture_byte_hash(parsed)
    mat_hash = hashlib.sha256(
        (texture_hash + "|" + _hash_vector(mat_vec) + f"|{parsed.material_count}|{parsed.mesh_count}").encode("utf-8")
    ).hexdigest()
    skel_hash = hashlib.sha256(
        (",".join(sorted(parsed.humanoid_slots)) + "|" + str(parsed.bone_count) + "|" + _hash_vector(skel_vec)).encode("utf-8")
    ).hexdigest()
    return AssetFingerprint(
        mesh_spectral_hash=hashlib.sha256(_hash_vector(mesh_vec).encode("utf-8")).hexdigest(),
        mesh_vector=mesh_vec,
        skeleton_hash=skel_hash,
        skeleton_vector=skel_vec,
        material_hash=mat_hash,
        material_vector=mat_vec,
        texture_hash=texture_hash,
        asset_sha256=hashlib.sha256(asset_bytes).hexdigest(),
        bone_count=parsed.bone_count,
        humanoid_matched=parsed.humanoid_matched,
        triangle_count=parsed.triangle_count,
    )


def _cosine(a: np.ndarray, b: np.ndarray) -> float:
    if a.size == 0 or b.size == 0 or a.size != b.size:
        return 0.0
    na = float(np.linalg.norm(a))
    nb = float(np.linalg.norm(b))
    if na < 1e-12 or nb < 1e-12:
        return 0.0
    return float(np.clip(np.dot(a, b) / (na * nb), 0.0, 1.0))


def _histogram_intersection(a: np.ndarray, b: np.ndarray) -> float:
    if a.size == 0 or a.size != b.size:
        return 0.0
    return float(np.clip(np.minimum(a, b).sum() / max(np.minimum(a.sum(), b.sum()), 1e-12), 0.0, 1.0))


def _slot_jaccard(parsed_a: Optional[ParsedGLB], parsed_b: Optional[ParsedGLB]) -> Optional[float]:
    if parsed_a is None or parsed_b is None:
        return None
    a = set(parsed_a.humanoid_slots)
    b = set(parsed_b.humanoid_slots)
    if not a and not b:
        return None
    return len(a & b) / float(len(a | b))


def fingerprint_similarity(
    fp_a: AssetFingerprint,
    fp_b: AssetFingerprint,
    parsed_a: Optional[ParsedGLB] = None,
    parsed_b: Optional[ParsedGLB] = None,
) -> float:
    """Weighted 3-modal similarity in ``[0, 1]``.

    Optional parsed models enable a humanoid-slot Jaccard boost, since the raw
    skeleton vector can be noisy when bone counts differ.
    """

    if fp_a.asset_sha256 == fp_b.asset_sha256:
        return 1.0
    mesh = 0.5 * _histogram_intersection(fp_a.mesh_vector, fp_b.mesh_vector) + 0.5 * _cosine(fp_a.mesh_vector, fp_b.mesh_vector)
    skel = 0.5 * _histogram_intersection(fp_a.skeleton_vector, fp_b.skeleton_vector) + 0.5 * _cosine(
        fp_a.skeleton_vector, fp_b.skeleton_vector
    )
    bone_ratio = min(fp_a.bone_count, fp_b.bone_count) / max(max(fp_a.bone_count, fp_b.bone_count), 1)
    skel = 0.75 * skel + 0.25 * bone_ratio
    jaccard = _slot_jaccard(parsed_a, parsed_b)
    if jaccard is not None:
        skel = 0.6 * skel + 0.4 * jaccard
    mat = 0.5 * _cosine(fp_a.material_vector, fp_b.material_vector)
    mat += 0.5 * (1.0 if fp_a.texture_hash == fp_b.texture_hash else 0.0)
    total = MESH_WEIGHT * mesh + SKELETON_WEIGHT * skel + MATERIAL_WEIGHT * mat
    return float(np.clip(total, 0.0, 1.0))


@dataclass
class L1Submission:
    """One reveal entering L1 verification and clustering."""

    uid: str
    miner_hotkey: str
    nonce: str
    commit_hash: str
    commit_ts: float
    asset_sha256: str
    asset_bytes: bytes
    parsed: Optional[ParsedGLB]
    fingerprint: AssetFingerprint


def _connected_components(n: int, edges: Iterable[Tuple[int, int]]) -> List[List[int]]:
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b in edges:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[max(ra, rb)] = min(ra, rb)
    groups: Dict[int, List[int]] = {}
    for idx in range(n):
        groups.setdefault(find(idx), []).append(idx)
    return [members for members in groups.values() if len(members) > 1]


def run_l1_batch(
    items: Sequence[L1Submission],
    public_corpus: Optional[Sequence[AssetFingerprint]] = None,
) -> Dict[str, L1Report]:
    """Verify reveals, compare against a public corpus, then cluster peers.

    Returns a mapping ``uid -> L1Report``. Late copies are rejected while the
    strictly earlier original keeps ``cluster_size = 1``; same-timestamp
    near-duplicates form a connected component of size ``m`` and every member
    receives ``sybil_multiplier(m)``.
    """

    corpus = list(public_corpus or [])
    reports: Dict[str, L1Report] = {}
    n = len(items)
    for item in items:
        expected = compute_commit_hash(item.asset_bytes, item.nonce, item.miner_hotkey)
        verified = expected == item.commit_hash
        sha_ok = hashlib.sha256(item.asset_bytes).hexdigest() == item.asset_sha256 or item.asset_sha256 == ""
        reasons: List[str] = []
        if not verified:
            reasons.append("L1:commit_hash_mismatch")
        if not sha_ok:
            reasons.append("L1:asset_sha256_mismatch")

        s_pub = 0.0
        for ref in corpus:
            s_pub = max(s_pub, fingerprint_similarity(item.fingerprint, ref))
        plagiarised = s_pub > TAU_PUB
        if plagiarised:
            reasons.append(f"L1:public_corpus:{s_pub:.4f}>{TAU_PUB}")

        reports[item.uid] = L1Report(
            passed=verified and sha_ok and not plagiarised,
            commit_verified=verified,
            asset_sha256=hashlib.sha256(item.asset_bytes).hexdigest(),
            mesh_spectral_hash=item.fingerprint.mesh_spectral_hash,
            skeleton_hash=item.fingerprint.skeleton_hash,
            material_hash=item.fingerprint.material_hash,
            s_pub=round(s_pub, 6),
            s_peer=0.0,
            late_copy_rejected=False,
            cluster_size=1,
            sybil_multiplier=1.0,
            plagiarism_slashed=plagiarised,
            reasons=reasons,
        )

    sim: Dict[Tuple[int, int], float] = {}
    for i in range(n):
        for k in range(i + 1, n):
            value = fingerprint_similarity(
                items[i].fingerprint,
                items[k].fingerprint,
                items[i].parsed,
                items[k].parsed,
            )
            sim[(i, k)] = value

    peer_edges: List[Tuple[int, int]] = []
    for (i, k), value in sim.items():
        if value <= TAU_PEER:
            continue
        peer_edges.append((i, k))
        reports[items[i].uid].s_peer = max(reports[items[i].uid].s_peer, round(value, 6))
        reports[items[k].uid].s_peer = max(reports[items[k].uid].s_peer, round(value, 6))

    # Resolve every near-duplicate connected component by commit order. This
    # handles chains (A <- B <- C) that a naive pairwise rule would leave
    # unpunished: within a component, the earliest timestamp bucket is the
    # original set (single honour, or a simultaneous Sybil cluster of size m);
    # everyone strictly later is a rejected late copy.
    for component in _connected_components(n, peer_edges):
        times = [items[idx].commit_ts for idx in component]
        earliest = min(times)
        originals = [idx for idx in component if abs(items[idx].commit_ts - earliest) <= SPECIAL_LATE_DELTA_S]
        late = [idx for idx in component if idx not in originals]
        if len(originals) == 1:
            original_uid = items[originals[0]].uid
            for idx in late:
                rep = reports[items[idx].uid]
                rep.late_copy_rejected = True
                rep.passed = False
                rep.reasons.append(f"L1:late_copy_of:{original_uid}")
        else:
            phi = sybil_multiplier(len(originals))
            for idx in originals:
                rep = reports[items[idx].uid]
                rep.cluster_size = len(originals)
                rep.sybil_multiplier = round(phi, 6)
            for idx in late:
                rep = reports[items[idx].uid]
                rep.late_copy_rejected = True
                rep.passed = False
                rep.reasons.append(
                    "L1:late_copy_of:" + ",".join(sorted(items[o].uid for o in originals))
                )

    return reports


def plagiarism_stake_slash() -> float:
    """Canonical application-layer stake slash ratio on public plagiarism."""

    return LAMBDA_PLAG
