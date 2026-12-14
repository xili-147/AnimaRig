"""Pure-Python GLB v2 / VRM binary parser and deterministic L0 schema gate.

Everything here is byte-exact and stdlib + numpy only: no external ``trimesh``
or ``pygltflib`` dependency is required (they are used only if a caller wants
an independent cross-check). The parser validates the GLB container, every
bufferView/accessor closure, rejects external URI dependencies, decompresses
no textures, and derives real geometry/material/skin statistics.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import struct
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

from subnet.config import TaskEnvelope
from subnet.schemas import L0Report

GLB_MAGIC = b"glTF"
GLB_VERSION = 2
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942

_COMPONENT_DTYPE: Dict[int, Any] = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
_COMPONENT_SIZE: Dict[int, int] = {k: int(np.dtype(v).itemsize) for k, v in _COMPONENT_DTYPE.items()}
_TYPE_COMPONENTS: Dict[str, int] = {
    "SCALAR": 1,
    "VEC2": 2,
    "VEC3": 3,
    "VEC4": 4,
    "MAT2": 4,
    "MAT3": 9,
    "MAT4": 16,
}


class GLBValidationError(ValueError):
    """Raised when a GLB container or its referenced buffers are not closed."""

    def __init__(self, reason: str, detail: str = "") -> None:
        self.reason = reason
        self.detail = detail
        super().__init__(f"{reason}: {detail}" if detail else reason)


@dataclass
class BoneInfo:
    """One skin joint node with hierarchy and humanoid-slot heuristics."""

    node_index: int
    name: str
    parent_index: Optional[int]
    depth: int
    child_count: int
    humanoid_slot: Optional[str]
    world_length_m: float
    rest_rotation: np.ndarray = field(default_factory=lambda: np.zeros(4))


@dataclass
class PrimitiveInfo:
    """One drawable glTF primitive with world-space bind/rest geometry."""

    mesh_index: int
    node_index: int
    primitive_index: int
    material_index: Optional[int]
    mode: int
    vertex_count: int
    triangle_count: int
    has_indices: bool
    has_skin: bool
    morph_target_count: int
    bbox_min: np.ndarray
    bbox_max: np.ndarray
    positions: np.ndarray
    indices: np.ndarray
    joints: Optional[np.ndarray] = None
    weights: Optional[np.ndarray] = None


@dataclass
class ParsedGLB:
    """Fully validated GLB payload with derived geometry, rig and budget stats."""

    data: bytes
    gltf: Dict[str, Any]
    bin_chunk: bytes
    byte_size: int
    bbox_min: np.ndarray
    bbox_max: np.ndarray
    height_m: float
    triangle_count: int
    vertex_count: int
    material_count: int
    mesh_count: int
    primitive_count: int
    draw_calls: int
    bone_count: int
    humanoid_matched: int
    humanoid_slots: Dict[str, int]
    blendshape_names: List[str]
    morph_target_count: int
    texture_count: int
    texture_bytes: int
    vram_estimate_mb: float
    primitives: List[PrimitiveInfo]
    bones: List[BoneInfo]
    nodes: List[Dict[str, Any]]
    world_transforms: Dict[int, np.ndarray]
    parent_of: Dict[int, int]
    joint_nodes: List[int]
    joint_bind_world: Dict[int, np.ndarray]
    node_skin: Dict[int, int]
    asset_extras: Dict[str, Any]
    extensions_used: List[str]
    asset_sha256: str


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _normalise_name(name: str) -> str:
    cleaned = re.sub(r"\$.*$", "", name or "")
    return cleaned.strip().lower()


def _name_tokens(name: str) -> List[str]:
    return [t for t in re.split(r"[^a-z0-9]+", _normalise_name(name)) if t]


def _side_of_tokens(tokens: Sequence[str]) -> Tuple[str, List[str]]:
    side = ""
    remaining: List[str] = []
    for tok in tokens:
        if tok in ("left", "l") and not side:
            side = "Left"
            continue
        if tok in ("right", "r") and not side:
            side = "Right"
            continue
        remaining.append(tok)
    if not side:
        joined = "".join(tokens)
        if joined.startswith("left"):
            side, remaining = "Left", [joined[4:]]
        elif joined.startswith("right"):
            side, remaining = "Right", [joined[5:]]
    return side, remaining


_AXIAL_SLOTS: Dict[str, str] = {
    "hips": "Hips",
    "hip": "Hips",
    "pelvis": "Hips",
    "spine": "Spine",
    "spine1": "Chest",
    "spine01": "Chest",
    "spine001": "Chest",
    "spine2": "UpperChest",
    "spine02": "UpperChest",
    "spine002": "UpperChest",
    "chest": "Chest",
    "upperchest": "UpperChest",
    "neck": "Neck",
    "head": "Head",
    "jaw": "Jaw",
    "eye": "Eye",
}

_SIDED_SLOTS: Dict[str, str] = {
    "shoulder": "Shoulder",
    "clavicle": "Shoulder",
    "upperarm": "UpperArm",
    "arm": "UpperArm",
    "lowerarm": "LowerArm",
    "forearm": "LowerArm",
    "hand": "Hand",
    "wrist": "Hand",
    "upperleg": "UpperLeg",
    "upleg": "UpperLeg",
    "thigh": "UpperLeg",
    "lowerleg": "LowerLeg",
    "leg": "LowerLeg",
    "shin": "LowerLeg",
    "calf": "LowerLeg",
    "foot": "Foot",
    "ankle": "Foot",
    "toe": "Toes",
    "toes": "Toes",
    "thumbproximal": "ThumbProximal",
    "thumbintermediate": "ThumbIntermediate",
    "thumbdistal": "ThumbDistal",
    "indexproximal": "IndexProximal",
    "indexintermediate": "IndexIntermediate",
    "indexdistal": "IndexDistal",
    "middleproximal": "MiddleProximal",
    "middleintermediate": "MiddleIntermediate",
    "middledistal": "MiddleDistal",
    "ringproximal": "RingProximal",
    "ringintermediate": "RingIntermediate",
    "ringdistal": "RingDistal",
    "littleproximal": "LittleProximal",
    "littleintermediate": "LittleIntermediate",
    "littledistal": "LittleDistal",
    "pinkyproximal": "LittleProximal",
    "pinkyintermediate": "LittleIntermediate",
    "pinkydistal": "LittleDistal",
}

_ACCESSORY_TOKENS = {
    "accessory",
    "ribbon",
    "pb",
    "physbone",
    "physbones",
    "hair",
    "cloth",
    "clothes",
    "skirt",
    "tail",
    "ear",
    "ears",
    "wing",
    "wings",
    "halo",
    "string",
    "root",
    "armature",
    "bone",
    "helper",
    "dummy",
    "mane",
    "braid",
    "ahoge",
    "accessories",
}


def match_humanoid_slot(name: str) -> Optional[str]:
    """Heuristic Unity/VRM Humanoid slot matcher for common export namings.

    Recognises Unity/VRM camel-case bones (``LeftUpperArm``, ``UpperArm.L``,
    ``UpperArm_L``), Blender/Rigify bones (``pelvis``, ``spine.001``,
    ``upper_arm.L``, ``shin.L``) and Mixamo-style names (``mixamorig:LeftArm``).
    Deliberately conservative: accessory/physbone/ribbon bones never map.
    """

    tokens = _name_tokens(name)
    if not tokens:
        return None
    lowered = [t for t in tokens if t not in ("mixamorig", "mixamorig1", "bip001", "bip01")]
    if any(t in _ACCESSORY_TOKENS for t in lowered):
        return None
    if any(t in ("nanimatedbuffer", "nanimatedb") for t in lowered):
        return None

    side, remaining = _side_of_tokens(lowered)
    if not remaining:
        return None

    if len(remaining) > 1 and remaining[0] == "f":
        remaining = remaining[1:]
    finger_stage = {"01": "proximal", "02": "intermediate", "03": "distal", "1": "proximal", "2": "intermediate", "3": "distal"}
    if remaining and remaining[-1] in finger_stage and remaining[0] in ("index", "middle", "ring", "little", "pinky", "thumb"):
        remaining = remaining[:-1] + [finger_stage[remaining[-1]]]

    base = "".join(remaining)
    if base in ("left", "right"):
        return None

    if side:
        suffix = _SIDED_SLOTS.get(base)
        if suffix is None and base in ("eye", "eyes"):
            suffix = "Eye"
        if suffix is None:
            return None
        return f"{side}{suffix}"

    slot = _AXIAL_SLOTS.get(base)
    if slot == "Eye":
        return None
    return slot


def _trs_matrix(node: Dict[str, Any]) -> np.ndarray:
    """Row-major 4x4 local matrix from a glTF node's TRS or matrix."""

    if "matrix" in node and node["matrix"] is not None:
        arr = np.asarray(node["matrix"], dtype=np.float64)
        if arr.size != 16:
            raise GLBValidationError("invalid_matrix", f"node {node.get('name', '')!r} matrix has {arr.size} entries")
        return arr.reshape(4, 4).T
    tx, ty, tz = (float(v) for v in node.get("translation", (0.0, 0.0, 0.0)))
    qx, qy, qz, qw = (float(v) for v in node.get("rotation", (0.0, 0.0, 0.0, 1.0)))
    sx, sy, sz = (float(v) for v in node.get("scale", (1.0, 1.0, 1.0)))
    norm = math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) or 1.0
    qx, qy, qz, qw = qx / norm, qy / norm, qz / norm, qw / norm
    rot = np.array(
        [
            [1.0 - 2.0 * (qy * qy + qz * qz), 2.0 * (qx * qy - qz * qw), 2.0 * (qx * qz + qy * qw)],
            [2.0 * (qx * qy + qz * qw), 1.0 - 2.0 * (qx * qx + qz * qz), 2.0 * (qy * qz - qx * qw)],
            [2.0 * (qx * qz - qy * qw), 2.0 * (qy * qz + qx * qw), 1.0 - 2.0 * (qx * qx + qy * qy)],
        ],
        dtype=np.float64,
    )
    out = np.eye(4, dtype=np.float64)
    out[:3, :3] = rot @ np.diag([sx, sy, sz])
    out[:3, 3] = (tx, ty, tz)
    return out


class _Container:
    """Validated GLB container: JSON tree + single BIN chunk."""

    def __init__(self, gltf: Dict[str, Any], bin_chunk: bytes, byte_size: int) -> None:
        self.gltf = gltf
        self.bin_chunk = bin_chunk
        self.byte_size = byte_size
        self.buffer_views: List[Dict[str, Any]] = list(gltf.get("bufferViews", []))
        self.accessors: List[Dict[str, Any]] = list(gltf.get("accessors", []))
        self._validate_buffers()
        self._validate_buffer_views()
        self._validate_accessors()

    # -- container closure -------------------------------------------------
    def _validate_buffers(self) -> None:
        buffers = list(self.gltf.get("buffers", []))
        if not buffers:
            raise GLBValidationError("missing_buffer", "GLB has no buffer")
        for idx, buf in enumerate(buffers):
            uri = buf.get("uri")
            if uri:
                raise GLBValidationError("external_uri", f"buffer {idx} depends on external URI {uri!r}")
            declared = int(buf.get("byteLength", -1))
            if declared < 0:
                raise GLBValidationError("missing_buffer", f"buffer {idx} has no byteLength")
            if declared > len(self.bin_chunk):
                raise GLBValidationError(
                    "buffer_overflow",
                    f"buffer {idx} declares {declared} bytes but BIN chunk has {len(self.bin_chunk)}",
                )
        if len(buffers) > 1:
            raise GLBValidationError("external_uri", f"GLB declares {len(buffers)} buffers; only a single embedded buffer is allowed")

    def _validate_buffer_views(self) -> None:
        total = int(self.gltf["buffers"][0]["byteLength"])
        for idx, bv in enumerate(self.buffer_views):
            if bv.get("buffer", 0) != 0:
                raise GLBValidationError("external_uri", f"bufferView {idx} points at buffer {bv.get('buffer')}")
            off = int(bv.get("byteOffset", 0))
            length = int(bv.get("byteLength", -1))
            if off < 0 or length < 0:
                raise GLBValidationError("buffer_view_bounds", f"bufferView {idx} has negative offset/length")
            if off + length > total:
                raise GLBValidationError(
                    "buffer_view_bounds",
                    f"bufferView {idx} [{off}, {off + length}) exceeds buffer length {total}",
                )

    def _validate_accessors(self) -> None:
        for idx, acc in enumerate(self.accessors):
            ctype = int(acc.get("componentType", -1))
            if ctype not in _COMPONENT_DTYPE:
                raise GLBValidationError("accessor_component", f"accessor {idx} has unsupported componentType {ctype}")
            atype = acc.get("type")
            if atype not in _TYPE_COMPONENTS:
                raise GLBValidationError("accessor_type", f"accessor {idx} has unsupported type {atype!r}")
            count = int(acc.get("count", -1))
            if count < 0:
                raise GLBValidationError("accessor_count", f"accessor {idx} has negative count")
            ncomp = _TYPE_COMPONENTS[atype]
            csize = _COMPONENT_SIZE[ctype]
            elem = ncomp * csize
            bv_idx = acc.get("bufferView")
            if bv_idx is None:
                if acc.get("sparse") is None:
                    if count:
                        raise GLBValidationError("accessor_bounds", f"accessor {idx} has no bufferView and no sparse data")
                    continue
            else:
                if not isinstance(bv_idx, int) or bv_idx < 0 or bv_idx >= len(self.buffer_views):
                    raise GLBValidationError("accessor_bounds", f"accessor {idx} references missing bufferView {bv_idx}")
                bv = self.buffer_views[bv_idx]
                bv_len = int(bv.get("byteLength", 0))
                acc_off = int(acc.get("byteOffset", 0))
                stride = int(bv.get("byteStride") or elem)
                if stride < elem:
                    raise GLBValidationError("accessor_stride", f"accessor {idx} byteStride {stride} < element size {elem}")
                if count > 0:
                    need = acc_off + stride * (count - 1) + elem
                    if acc_off < 0 or need > bv_len:
                        raise GLBValidationError(
                            "accessor_bounds",
                            f"accessor {idx} needs {need} bytes of bufferView {bv_idx} (len {bv_len})",
                        )
            sparse = acc.get("sparse")
            if sparse:
                self._validate_sparse(idx, sparse, ncomp, csize)

    def _validate_sparse(self, idx: int, sparse: Dict[str, Any], ncomp: int, csize: int) -> None:
        n_sparse = int(sparse.get("count", 0))
        for key in ("indices", "values"):
            sub = sparse.get(key) or {}
            bv_idx = sub.get("bufferView")
            if bv_idx is None or bv_idx >= len(self.buffer_views):
                raise GLBValidationError("sparse_bounds", f"accessor {idx} sparse {key} has no bufferView")
            bv_len = int(self.buffer_views[bv_idx].get("byteLength", 0))
            if key == "indices":
                isize = _COMPONENT_SIZE.get(int(sub.get("componentType", 5121)))
                if isize is None:
                    raise GLBValidationError("sparse_bounds", f"accessor {idx} sparse indices componentType invalid")
                need = int(sub.get("byteOffset", 0)) + n_sparse * isize
            else:
                need = int(sub.get("byteOffset", 0)) + n_sparse * ncomp * csize
            if need > bv_len:
                raise GLBValidationError("sparse_bounds", f"accessor {idx} sparse {key} needs {need} > {bv_len}")

    # -- accessor reads ----------------------------------------------------
    def read_accessor(self, index: int) -> np.ndarray:
        if index < 0 or index >= len(self.accessors):
            raise GLBValidationError("accessor_bounds", f"accessor index {index} out of range")
        acc = self.accessors[index]
        ctype = int(acc["componentType"])
        dtype = np.dtype(_COMPONENT_DTYPE[ctype])
        ncomp = _TYPE_COMPONENTS[acc["type"]]
        count = int(acc.get("count", 0))
        normalized = bool(acc.get("normalized", False))

        if count == 0:
            return np.zeros((0, ncomp), dtype=np.float64)

        bv_idx = acc.get("bufferView")
        if bv_idx is None:
            values = np.zeros((count, ncomp), dtype=np.float64)
        else:
            bv = self.buffer_views[bv_idx]
            base = int(bv.get("byteOffset", 0)) + int(acc.get("byteOffset", 0))
            stride = int(bv.get("byteStride") or ncomp * dtype.itemsize)
            span = stride * (count - 1) + ncomp * dtype.itemsize
            raw = self.bin_chunk[base : base + span]
            if len(raw) < span:
                raise GLBValidationError("accessor_bounds", f"accessor {index} truncated in BIN chunk")
            if stride == ncomp * dtype.itemsize:
                values = np.frombuffer(raw, dtype=dtype, count=count * ncomp).reshape(count, ncomp)
            else:
                values = np.lib.stride_tricks.as_strided(
                    np.frombuffer(raw, dtype=np.uint8),
                    shape=(count, ncomp * dtype.itemsize),
                    strides=(stride, 1),
                ).copy().view(dtype).reshape(count, ncomp)
            if normalized and dtype.kind in "iu":
                denom = float(np.iinfo(dtype).max)
                values = values.astype(np.float64) / denom
            else:
                values = values.astype(np.float64, copy=False)

        sparse = acc.get("sparse")
        if sparse:
            values = values.copy()
            n_sparse = int(sparse.get("count", 0))
            idx_sub = sparse["indices"]
            idx_bv = self.buffer_views[int(idx_sub["bufferView"])]
            idx_dtype = np.dtype(_COMPONENT_DTYPE[int(idx_sub["componentType"])])
            idx_base = int(idx_bv.get("byteOffset", 0)) + int(idx_sub.get("byteOffset", 0))
            idx_raw = np.frombuffer(self.bin_chunk[idx_base : idx_base + n_sparse * idx_dtype.itemsize], dtype=idx_dtype)
            val_sub = sparse["values"]
            val_bv = self.buffer_views[int(val_sub["bufferView"])]
            val_base = int(val_bv.get("byteOffset", 0)) + int(val_sub.get("byteOffset", 0))
            val_span = n_sparse * ncomp * dtype.itemsize
            val_raw = self.bin_chunk[val_base : val_base + val_span]
            val_arr = np.frombuffer(val_raw, dtype=dtype, count=n_sparse * ncomp).reshape(n_sparse, ncomp).astype(np.float64)
            if normalized and dtype.kind in "iu":
                val_arr = val_arr / float(np.iinfo(dtype).max)
            for row in range(n_sparse):
                values[int(idx_raw[row])] = val_arr[row]
        return values

    def read_matrices(self, index: int) -> np.ndarray:
        flat = self.read_accessor(index)
        return flat.reshape(-1, 4, 4).transpose(0, 2, 1)


def _split_glb_container(data: bytes) -> Tuple[Dict[str, Any], bytes]:
    """Validate the GLB v2 chunk framing and return (JSON, BIN chunk)."""

    if len(data) < 20:
        raise GLBValidationError("truncated", f"payload is only {len(data)} bytes")
    magic, version, total = struct.unpack_from("<4sII", data, 0)
    if magic != GLB_MAGIC:
        raise GLBValidationError("bad_magic", f"expected b'glTF', got {magic!r}")
    if version != GLB_VERSION:
        raise GLBValidationError("bad_version", f"expected GLB v2, got v{version}")
    if total != len(data):
        raise GLBValidationError("length_mismatch", f"header length {total} != actual {len(data)}")

    offset = 12
    json_chunk: Optional[bytes] = None
    bin_chunk = b""
    seen_bin = False
    while offset < total:
        if offset + 8 > total:
            raise GLBValidationError("chunk_bounds", f"chunk header at {offset} overruns payload")
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        start = offset + 8
        end = start + chunk_len
        if end > total:
            raise GLBValidationError("chunk_bounds", f"chunk at {offset} declares {chunk_len} bytes past EOF")
        payload = data[start:end]
        if chunk_type == CHUNK_JSON:
            if json_chunk is not None:
                raise GLBValidationError("duplicate_json", "more than one JSON chunk")
            json_chunk = payload
        elif chunk_type == CHUNK_BIN:
            if seen_bin:
                raise GLBValidationError("duplicate_bin", "more than one BIN chunk")
            seen_bin = True
            bin_chunk = payload
        offset = end
        if chunk_len % 4 != 0:
            raise GLBValidationError("chunk_alignment", f"chunk at {offset} has non-4-byte length {chunk_len}")

    if json_chunk is None:
        raise GLBValidationError("missing_json", "GLB has no JSON chunk")
    try:
        gltf = json.loads(json_chunk.decode("utf-8").rstrip("\x00 "))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise GLBValidationError("bad_json", str(exc)) from exc
    if not isinstance(gltf, dict):
        raise GLBValidationError("bad_json", "top-level JSON is not an object")
    asset = gltf.get("asset") or {}
    if str(asset.get("version", "")) != "2.0":
        raise GLBValidationError("bad_asset_version", f"asset.version is {asset.get('version')!r}")
    return gltf, bin_chunk


def _world_transforms(nodes: Sequence[Dict[str, Any]]) -> Tuple[Dict[int, np.ndarray], Dict[int, int]]:
    """Compute world matrices with cycle detection; returns (world, parent_of)."""

    parent_of: Dict[int, int] = {}
    for idx, node in enumerate(nodes):
        for child in node.get("children", []) or []:
            if not isinstance(child, int) or child < 0 or child >= len(nodes):
                raise GLBValidationError("bad_child", f"node {idx} references missing child {child}")
            if child in parent_of:
                raise GLBValidationError("multi_parent", f"node {child} has multiple parents")
            parent_of[child] = idx

    world: Dict[int, np.ndarray] = {}

    def resolve(idx: int, chain: Tuple[int, ...]) -> np.ndarray:
        if idx in world:
            return world[idx]
        if idx in chain:
            raise GLBValidationError("hierarchy_cycle", f"cycle through node {idx}")
        local = _trs_matrix(nodes[idx])
        parent = parent_of.get(idx)
        if parent is None:
            world[idx] = local
        else:
            world[idx] = resolve(parent, chain + (idx,)) @ local
        return world[idx]

    for idx in range(len(nodes)):
        resolve(idx, ())
    return world, parent_of


def _primitive_triangles(mode: int, index_count: int, vertex_count: int) -> int:
    if mode == 4:
        return (index_count if index_count else vertex_count) // 3
    if mode == 5:
        return max(0, (index_count if index_count else vertex_count) - 2)
    if mode == 6:
        return max(0, (index_count if index_count else vertex_count) - 2)
    return 0


def _texture_payload_size(container: _Container, gltf: Dict[str, Any]) -> Tuple[int, int]:
    """Return (embedded image count, total embedded image bytes)."""

    bvs = container.buffer_views
    total = 0
    embedded = 0
    for image in gltf.get("images", []) or []:
        uri = image.get("uri")
        if uri:
            raise GLBValidationError("external_uri", f"image depends on external URI {uri!r}")
        bv_idx = image.get("bufferView")
        if bv_idx is None or not isinstance(bv_idx, int) or bv_idx < 0 or bv_idx >= len(bvs):
            raise GLBValidationError("image_bounds", f"image has no valid bufferView ({bv_idx})")
        total += int(bvs[bv_idx].get("byteLength", 0))
        embedded += 1
    return embedded, total


def _collect_blendshape_names(gltf: Dict[str, Any], meshes: Sequence[Dict[str, Any]]) -> Tuple[List[str], int]:
    names: List[str] = []
    seen = set()
    morph_total = 0
    for mesh in meshes:
        target_names = (mesh.get("extras") or {}).get("targetNames") or []
        for prim in mesh.get("primitives", []) or []:
            targets = prim.get("targets") or []
            morph_total += len(targets)
            prim_names = (prim.get("extras") or {}).get("targetNames") or target_names
            for i, _ in enumerate(targets):
                if i < len(prim_names) and prim_names[i] not in seen:
                    seen.add(prim_names[i])
                    names.append(str(prim_names[i]))
    extra = (gltf.get("extras") or {}).get("targetNames") or []
    for name in extra:
        if name not in seen:
            seen.add(name)
            names.append(str(name))
    return names, morph_total


def _estimate_vram_mb(container: _Container, texture_bytes: int, texture_count: int) -> float:
    """Deterministic GPU texture-memory estimate for embedded images.

    Real GLB/VRM uploads are block-compressed (BC7 = 1 byte per pixel), not raw
    RGBA8. We read PNG/JPEG headers to recover the decoded dimensions, size
    them at 8 bpp, and add the standard 4/3 mip-chain factor.
    Unknown/unparsable formats fall back to 4x their compressed byte size.
    """

    if texture_count == 0:
        return 0.0
    decoded = 0
    for image in container.gltf.get("images", []) or []:
        bv_idx = image.get("bufferView")
        if bv_idx is None:
            continue
        bv = container.buffer_views[int(bv_idx)]
        start = int(bv.get("byteOffset", 0))
        length = int(bv.get("byteLength", 0))
        raw = container.bin_chunk[start : start + length]
        dims = _png_dimensions(raw) or _jpeg_dimensions(raw)
        if dims:
            decoded += dims[0] * dims[1]
        else:
            decoded += length * 4
    return decoded * (4.0 / 3.0) / (1024.0 * 1024.0)


def _png_dimensions(raw: bytes) -> Optional[Tuple[int, int]]:
    if len(raw) < 24 or raw[:8] != b"\x89PNG\r\n\x1a\n" or raw[12:16] != b"IHDR":
        return None
    width, height = struct.unpack(">II", raw[16:24])
    return int(width), int(height)


def _jpeg_dimensions(raw: bytes) -> Optional[Tuple[int, int]]:
    if len(raw) < 4 or raw[:2] != b"\xff\xd8":
        return None
    idx = 2
    limit = len(raw) - 9
    while idx < limit:
        if raw[idx] != 0xFF:
            idx += 1
            continue
        marker = raw[idx + 1]
        if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
            idx += 2
            continue
        seg_len = struct.unpack(">H", raw[idx + 2 : idx + 4])[0]
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            height, width = struct.unpack(">HH", raw[idx + 5 : idx + 9])
            return int(width), int(height)
        idx += 2 + seg_len
    return None


def _skin_bind_world(container: _Container, gltf: Dict[str, Any], nodes: Sequence[Dict[str, Any]], world: Dict[int, np.ndarray]) -> Tuple[List[int], Dict[int, np.ndarray]]:
    """Return unique joint node ids and their bind-pose world matrices.

    glTF skinning is ``skinMatrix = (world * inverseBindMatrix)`` in column
    vector convention, so ``inverseBindMatrix`` maps bind-pose world space to
    joint-local space. ``inverse(IBM)`` is therefore the joint's *bind* world
    transform. The node-hierarchy world transform is the *rest* pose, which may
    legitimately differ (A-pose export); we keep both.
    """

    joint_order: List[int] = []
    bind_world: Dict[int, np.ndarray] = {}
    for skin in gltf.get("skins", []) or []:
        ibm_idx = skin.get("inverseBindMatrices")
        joints = list(skin.get("joints", []) or [])
        for joint in joints:
            if not isinstance(joint, int) or joint < 0 or joint >= len(nodes):
                raise GLBValidationError("bad_joint", f"skin references missing joint node {joint}")
        if ibm_idx is not None:
            ibms = container.read_matrices(int(ibm_idx))
            if len(ibms) < len(joints):
                raise GLBValidationError("skin_bounds", f"IBM accessor has {len(ibms)} matrices for {len(joints)} joints")
            for k, joint in enumerate(joints):
                try:
                    inv = np.linalg.inv(ibms[k])
                except np.linalg.LinAlgError:
                    raise GLBValidationError("degenerate_bind", f"joint {joint} has singular inverseBindMatrix") from None
                if not np.all(np.isfinite(inv)):
                    raise GLBValidationError("degenerate_bind", f"joint {joint} has non-finite bind matrix")
                bind_world[joint] = inv
        else:
            for joint in joints:
                bind_world[joint] = world[joint]
        for joint in joints:
            if joint not in joint_order:
                joint_order.append(joint)
    return joint_order, bind_world


def _bone_infos(
    nodes: Sequence[Dict[str, Any]],
    parent_of: Dict[int, int],
    world: Dict[int, np.ndarray],
    joint_nodes: Sequence[int],
) -> Tuple[List[BoneInfo], int, Dict[str, int]]:
    joint_set = set(joint_nodes)
    depth_cache: Dict[int, int] = {}

    def depth_of(idx: int) -> int:
        if idx in depth_cache:
            return depth_cache[idx]
        parent = parent_of.get(idx)
        depth_cache[idx] = 0 if parent is None else depth_of(parent) + 1
        return depth_cache[idx]

    bones: List[BoneInfo] = []
    slots: Dict[str, int] = {}
    for node_idx in joint_nodes:
        node = nodes[node_idx]
        parent = parent_of.get(node_idx)
        origin = world[node_idx][:3, 3]
        length = 0.0
        if parent is not None:
            length = float(np.linalg.norm(origin - world[parent][:3, 3]))
        else:
            children = [c for c in node.get("children", []) or [] if c in joint_set]
            if children:
                length = float(
                    np.mean([np.linalg.norm(world[c][:3, 3] - origin) for c in children])
                )
        slot = match_humanoid_slot(str(node.get("name", "")))
        if slot is not None and slot not in slots:
            slots[slot] = node_idx
        rot = np.asarray(node.get("rotation", (0.0, 0.0, 0.0, 1.0)), dtype=np.float64)
        bones.append(
            BoneInfo(
                node_index=node_idx,
                name=str(node.get("name", f"joint_{node_idx}")),
                parent_index=parent,
                depth=depth_of(node_idx),
                child_count=sum(1 for c in node.get("children", []) or [] if c in joint_set),
                humanoid_slot=slot,
                world_length_m=length,
                rest_rotation=rot,
            )
        )
    return bones, len(slots), slots


def parse_glb_bytes(data: bytes) -> ParsedGLB:
    """Parse and fully validate a GLB v2 payload.

    Raises :class:`GLBValidationError` for any container, URI, buffer closure,
    accessor or hierarchy defect. Never touches the network and never decodes
    image codecs.
    """

    gltf, bin_chunk = _split_glb_container(data)
    container = _Container(gltf, bin_chunk, len(data))
    nodes: List[Dict[str, Any]] = list(gltf.get("nodes", []) or [])
    meshes: List[Dict[str, Any]] = list(gltf.get("meshes", []) or [])
    world, parent_of = _world_transforms(nodes)

    for mesh_idx, mesh in enumerate(meshes):
        prims = mesh.get("primitives")
        if not prims:
            raise GLBValidationError("empty_mesh", f"mesh {mesh_idx} has no primitives")
        for prim_idx, prim in enumerate(prims):
            attrs = prim.get("attributes") or {}
            if "POSITION" not in attrs:
                raise GLBValidationError("missing_position", f"mesh {mesh_idx} primitive {prim_idx} has no POSITION")
            mode = int(prim.get("mode", 4))
            if mode not in (0, 1, 2, 3, 4, 5, 6):
                raise GLBValidationError("bad_mode", f"mesh {mesh_idx} primitive {prim_idx} has mode {mode}")

    textures, texture_bytes = _texture_payload_size(container, gltf)
    blend_names, morph_total = _collect_blendshape_names(gltf, meshes)

    joint_nodes, joint_bind_world = _skin_bind_world(container, gltf, nodes, world)
    bones, humanoid_matched, humanoid_slots = _bone_infos(nodes, parent_of, world, joint_nodes)

    node_skin: Dict[int, int] = {}
    for idx, node in enumerate(nodes):
        if "skin" in node and node["skin"] is not None:
            skin_idx = int(node["skin"])
            if skin_idx < 0 or skin_idx >= len(gltf.get("skins", []) or []):
                raise GLBValidationError("bad_skin", f"node {idx} references missing skin {skin_idx}")
            node_skin[idx] = skin_idx

    primitives: List[PrimitiveInfo] = []
    bbox_min = np.full(3, np.inf)
    bbox_max = np.full(3, -np.inf)
    triangle_count = 0
    vertex_count = 0
    materials_used = set()
    draw_calls = 0
    mesh_instance_count = 0

    for node_idx, node in enumerate(nodes):
        if "mesh" not in node or node["mesh"] is None:
            continue
        mesh_idx = int(node["mesh"])
        if mesh_idx < 0 or mesh_idx >= len(meshes):
            raise GLBValidationError("bad_mesh", f"node {node_idx} references missing mesh {mesh_idx}")
        mesh_instance_count += 1
        node_world = world[node_idx]

        for prim_idx, prim in enumerate(meshes[mesh_idx].get("primitives", []) or []):
            attrs = prim.get("attributes") or {}
            pos_idx = int(attrs["POSITION"])
            positions = container.read_accessor(pos_idx)
            if positions.size and positions.shape[1] != 3:
                raise GLBValidationError("bad_position", f"POSITION accessor {pos_idx} is not VEC3")
            if not np.all(np.isfinite(positions)):
                raise GLBValidationError("non_finite", f"POSITION accessor {pos_idx} has NaN/Inf")
            acc_min = container.accessors[pos_idx].get("min")
            acc_max = container.accessors[pos_idx].get("max")
            if positions.size:
                actual_min = positions.min(axis=0)
                actual_max = positions.max(axis=0)
                if acc_min is not None and acc_max is not None:
                    declared_min = np.asarray(acc_min, dtype=np.float64)[:3]
                    declared_max = np.asarray(acc_max, dtype=np.float64)[:3]
                    tol = 1e-4 + 1e-5 * float(np.max(np.abs(actual_max - actual_min)))
                    if np.any(actual_min < declared_min - tol) or np.any(actual_max > declared_max + tol):
                        raise GLBValidationError(
                            "accessor_bounds",
                            f"POSITION accessor {pos_idx} data exceeds its declared min/max",
                        )

            homogeneous = np.concatenate([positions, np.ones((len(positions), 1))], axis=1)
            world_positions = (homogeneous @ node_world.T)[:, :3]
            if world_positions.size:
                bbox_min = np.minimum(bbox_min, world_positions.min(axis=0))
                bbox_max = np.maximum(bbox_max, world_positions.max(axis=0))

            if "indices" in prim and prim["indices"] is not None:
                indices = container.read_accessor(int(prim["indices"])).reshape(-1).astype(np.int64)
                if indices.size and (indices.min() < 0 or indices.max() >= len(positions)):
                    raise GLBValidationError(
                        "index_out_of_range",
                        f"mesh {mesh_idx} primitive {prim_idx} index range [{indices.min()}, {indices.max()}] vs {len(positions)} vertices",
                    )
                has_indices = True
            else:
                indices = np.arange(len(positions), dtype=np.int64)
                has_indices = False

            mode = int(prim.get("mode", 4))
            tri = _primitive_triangles(mode, int(indices.size) if has_indices else 0, len(positions))
            triangle_count += tri
            vertex_count += int(len(positions))
            draw_calls += 1

            has_skin = "WEIGHTS_0" in attrs and "JOINTS_0" in attrs
            joints_arr: Optional[np.ndarray] = None
            weights_arr: Optional[np.ndarray] = None
            if has_skin:
                joints_arr = container.read_accessor(int(attrs["JOINTS_0"])).astype(np.int64)
                weights_arr = container.read_accessor(int(attrs["WEIGHTS_0"]))
                if joints_arr.shape != weights_arr.shape:
                    raise GLBValidationError(
                        "skin_shape",
                        f"mesh {mesh_idx} primitive {prim_idx} JOINTS_0/WEIGHTS_0 shape mismatch",
                    )
                if joints_arr.size and joints_arr.min() < 0:
                    raise GLBValidationError("joint_out_of_range", f"mesh {mesh_idx} primitive {prim_idx} has negative joint index")
                if joints_arr.size:
                    max_joint = max(int(joints_arr.max()), 0)
                    total_joints = max((len(s.get("joints", [])) for s in gltf.get("skins", []) or []), default=0)
                    if max_joint >= total_joints and np.any(weights_arr > 0):
                        raise GLBValidationError(
                            "joint_out_of_range",
                            f"mesh {mesh_idx} primitive {prim_idx} JOINTS_0 max {max_joint} >= {total_joints} joints",
                        )

            material_idx = prim.get("material")
            if material_idx is not None:
                if int(material_idx) >= len(gltf.get("materials", []) or []):
                    raise GLBValidationError("bad_material", f"mesh {mesh_idx} primitive {prim_idx} references missing material")
                materials_used.add(int(material_idx))

            targets = prim.get("targets") or []
            primitives.append(
                PrimitiveInfo(
                    mesh_index=mesh_idx,
                    node_index=node_idx,
                    primitive_index=prim_idx,
                    material_index=int(material_idx) if material_idx is not None else None,
                    mode=mode,
                    vertex_count=int(len(positions)),
                    triangle_count=int(tri),
                    has_indices=has_indices,
                    has_skin=has_skin,
                    morph_target_count=len(targets),
                    bbox_min=world_positions.min(axis=0) if world_positions.size else np.zeros(3),
                    bbox_max=world_positions.max(axis=0) if world_positions.size else np.zeros(3),
                    positions=world_positions,
                    indices=indices,
                    joints=joints_arr,
                    weights=weights_arr,
                )
            )

    if not primitives:
        raise GLBValidationError("no_geometry", "GLB contains no mesh primitives")
    if not np.all(np.isfinite(bbox_min)) or not np.all(np.isfinite(bbox_max)):
        raise GLBValidationError("no_geometry", "GLB geometry has no finite extent")

    height = float(bbox_max[1] - bbox_min[1])
    vram = _estimate_vram_mb(container, texture_bytes, textures)
    asset_extras = dict(gltf.get("extras") or {})

    return ParsedGLB(
        data=data,
        gltf=gltf,
        bin_chunk=bin_chunk,
        byte_size=len(data),
        bbox_min=bbox_min,
        bbox_max=bbox_max,
        height_m=height,
        triangle_count=int(triangle_count),
        vertex_count=int(vertex_count),
    # Count declared glTF materials (the asset's authored material slots), not
    # just the subset referenced by primitives.
    material_count=len(gltf.get("materials", []) or []),
        mesh_count=int(mesh_instance_count),
        primitive_count=len(primitives),
        draw_calls=int(draw_calls),
        bone_count=len(joint_nodes),
        humanoid_matched=humanoid_matched,
        humanoid_slots=humanoid_slots,
        blendshape_names=blend_names,
        morph_target_count=int(morph_total),
        texture_count=textures,
        texture_bytes=int(texture_bytes),
        vram_estimate_mb=vram,
        primitives=primitives,
        bones=bones,
        nodes=nodes,
        world_transforms=world,
        parent_of=parent_of,
        joint_nodes=joint_nodes,
        joint_bind_world=joint_bind_world,
        node_skin=node_skin,
        asset_extras=asset_extras,
        extensions_used=list(gltf.get("extensionsUsed", []) or []),
        asset_sha256=_sha256(data),
    )


def run_l0_audit(data: bytes, envelope: TaskEnvelope) -> Tuple[L0Report, Optional[ParsedGLB]]:
    """Run the deterministic L0 container/topology/scale gate.

    Returns ``(report, parsed)``; ``parsed`` is ``None`` only when the payload
    failed to parse, so callers can short-circuit L1/L2 without re-parsing.
    """

    try:
        parsed = parse_glb_bytes(data)
    except GLBValidationError as exc:
        report = L0Report(
            passed=False,
            byte_size=len(data),
            buffer_closed=False,
            reasons=[f"L0:{exc.reason}:{exc.detail}" if exc.detail else f"L0:{exc.reason}"],
        )
        return report, None

    reasons: List[str] = []
    if parsed.height_m < envelope.min_height_m:
        reasons.append(
            f"L0:height_below_min:{parsed.height_m:.3f}m<{envelope.min_height_m:.3f}m"
        )
    if parsed.height_m > envelope.max_height_m:
        reasons.append(
            f"L0:height_above_max:{parsed.height_m:.3f}m>{envelope.max_height_m:.3f}m"
        )
    if parsed.triangle_count > envelope.max_triangles:
        reasons.append(f"L0:triangles:{parsed.triangle_count}>{envelope.max_triangles}")
    if parsed.draw_calls > envelope.max_draw_calls:
        reasons.append(f"L0:draw_calls:{parsed.draw_calls}>{envelope.max_draw_calls}")
    if parsed.vram_estimate_mb > envelope.max_vram_mb:
        reasons.append(
            f"L0:vram_mb:{parsed.vram_estimate_mb:.2f}>{envelope.max_vram_mb:.2f}"
        )
    if parsed.bone_count < envelope.min_bones:
        reasons.append(f"L0:bones:{parsed.bone_count}<{envelope.min_bones}")
    if parsed.humanoid_matched < envelope.min_humanoid_bones:
        reasons.append(
            f"L0:humanoid_bones:{parsed.humanoid_matched}<{envelope.min_humanoid_bones}"
        )
    if len(parsed.blendshape_names) < envelope.min_blendshapes:
        reasons.append(
            f"L0:blendshapes:{len(parsed.blendshape_names)}<{envelope.min_blendshapes}"
        )

    report = L0Report(
        passed=not reasons,
        byte_size=parsed.byte_size,
        buffer_closed=True,
        height_m=round(parsed.height_m, 6),
        bbox_min=tuple(float(v) for v in parsed.bbox_min),
        bbox_max=tuple(float(v) for v in parsed.bbox_max),
        triangle_count=parsed.triangle_count,
        vertex_count=parsed.vertex_count,
        material_count=parsed.material_count,
        mesh_count=parsed.mesh_count,
        bone_count=parsed.bone_count,
        humanoid_matched=parsed.humanoid_matched,
        blendshape_count=len(parsed.blendshape_names),
        texture_count=parsed.texture_count,
        vram_estimate_mb=round(parsed.vram_estimate_mb, 4),
        reasons=reasons,
    )
    return report, parsed


def load_glb_file(path: str) -> ParsedGLB:
    """Convenience file loader used by the pipeline and tests."""

    with open(path, "rb") as handle:
        return parse_glb_bytes(handle.read())
