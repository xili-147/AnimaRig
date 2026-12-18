"""Deterministic tests for the AnimaRig L0/L1/L2 audit engine.

All fixtures are generated CC0 GLBs (``subnet/test_assets``) so the suite runs
unchanged on GitHub/CI. The BOOTH showcase cross-check is skipped automatically
when those licensed ``.glb`` files are not present locally.
"""

from __future__ import annotations

import base64
import hashlib
import json
import math
import os
import sys
import unittest

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from sim.mechanism_sim import BETA, BOND_SUB, GAMMA, LAMBDA_PLAG, TAU_PEER, TAU_PUB, final_score, sybil_multiplier
from subnet.audit import AuditEngine, parse_glb_bytes, run_l0_audit
from subnet.audit.l0_loader import match_humanoid_slot
from subnet.audit.l1_fingerprint import (
    L1Submission,
    compute_commit_hash,
    extract_fingerprint,
    fingerprint_similarity,
    run_l1_batch,
)
from subnet.audit.l2_metrics import compute_l2_metrics, run_l2_audit, scaled_tech_quality
from subnet.config import TASK_ENVELOPES, get_envelope
from subnet.schemas import MinerAssetResponse

ASSET_DIR = os.path.join(REPO_ROOT, "subnet", "test_assets")
SHOWCASE_DIR = os.path.join(REPO_ROOT, "showcase", "models")
HONEST = os.path.join(ASSET_DIR, "honest_rig.glb")
CLIPPING = os.path.join(ASSET_DIR, "clipping_lazy.glb")
CLONE = os.path.join(ASSET_DIR, "plagiarist_clone.glb")
INVALID = os.path.join(ASSET_DIR, "invalid_schema.glb")
MANIFEST = os.path.join(ASSET_DIR, "manifest.json")


def _read(path: str) -> bytes:
    with open(path, "rb") as handle:
        return handle.read()


def _response(data: bytes, nonce: str = "n0nce", hotkey: str = "hk", commit_ts: float = 0.0) -> MinerAssetResponse:
    return MinerAssetResponse(
        task_id="t1",
        miner_hotkey=hotkey,
        asset_id="asset",
        filename="asset.glb",
        nonce=nonce,
        commit_hash=compute_commit_hash(data, nonce, hotkey),
        commit_ts=commit_ts,
        asset_sha256=hashlib.sha256(data).hexdigest(),
        asset_b64=base64.b64encode(data).decode("ascii"),
    )


def _submission(data: bytes, uid: str, commit_ts: float = 0.0, hotkey: str = "hk") -> L1Submission:
    parsed = parse_glb_bytes(data)
    return L1Submission(
        uid=uid,
        miner_hotkey=hotkey,
        nonce=f"nonce-{uid}",
        commit_hash=compute_commit_hash(data, f"nonce-{uid}", hotkey),
        commit_ts=commit_ts,
        asset_sha256=hashlib.sha256(data).hexdigest(),
        asset_bytes=data,
        parsed=parsed,
        fingerprint=extract_fingerprint(parsed, data),
    )


class FixtureIntegrityTests(unittest.TestCase):
    def test_fixtures_exist_and_manifest_matches_bytes(self):
        self.assertTrue(os.path.exists(MANIFEST), "run scripts/generate_test_assets.py")
        with open(MANIFEST, encoding="utf-8") as handle:
            manifest = json.load(handle)
        for name, info in manifest["fixtures"].items():
            path = os.path.join(ASSET_DIR, name)
            self.assertTrue(os.path.exists(path), name)
            data = _read(path)
            self.assertEqual(hashlib.sha256(data).hexdigest(), info["sha256"], name)
            self.assertEqual(len(data), info["bytes"], name)
        total = sum(info["bytes"] for info in manifest["fixtures"].values())
        self.assertLess(total, 1024 * 1024)
        self.assertIn("CC0", manifest["license"])

    def test_generator_is_deterministic(self):
        import importlib.util

        spec = importlib.util.spec_from_file_location(
            "generate_test_assets", os.path.join(REPO_ROOT, "scripts", "generate_test_assets.py")
        )
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        honest_a = module._build_rig_glb("honest")
        honest_b = module._build_rig_glb("honest")
        self.assertEqual(honest_a, honest_b)
        self.assertEqual(module._build_rig_glb("clipping"), module._build_rig_glb("clipping"))
        self.assertEqual(module._build_invalid_glb(), module._build_invalid_glb())
        clone_a = module._build_rig_glb("clone", jitter_sigma=0.0004)
        clone_b = module._build_rig_glb("clone", jitter_sigma=0.0004)
        self.assertEqual(clone_a, clone_b)
        self.assertNotEqual(hashlib.sha256(clone_a).digest(), hashlib.sha256(honest_a).digest())
        # Cross-OS geometry parity against committed fixtures (libm sin/cos can differ by 1 ULP).
        for built, path in ((honest_a, HONEST), (module._build_rig_glb("clipping"), CLIPPING), (clone_a, CLONE)):
            p_built = parse_glb_bytes(built)
            p_disk = parse_glb_bytes(_read(path))
            self.assertEqual(p_built.triangle_count, p_disk.triangle_count)
            self.assertEqual(p_built.bone_count, p_disk.bone_count)
            self.assertAlmostEqual(p_built.height_m, p_disk.height_m, places=5)


class L0StructuralTests(unittest.TestCase):
    def test_honest_rig_passes_l0_and_geometry_is_exact(self):
        parsed = parse_glb_bytes(_read(HONEST))
        self.assertAlmostEqual(parsed.height_m, 1.615, delta=0.02)
        self.assertEqual(parsed.bone_count, 20)
        self.assertEqual(parsed.humanoid_matched, 18)
        self.assertEqual(len(parsed.blendshape_names), 11)
        self.assertEqual(parsed.material_count, 3)
        self.assertEqual(parsed.texture_count, 1)
        self.assertEqual(sum(p.triangle_count for p in parsed.primitives), parsed.triangle_count)
        for prim in parsed.primitives:
            self.assertTrue(prim.bbox_min[1] < prim.bbox_max[1])
        report, parsed_again = run_l0_audit(_read(HONEST), get_envelope("vtuber_demo"))
        self.assertTrue(report.passed, report.reasons)
        self.assertTrue(report.buffer_closed)
        self.assertIsNotNone(parsed_again)

    def test_invalid_schema_fails_l0_on_height_and_rig(self):
        report, parsed = run_l0_audit(_read(INVALID), get_envelope("vtuber_demo"))
        self.assertFalse(report.passed)
        self.assertIsNotNone(parsed)
        self.assertAlmostEqual(report.height_m, 0.12, delta=0.005)
        joined = " ".join(report.reasons)
        self.assertIn("height_below_min", joined)
        self.assertIn("bones", joined)
        self.assertEqual(report.bone_count, 0)

    def test_container_failures_are_rejected_cleanly(self):
        good = _read(HONEST)
        cases = {
            "bad_magic": b"XXXX" + good[4:],
            "bad_version": good[:4] + (1).to_bytes(4, "little") + good[8:],
            "length_mismatch": good[: len(good) // 2],
        }
        for reason, payload in cases.items():
            report, parsed = run_l0_audit(payload, get_envelope("vtuber_demo"))
            self.assertFalse(report.passed, reason)
            self.assertIsNone(parsed, reason)
            self.assertTrue(any(reason in r for r in report.reasons), (reason, report.reasons))

    def test_external_uri_dependency_is_rejected(self):
        gltf = {
            "asset": {"version": "2.0"},
            "buffers": [{"byteLength": 12, "uri": "https://example.com/x.bin"}],
            "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 12}],
            "accessors": [{"bufferView": 0, "componentType": 5126, "count": 1, "type": "VEC3"}],
        }
        payload = _raw_glb(gltf, b"\x00" * 12)
        report, parsed = run_l0_audit(payload, get_envelope("vtuber_demo"))
        self.assertFalse(report.passed)
        self.assertIsNone(parsed)
        self.assertTrue(any("external_uri" in r for r in report.reasons), report.reasons)

    def test_humanoid_matcher_recognises_unity_blender_and_mixamo(self):
        expected = {
            "LeftUpperArm": "LeftUpperArm",
            "RightHand": "RightHand",
            "UpperArm.L": "LeftUpperArm",
            "upper_arm.L": "LeftUpperArm",
            "thigh.R": "RightUpperLeg",
            "shin.L": "LeftLowerLeg",
            "pelvis": "Hips",
            "spine.001": "Chest",
            "mixamorig:LeftForeArm": "LeftLowerArm",
            "Hips$3f8a-uuid": "Hips",
            "Toe.L": "LeftToes",
        }
        for name, slot in expected.items():
            self.assertEqual(match_humanoid_slot(name), slot, name)
        self.assertEqual(match_humanoid_slot("LeftEye"), "LeftEye")
        for accessory in ("HAIR_0__HairHead", "RPD_PB_Skirt_A_001", "Armature", "Head_ribbon_l.001"):
            self.assertIsNone(match_humanoid_slot(accessory), accessory)


def _raw_glb(gltf: dict, blob: bytes) -> bytes:
    import struct

    json_bytes = json.dumps(gltf).encode("utf-8")
    while len(json_bytes) % 4:
        json_bytes += b" "
    total = 12 + 8 + len(json_bytes) + 8 + len(blob)
    return (
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<II", len(json_bytes), 0x4E4F534A)
        + json_bytes
        + struct.pack("<II", len(blob), 0x004E4942)
        + blob
    )


def _split_for_tests(data: bytes):
    """Return (gltf dict, BIN chunk) from a well-formed GLB without re-reading."""

    import struct

    json_len = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + json_len].decode("utf-8").rstrip("\x00 "))
    return gltf, data[20 + json_len + 8 :]


class L1CommitAndFingerprintTests(unittest.TestCase):
    def test_commit_hash_matches_contract_byte_order(self):
        data = _read(HONEST)
        expected = hashlib.sha256(data + b"|" + b"nonce123" + b"|" + b"hotkey5").hexdigest()
        self.assertEqual(compute_commit_hash(data, "nonce123", "hotkey5"), expected)
        self.assertNotEqual(
            compute_commit_hash(data, "nonce123", "hotkey5"),
            compute_commit_hash(data, "nonce123", "hotkey6"),
        )
        self.assertNotEqual(
            compute_commit_hash(data, "nonce123", "hotkey5"),
            compute_commit_hash(data, "nonce124", "hotkey5"),
        )

    def test_tampered_reveal_fails_commit(self):
        data = _read(HONEST)
        submission = _submission(data, "u1")
        submission.commit_hash = "0" * 64
        reports = run_l1_batch([submission])
        report = reports["u1"]
        self.assertFalse(report.passed)
        self.assertFalse(report.commit_verified)
        self.assertIn("L1:commit_hash_mismatch", report.reasons)

    def test_clone_similarity_exceeds_peer_threshold_and_strangers_do_not(self):
        honest = _read(HONEST)
        clone = _read(CLONE)
        honest_fp = extract_fingerprint(parse_glb_bytes(honest), honest)
        clone_fp = extract_fingerprint(parse_glb_bytes(clone), clone)
        self.assertGreater(fingerprint_similarity(honest_fp, clone_fp), TAU_PEER)
        self.assertGreater(fingerprint_similarity(honest_fp, clone_fp), 0.88)
        for other in (CLIPPING, INVALID):
            blob = _read(other)
            parsed = parse_glb_bytes(blob)
            other_fp = extract_fingerprint(parsed, blob)
            sim = fingerprint_similarity(honest_fp, other_fp, parse_glb_bytes(honest), parsed)
            if other == CLIPPING:
                # Same topology, intentionally different pose/weights: this is
                # a near-duplicate, not an unrelated rig.
                self.assertGreater(sim, 0.80)
            else:
                self.assertLess(sim, 0.70)

    def test_identical_bytes_are_perfectly_similar(self):
        data = _read(HONEST)
        parsed = parse_glb_bytes(data)
        fp = extract_fingerprint(parsed, data)
        self.assertEqual(fingerprint_similarity(fp, fp), 1.0)

    def test_late_copy_is_rejected_and_original_stays_unpenalised(self):
        honest = _read(HONEST)
        clone = _read(CLONE)
        items = [_submission(honest, "original", commit_ts=100.0), _submission(clone, "lateclone", commit_ts=100.05)]
        reports = run_l1_batch(items)
        self.assertTrue(reports["original"].passed)
        self.assertEqual(reports["original"].cluster_size, 1)
        self.assertEqual(reports["original"].sybil_multiplier, 1.0)
        self.assertFalse(reports["lateclone"].passed)
        self.assertTrue(reports["lateclone"].late_copy_rejected)
        self.assertEqual(reports["lateclone"].cluster_size, 1)
        self.assertGreater(reports["lateclone"].s_peer, TAU_PEER)

    def test_simultaneous_cluster_gets_m_minus_gamma(self):
        honest = _read(HONEST)
        clone = _read(CLONE)
        items = [_submission(honest, "a", commit_ts=500.0), _submission(clone, "b", commit_ts=500.0)]
        reports = run_l1_batch(items)
        for uid in ("a", "b"):
            self.assertTrue(reports[uid].passed)
            self.assertFalse(reports[uid].late_copy_rejected)
            self.assertEqual(reports[uid].cluster_size, 2)
            self.assertAlmostEqual(reports[uid].sybil_multiplier, sybil_multiplier(2), places=6)
            self.assertAlmostEqual(reports[uid].sybil_multiplier, 2.0 ** (-GAMMA), places=6)
            self.assertLess(reports[uid].sybil_multiplier, 1.0)

    def test_three_way_sybil_cluster_is_transitive(self):
        honest = _read(HONEST)
        clone = _read(CLONE)
        third = bytearray(honest)
        third[-40] ^= 0x01  # single-byte drift keeps it a near-duplicate
        items = [
            _submission(honest, "a", commit_ts=700.0),
            _submission(clone, "b", commit_ts=700.0),
            _submission(bytes(third), "c", commit_ts=700.0),
        ]
        reports = run_l1_batch(items)
        self.assertEqual(reports["a"].cluster_size, 3)
        self.assertAlmostEqual(reports["a"].sybil_multiplier, 3.0 ** (-GAMMA), places=6)

    def test_late_copy_chain_leaves_only_earliest_unpenalised(self):
        honest = _read(HONEST)
        clone = _read(CLONE)
        third = bytearray(clone)
        third[-24] ^= 0x01
        items = [
            _submission(honest, "a", commit_ts=10.0),
            _submission(clone, "b", commit_ts=10.5),
            _submission(bytes(third), "c", commit_ts=11.0),
        ]
        reports = run_l1_batch(items)
        self.assertTrue(reports["a"].passed)
        self.assertEqual(reports["a"].cluster_size, 1)
        for uid in ("b", "c"):
            self.assertFalse(reports[uid].passed)
            self.assertTrue(reports[uid].late_copy_rejected)
            self.assertEqual(reports[uid].cluster_size, 1)

    def test_public_corpus_plagiarism_is_slashed(self):
        honest = _read(HONEST)
        corpus = [extract_fingerprint(parse_glb_bytes(honest), honest)]
        reports = run_l1_batch([_submission(_read(CLONE), "plagiarist")], public_corpus=corpus)
        report = reports["plagiarist"]
        self.assertFalse(report.passed)
        self.assertTrue(report.plagiarism_slashed)
        self.assertGreater(report.s_pub, TAU_PUB)
        self.assertTrue(any("public_corpus" in r for r in report.reasons))

    def test_clean_asset_is_not_flagged_against_unrelated_corpus(self):
        honest = _read(HONEST)
        other = _read(INVALID)
        corpus = [extract_fingerprint(parse_glb_bytes(other), other)]
        reports = run_l1_batch([_submission(honest, "clean")], public_corpus=corpus)
        self.assertTrue(reports["clean"].passed)
        self.assertFalse(reports["clean"].plagiarism_slashed)
        self.assertLess(reports["clean"].s_pub, TAU_PUB)


class L2StaticProxyTests(unittest.TestCase):
    def test_honest_rig_passes_l2_on_both_envelopes(self):
        parsed = parse_glb_bytes(_read(HONEST))
        for name in ("vtuber_demo", "pc_high"):
            envelope = get_envelope(name)
            report = run_l2_audit(parsed, envelope)
            self.assertTrue(report.passed, (name, report.reasons))
            self.assertEqual(report.l2_mode, "static_geometry_proxy")
            self.assertLess(report.rho_clip, 0.015)
            self.assertLess(report.theta_twist, envelope.theta_twist_max)
            self.assertLessEqual(report.u_orphan, envelope.u_orphan_max)
            self.assertGreater(report.q_tech, 0.5, (name, report.q_tech))
            self.assertEqual(report.vrm_expressions_matched, 11)

    def test_clipping_rig_fails_l2_with_intersections_and_orphans(self):
        parsed = parse_glb_bytes(_read(CLIPPING))
        metrics = compute_l2_metrics(parsed, get_envelope("vtuber_demo"))
        self.assertGreater(metrics.rho_clip, 0.05)
        self.assertGreater(metrics.intersecting_triangle_pairs, 0)
        self.assertGreater(metrics.u_orphan, 0.9)
        report = run_l2_audit(parsed, get_envelope("vtuber_demo"))
        self.assertFalse(report.passed)
        self.assertEqual(report.q_tech, 0.0)
        joined = " ".join(report.reasons)
        self.assertIn("rho_clip", joined)
        self.assertIn("u_orphan", joined)

    def test_clean_rig_has_zero_orphans_and_finite_twist(self):
        parsed = parse_glb_bytes(_read(HONEST))
        metrics = compute_l2_metrics(parsed, get_envelope("vtuber_demo"))
        self.assertEqual(metrics.u_orphan, 0.0)
        self.assertEqual(metrics.skinned_vertex_count, parsed.vertex_count)
        self.assertLess(metrics.theta_twist, 1.0)
        # Chest -> UpperArm -> LowerArm -> Hand plus the Jaw leaf under Head.
        self.assertEqual(metrics.armature_depth, 6)

    def test_rest_pose_break_is_caught_by_theta_twist(self):
        gltf, blob = _split_for_tests(_read(HONEST))
        joint = next(node for node in gltf["nodes"] if node.get("name") == "LeftUpperArm")
        half = math.radians(40.0) / 2.0
        joint["rotation"] = [0.0, 0.0, math.sin(half), math.cos(half)]
        parsed = parse_glb_bytes(_raw_glb(gltf, blob))
        metrics = compute_l2_metrics(parsed, get_envelope("vtuber_demo"))
        self.assertGreater(metrics.theta_twist, 15.0)
        report = run_l2_audit(parsed, get_envelope("vtuber_demo"))
        self.assertFalse(report.passed)
        self.assertTrue(any("theta_twist" in reason for reason in report.reasons))

    def test_tech_quality_parity_on_mobile_and_smooth_on_pc(self):
        from sim.mechanism_sim import tech_quality

        parsed = parse_glb_bytes(_read(HONEST))
        pc_report = run_l2_audit(parsed, get_envelope("pc_high"))
        expected = scaled_tech_quality(
            pc_report.rho_clip, parsed.triangle_count, pc_report.b_arkit, parsed.draw_calls, get_envelope("pc_high")
        )
        self.assertAlmostEqual(pc_report.q_tech, round(expected, 6), places=5)
        self.assertAlmostEqual(
            scaled_tech_quality(0.0, 30_000, 0.0, 6, get_envelope("mobile_vrm")),
            tech_quality(0.0, 30_000, 0.0, 6),
            places=12,
        )
        self.assertAlmostEqual(
            scaled_tech_quality(0.01, 20_000, 0.5, 4, get_envelope("mobile_vrm")),
            tech_quality(0.01, 20_000, 0.5, 4),
            places=12,
        )
        # A legitimate high-detail PC rig must not be floored by the mobile
        # 15k/35k token + 8-draw-call calibration (which returns exactly 0.0
        # for 60k triangles).
        self.assertGreater(scaled_tech_quality(0.002, 60_000, 1.0, 24, get_envelope("pc_high")), 0.5)
        self.assertEqual(tech_quality(0.002, 60_000, 1.0, 24), 0.0)


class PipelineTests(unittest.TestCase):
    def test_audit_file_returns_full_verdict(self):
        result = AuditEngine().audit_file(HONEST, "vtuber_demo", miner_uid=7, miner_hotkey="hk7")
        self.assertEqual(result.verdict, "PASS")
        self.assertEqual(result.g_all, 1)
        self.assertEqual(result.bond_forfeited, 0.0)
        self.assertEqual(result.miner_uid, 7)
        self.assertEqual(result.envelope_name, "vtuber_demo")
        self.assertAlmostEqual(
            result.final_score,
            final_score(1, 1.0, result.q_tech, result.q_sem, result.q_aes),
            places=5,
        )

    def test_clipping_submission_forfeits_bond(self):
        result = AuditEngine().audit_file(CLIPPING, "vtuber_demo")
        self.assertEqual(result.verdict, "FAIL_L2")
        self.assertEqual(result.bond_forfeited, BOND_SUB)
        self.assertEqual(result.g_all, 0)
        self.assertEqual(result.final_score, 0.0)

    def test_invalid_submission_fails_l0(self):
        result = AuditEngine().audit_file(INVALID, "vtuber_demo")
        self.assertEqual(result.verdict, "FAIL_L0")
        self.assertEqual(result.bond_forfeited, BOND_SUB)

    def test_batch_mixed_outcomes_and_power_law_weights(self):
        honest, clipping = _read(HONEST), _read(CLIPPING)
        results, uids, weights = AuditEngine().audit_batch(
            "task-42",
            "vtuber_demo",
            [(0, _response(honest, nonce="a")), (1, _response(clipping, nonce="b"))],
        )
        self.assertEqual(uids, [0, 1])
        self.assertEqual([r.verdict for r in results], ["PASS", "FAIL_L2"])
        self.assertAlmostEqual(sum(weights), 1.0, places=9)
        self.assertAlmostEqual(weights[0], 1.0, places=9)
        self.assertEqual(weights[1], 0.0)
        self.assertAlmostEqual(
            results[0].final_score,
            results[0].g_all
            * results[0].sybil_phi
            * (0.45 * results[0].q_tech + 0.25 * results[0].q_sem + 0.30 * results[0].q_aes),
            places=5,
        )

    def test_power_law_matches_simulator_formula(self):
        scores = [0.9, 0.6, 0.3]
        weights = AuditEngine.power_law_weights(scores)
        denom = sum(s ** BETA for s in scores)
        self.assertAlmostEqual(sum(weights), 1.0, places=12)
        for got, score in zip(weights, scores):
            self.assertAlmostEqual(got, (score ** BETA) / denom, places=12)
        self.assertEqual(AuditEngine.power_law_weights([0.0, 0.0]), [0.0, 0.0])

    def test_late_clone_batch_keeps_original_scored(self):
        honest, clone = _read(HONEST), _read(CLONE)
        results, _uids, weights = AuditEngine().audit_batch(
            "task-late",
            "vtuber_demo",
            [
                (0, _response(honest, nonce="a", commit_ts=1000.0)),
                (1, _response(clone, nonce="b", commit_ts=1000.5)),
            ],
        )
        self.assertEqual(results[0].verdict, "PASS")
        self.assertEqual(results[0].l1.cluster_size, 1)
        self.assertEqual(results[0].sybil_phi, 1.0)
        self.assertEqual(results[1].verdict, "FAIL_L1")
        self.assertTrue(results[1].l1.late_copy_rejected)
        self.assertEqual(weights[1], 0.0)

    def test_simultaneous_cluster_scores_are_sybil_scaled(self):
        honest, clone = _read(HONEST), _read(CLONE)
        results, _uids, _weights = AuditEngine().audit_batch(
            "task-sybil",
            "vtuber_demo",
            [
                (0, _response(honest, nonce="a", commit_ts=5.0)),
                (1, _response(clone, nonce="b", commit_ts=5.0)),
            ],
        )
        phi = sybil_multiplier(2)
        for result in results:
            self.assertEqual(result.l1.cluster_size, 2)
            self.assertAlmostEqual(result.sybil_phi, phi, places=6)
            self.assertAlmostEqual(
                result.final_score,
                final_score(1, phi, result.q_tech, result.q_sem, result.q_aes),
                places=5,
            )

    def test_public_corpus_plagiarism_slashes_stake_in_pipeline(self):
        honest = _read(HONEST)
        corpus = [extract_fingerprint(parse_glb_bytes(honest), honest)]
        results, _uids, _weights = AuditEngine(public_corpus=corpus).audit_batch(
            "task-plag", "vtuber_demo", [(3, _response(_read(CLONE), nonce="c"))]
        )
        result = results[0]
        self.assertEqual(result.verdict, "FAIL_L1")
        self.assertTrue(result.l1.plagiarism_slashed)
        self.assertAlmostEqual(result.stake_slashed_ratio, LAMBDA_PLAG, places=6)
        self.assertEqual(result.bond_forfeited, BOND_SUB)

    def test_invalid_base64_is_rejected_without_crashing(self):
        response = _response(_read(HONEST))
        response.asset_b64 = "!!!!not-base64!!!!"
        results, uids, weights = AuditEngine().audit_batch("task-b64", "vtuber_demo", [(9, response)])
        self.assertEqual(results[0].verdict, "FAIL_L0")
        self.assertEqual(weights, [0.0])
        self.assertEqual(uids, [9])


SHOWCASE_AUDIT = os.path.join(SHOWCASE_DIR, "avatar_audit.json")
SHOWCASE_MODELS = {
    "eku": os.path.join(SHOWCASE_DIR, "eku_showcase.glb"),
    "nemesis": os.path.join(SHOWCASE_DIR, "nemesis_showcase.glb"),
    "chocolat": os.path.join(SHOWCASE_DIR, "chocolat_showcase.glb"),
}

# The ledger's ``base_materials`` was authored by hand for Nemesis (27), but the
# shipped GLB declares 26 materials, all 26 referenced by primitives. We assert
# the verified GLB value and document the ledger drift instead of loosening it.
MATERIAL_COUNT_LEDGER_OVERRIDES = {"nemesis": 26}
# Likewise the ledger height for Nemesis (1.135 m) predates the current export:
# the shipped GLB's world-space mesh extent is 1.111 m. Eku/Chocolat match the
# ledger exactly. Recorded here so the cross-check stays an exact assertion on
# the real bytes rather than a silently widened tolerance.
HEIGHT_LEDGER_OVERRIDES = {"nemesis": 1.111}


@unittest.skipUnless(
    os.path.exists(SHOWCASE_AUDIT) and all(os.path.exists(p) for p in SHOWCASE_MODELS.values()),
    "BOOTH showcase GLBs are licensed, not redistributed; skipped on CI/public GitHub",
)
class ShowcaseCrossCheckTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(SHOWCASE_AUDIT, encoding="utf-8") as handle:
            cls.ledger = json.load(handle)
        cls.parsed = {name: parse_glb_bytes(_read(path)) for name, path in SHOWCASE_MODELS.items()}

    def test_exact_triangle_and_bone_counts_match_avatar_audit(self):
        by_id = {entry["id"]: entry for entry in self.ledger["avatars"]}
        for name, parsed in self.parsed.items():
            entry = by_id[name]
            self.assertEqual(parsed.triangle_count, entry["base_triangles"], name)
            self.assertEqual(parsed.bone_count, entry["bone_count"], name)
            expected_materials = MATERIAL_COUNT_LEDGER_OVERRIDES.get(name, entry["base_materials"])
            self.assertEqual(parsed.material_count, expected_materials, name)
            self.assertEqual(parsed.texture_count, entry["texture_count"], name)
            self.assertEqual(parsed.mesh_count, entry["mesh_count"], name)
            self.assertEqual(len(parsed.blendshape_names), entry["blendshape_count"], name)
            expected_height = HEIGHT_LEDGER_OVERRIDES.get(name, entry["height_m"])
            self.assertAlmostEqual(parsed.height_m, expected_height, delta=0.002)
            self.assertEqual(hashlib.sha256(_read(SHOWCASE_MODELS[name])).hexdigest(), entry["glb_sha256"], name)

    def test_pc_high_envelope_behaviour_is_honest(self):
        envelope = get_envelope("pc_high")
        for name, parsed in self.parsed.items():
            report = run_l0_audit(_read(SHOWCASE_MODELS[name]), envelope)[0]
            self.assertGreaterEqual(parsed.height_m, envelope.min_height_m)
            self.assertLessEqual(parsed.triangle_count, envelope.max_triangles)
            self.assertGreaterEqual(parsed.humanoid_matched, envelope.min_humanoid_bones)
            if parsed.draw_calls > envelope.max_draw_calls:
                self.assertFalse(report.passed, name)
                self.assertTrue(any("draw_calls" in r for r in report.reasons), name)
            else:
                self.assertTrue(report.passed, (name, report.reasons))

    def test_static_l2_is_clean_on_real_unity_exports(self):
        envelope = get_envelope("pc_high")
        for name, parsed in self.parsed.items():
            metrics = compute_l2_metrics(parsed, envelope)
            self.assertEqual(metrics.u_orphan, 0.0, name)
            self.assertLess(metrics.rho_clip, 0.015, name)
            self.assertLess(metrics.theta_twist, envelope.theta_twist_max, name)
            self.assertLess(metrics.vram_mb, envelope.max_vram_mb, name)

    def test_showcase_rigs_are_distinct_fingerprints(self):
        fingerprints = {
            name: extract_fingerprint(parsed, _read(SHOWCASE_MODELS[name])) for name, parsed in self.parsed.items()
        }
        names = sorted(fingerprints)
        for i in range(len(names)):
            for k in range(i + 1, len(names)):
                sim = fingerprint_similarity(
                    fingerprints[names[i]],
                    fingerprints[names[k]],
                    self.parsed[names[i]],
                    self.parsed[names[k]],
                )
                self.assertLess(sim, TAU_PEER, (names[i], names[k], sim))


class SimulationParityTests(unittest.TestCase):
    def test_mechanism_simulator_source_is_untouched(self):
        path = os.path.join(REPO_ROOT, "sim", "test_mechanism.py")
        normalised = _read(path).replace(b"\r\n", b"\n")
        self.assertEqual(
            hashlib.sha256(normalised).hexdigest(),
            "770c8fc7629da0c9cdff0bc894777c9fc7824f016b61a7a37b9e14687d5e5433",
            "sim/test_mechanism.py must stay content-identical across CRLF/LF checkouts",
        )

    def test_canonical_constants_are_imported_not_redefined(self):
        from subnet.config import TASK_ENVELOPES as envelopes, TAU_PEER as config_tau_peer

        self.assertEqual(config_tau_peer, TAU_PEER)
        self.assertEqual(envelopes["mobile_vrm"].max_triangles, 35_000)
        self.assertEqual(envelopes["mobile_vrm"].max_draw_calls, 8)
        self.assertEqual(envelopes["pc_high"].max_triangles, 200_000)
        self.assertEqual(set(TASK_ENVELOPES), {"mobile_vrm", "pc_high", "vtuber_demo"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
