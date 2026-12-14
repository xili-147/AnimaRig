"""AnimaRig v11 subnet E2E tests: real local HTTP servers + real httpx.

Run with::

    python -m unittest discover -s tests -p "test_subnet_e2e.py" -v
"""

from __future__ import annotations

import base64
import json
import socket
import sys
import tempfile
import time
import unittest
from pathlib import Path
from typing import Any, List, Optional, Sequence, Tuple

import httpx

_REPO_ROOT = Path(__file__).resolve().parents[1]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from subnet import protocol_v11 as proto
from subnet.miner import (
    AnimaRigMiner,
    compute_commit_hash,
    generate_reference_glb,
    start_stdlib_server,
)
from subnet.protocol_v11 import (
    BTAUTH_TIMESTAMP_HEADER,
    ChainBridge,
    MinerEndpoint,
    make_mock_hotkey,
    sign_request,
    verify_request,
)
from subnet.schemas import AuditChallenge, AuditResult, L0Report, L1Report, L2Report, MinerAssetResponse
from subnet.validator import AnimaRigValidator, StructuralFallbackAuditor


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class _AssetFactory:
    """Resolves the real CC0 GLB fixtures the production AuditEngine audits.

    The earlier header-only ``generate_reference_glb`` fixtures are kept only
    as a last-resort fallback: they carry no vertex buffers, so the real
    L0 loader rejects them and they cannot exercise the audit pipeline.
    """

    def __init__(self) -> None:
        self._tmp: Optional[tempfile.TemporaryDirectory] = None
        self.dir = _REPO_ROOT / "subnet" / "test_assets"
        self.honest = self.dir / "honest_rig.glb"
        self.clipping = self.dir / "clipping_lazy.glb"
        self.plagiarist = self.dir / "plagiarist_clone.glb"
        if not (self.honest.is_file() and self.clipping.is_file() and self.plagiarist.is_file()):
            self._fallback_fixtures()

    def _fallback_fixtures(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self._tmp.name)
        self.honest = generate_reference_glb(
            self.dir / "honest_rig.glb",
            triangles=18_000,
            bones=72,
            blendshapes=52,
            height_m=1.62,
            extra_stats={"rho_clip": 0.004},
        )
        self.clipping = generate_reference_glb(
            self.dir / "clipping_lazy.glb",
            triangles=30_000,
            bones=64,
            blendshapes=52,
            height_m=1.60,
            extra_stats={"rho_clip": 0.120},
        )
        self.plagiarist = generate_reference_glb(
            self.dir / "plagiarist_clone.glb",
            triangles=18_000,
            bones=72,
            blendshapes=52,
            height_m=1.62,
            extra_stats={"rho_clip": 0.004},
        )

    def cleanup(self) -> None:
        if self._tmp is not None:
            self._tmp.cleanup()


def _challenge(task_id: str = "task-1", nonce: str = "nonce-abc") -> AuditChallenge:
    return AuditChallenge(task_id=task_id, envelope_name="vtuber_demo", nonce=nonce)


class AuthMockTests(unittest.TestCase):
    """btauth/1 mock signing + raw-body verification."""

    def setUp(self) -> None:
        self.sender = make_mock_hotkey(0, salt="auth-tests")
        self.receiver = make_mock_hotkey(1, salt="auth-tests")
        self.body = json.dumps({"task_id": "t1", "envelope_name": "vtuber_demo"}).encode("utf-8")
        self.headers = sign_request("POST", "/audit", self.body, self.sender, self.receiver)

    def test_sign_produces_btauth_headers(self) -> None:
        self.assertEqual(self.headers["X-Bittensor-Version"], "btauth/1")
        self.assertEqual(self.headers["X-Bittensor-Sender"], self.sender)
        self.assertEqual(self.headers["X-Bittensor-Receiver"], self.receiver)
        for header in (
            "X-Bittensor-Nonce",
            "X-Bittensor-Timestamp",
            "X-Bittensor-Body-Hash",
            "X-Bittensor-Signature",
        ):
            self.assertTrue(self.headers[header], header)

    def test_valid_request_passes(self) -> None:
        identity = verify_request(
            self.headers, self.body, "POST", "/audit", self.receiver, mock_mode=True
        )
        self.assertTrue(identity.verified)
        self.assertEqual(identity.hotkey_ss58, self.sender)
        self.assertEqual(identity.mode, "mock-hmac")

    def test_tampered_body_rejected(self) -> None:
        tampered = self.body.replace(b"t1", b"t2")
        with self.assertRaises(PermissionError):
            verify_request(
                self.headers, tampered, "POST", "/audit", self.receiver, mock_mode=True
            )

    def test_wrong_receiver_rejected(self) -> None:
        with self.assertRaises(PermissionError):
            verify_request(
                self.headers,
                self.body,
                "POST",
                "/audit",
                make_mock_hotkey(9, salt="auth-tests"),
                mock_mode=True,
            )

    def test_expired_timestamp_rejected(self) -> None:
        stale = dict(self.headers)
        stale[BTAUTH_TIMESTAMP_HEADER] = str(int(time.time()) - 1000)
        with self.assertRaises(PermissionError):
            verify_request(stale, self.body, "POST", "/audit", self.receiver, mock_mode=True)

    def test_disallowed_sender_rejected(self) -> None:
        with self.assertRaises(PermissionError):
            verify_request(
                self.headers,
                self.body,
                "POST",
                "/audit",
                self.receiver,
                mock_mode=True,
                allowed_senders={make_mock_hotkey(7, salt="other")},
            )

    def test_body_digest_is_bound_to_exact_bytes(self) -> None:
        # Re-serialising the same JSON with different spacing must fail.
        reencoded = json.dumps(json.loads(self.body), indent=2).encode("utf-8")
        self.assertNotEqual(reencoded, self.body)
        self.assertEqual(json.loads(reencoded), json.loads(self.body))
        with self.assertRaises(PermissionError):
            verify_request(
                self.headers, reencoded, "POST", "/audit", self.receiver, mock_mode=True
            )


class MinerHTTPTests(unittest.TestCase):
    """Real stdlib HTTP miner reached over real httpx requests."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.assets = _AssetFactory()
        cls.miner = AnimaRigMiner(
            hotkey=make_mock_hotkey(5, salt="miner-http"),
            envelope_name="vtuber_demo",
            mock_mode=True,
        )
        cls.miner.load_asset(cls.assets.honest)
        cls.server = start_stdlib_server(cls.miner, "127.0.0.1", 0)
        cls.endpoint = MinerEndpoint(
            uid=5,
            hotkey=cls.miner.hotkey,
            host="127.0.0.1",
            port=cls.server.bound_port,
        )
        cls.validator_hotkey = make_mock_hotkey(99, salt="validator-http")

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.stop()
        cls.assets.cleanup()

    def _signed_post(self, body: bytes, receiver: str) -> httpx.Response:
        headers = sign_request("POST", "/audit", body, self.validator_hotkey, receiver)
        headers.setdefault("Content-Type", "application/json")
        with httpx.Client() as client:
            return client.post(
                self.endpoint.audit_url, content=body, headers=headers, timeout=10.0
            )

    def test_health(self) -> None:
        with httpx.Client() as client:
            resp = client.get(self.endpoint.health_url, timeout=10.0)
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["hotkey"], self.miner.hotkey)
        self.assertTrue(payload["asset_loaded"])

    def test_audit_returns_valid_response(self) -> None:
        body = _challenge().model_dump_json().encode("utf-8")
        resp = self._signed_post(body, self.miner.hotkey)
        self.assertEqual(resp.status_code, 200, resp.text)
        payload = resp.json()
        response = MinerAssetResponse.model_validate(payload)
        asset_bytes = base64.b64decode(response.asset_b64)
        self.assertEqual(response.miner_hotkey, self.miner.hotkey)
        self.assertEqual(response.asset_sha256, self.miner.bundle.asset_sha256)
        self.assertEqual(
            response.commit_hash,
            compute_commit_hash(asset_bytes, response.nonce, response.miner_hotkey),
        )
        self.assertEqual(len(asset_bytes), len(self.miner.bundle.data))

    def test_tampered_body_returns_403(self) -> None:
        body = _challenge().model_dump_json().encode("utf-8")
        headers = sign_request("POST", "/audit", body, self.validator_hotkey, self.miner.hotkey)
        tampered = body.replace(b"vtuber_demo", b"mobile_vrm")
        self.assertNotEqual(tampered, body)
        with httpx.Client() as client:
            resp = client.post(
                self.endpoint.audit_url, content=tampered, headers=headers, timeout=10.0
            )
        self.assertEqual(resp.status_code, 403)

    def test_wrong_receiver_returns_403(self) -> None:
        body = _challenge().model_dump_json().encode("utf-8")
        resp = self._signed_post(body, make_mock_hotkey(42, salt="wrong-receiver"))
        self.assertEqual(resp.status_code, 403)

    def test_expired_timestamp_returns_403(self) -> None:
        body = _challenge().model_dump_json().encode("utf-8")
        headers = sign_request("POST", "/audit", body, self.validator_hotkey, self.miner.hotkey)
        headers[BTAUTH_TIMESTAMP_HEADER] = str(int(time.time()) - 5000)
        with httpx.Client() as client:
            resp = client.post(
                self.endpoint.audit_url, content=body, headers=headers, timeout=10.0
            )
        self.assertEqual(resp.status_code, 403)

    def test_unsigned_request_returns_403(self) -> None:
        body = _challenge().model_dump_json().encode("utf-8")
        with httpx.Client() as client:
            resp = client.post(self.endpoint.audit_url, content=body, timeout=10.0)
        self.assertEqual(resp.status_code, 403)


class _DeterministicAuditor:
    """Injected auditor: scores by uid so E2E weight expectations are fixed."""

    def __init__(self, passing_uids: Sequence[int]) -> None:
        self.passing_uids = set(int(uid) for uid in passing_uids)

    def audit_batch(
        self,
        task_id: str,
        envelope_name: str,
        submissions: Sequence[Tuple[int, MinerAssetResponse]],
    ) -> Tuple[List[AuditResult], List[int], List[float]]:
        audits: List[AuditResult] = []
        uids: List[int] = []
        scores: List[float] = []
        for uid, response in submissions:
            passed = uid in self.passing_uids
            score = 0.8 if passed else 0.0
            audits.append(
                AuditResult(
                    task_id=task_id,
                    miner_uid=uid,
                    miner_hotkey=response.miner_hotkey,
                    asset_id=response.asset_id,
                    envelope_name=envelope_name,
                    l0=L0Report(passed=True),
                    l1=L1Report(passed=passed),
                    l2=L2Report(passed=passed),
                    g_all=1 if passed else 0,
                    final_score=score,
                    verdict="PASS" if passed else "FAIL_L2",
                )
            )
            uids.append(uid)
            scores.append(score)
        return audits, uids, scores


class ValidatorE2ETests(unittest.TestCase):
    """Full validator -> 3 HTTP miners flow over real httpx."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.assets = _AssetFactory()
        cls.tmpdir = tempfile.TemporaryDirectory()
        cls.servers: List[Any] = []
        cls.endpoints: List[MinerEndpoint] = []
        cls.miners: List[AnimaRigMiner] = []

        honest = AnimaRigMiner(
            hotkey=make_mock_hotkey(0, salt="e2e"),
            envelope_name="vtuber_demo",
            mock_mode=True,
        )
        honest.load_asset(cls.assets.honest)
        clipping = AnimaRigMiner(
            hotkey=make_mock_hotkey(1, salt="e2e"),
            envelope_name="vtuber_demo",
            mock_mode=True,
        )
        clipping.load_asset(cls.assets.clipping)
        plagiarist = AnimaRigMiner(
            hotkey=make_mock_hotkey(2, salt="e2e"),
            envelope_name="vtuber_demo",
            mock_mode=True,
            commit_delay=2.0,
        )
        plagiarist.load_asset(cls.assets.honest)

        for uid, miner in enumerate((honest, clipping, plagiarist)):
            server = start_stdlib_server(miner, "127.0.0.1", 0)
            cls.servers.append(server)
            cls.miners.append(miner)
            cls.endpoints.append(
                MinerEndpoint(
                    uid=uid,
                    hotkey=miner.hotkey,
                    host="127.0.0.1",
                    port=server.bound_port,
                )
            )

    @classmethod
    def tearDownClass(cls) -> None:
        for server in cls.servers:
            server.stop()
        cls.assets.cleanup()
        cls.tmpdir.cleanup()

    def _validator(self, auditor: Any = None) -> AnimaRigValidator:
        bridge = ChainBridge(netuid=1, mock_mode=True)
        bridge.register_mock_miners(self.endpoints)
        return AnimaRigValidator(
            netuid=1,
            envelope_name="vtuber_demo",
            mock_chain=True,
            bridge=bridge,
            auditor=auditor or _DeterministicAuditor(passing_uids=[0]),
            output_dir=Path(self.tmpdir.name),
        )

    def test_validator_round_with_injected_auditor(self) -> None:
        validator = self._validator()
        endpoints = validator.discover_miners()
        self.assertEqual([ep.uid for ep in endpoints], [0, 1, 2])
        result = validator.run_audit_round(endpoints)
        # One round must use one task id + nonce, so every miner hashes the
        # same challenge and duplicate detection is apples-to-apples.
        task_ids = {outcome.response.task_id for outcome in result["outcomes"]}
        nonces = {outcome.response.nonce for outcome in result["outcomes"]}
        self.assertEqual(len(task_ids), 1)
        self.assertEqual(len(nonces), 1)
        audits = result["audits"]
        uids = result["uids"]
        weights = result["weights"]
        self.assertEqual(len(audits), 3)
        self.assertAlmostEqual(sum(weights), 1.0, places=6)
        weight_by_uid = dict(zip(uids, weights))
        self.assertEqual(weight_by_uid[0], max(weights))
        self.assertAlmostEqual(weight_by_uid[0], 1.0, places=6)
        self.assertEqual(weight_by_uid[1], 0.0)
        self.assertEqual(weight_by_uid[2], 0.0)
        self.assertTrue(all(outcome.ok for outcome in result["outcomes"]))

    def test_weight_snapshot_json_is_valid(self) -> None:
        validator = self._validator()
        result = validator.run_audit_round(validator.discover_miners())
        snapshot_path = result["snapshot_path"]
        self.assertIsNotNone(snapshot_path)
        payload = json.loads(Path(snapshot_path).read_text(encoding="utf-8"))
        self.assertEqual(payload["netuid"], 1)
        self.assertEqual(payload["chain_mode"], "mock")
        self.assertEqual(len(payload["uids"]), 3)
        self.assertEqual(len(payload["weights"]), 3)
        self.assertAlmostEqual(sum(payload["weights"]), 1.0, places=6)
        self.assertEqual(len(payload["audits"]), 3)
        self.assertTrue(payload["tx_block_hash"])
        self.assertEqual(payload["epoch"], 1)
        self.assertEqual(payload["task_id"], result["task_id"])

    def test_unreachable_miner_gets_zero_weight(self) -> None:
        dead = MinerEndpoint(uid=7, hotkey=make_mock_hotkey(7, salt="dead"), host="127.0.0.1", port=_free_port())
        validator = self._validator()
        endpoints = validator.discover_miners() + [dead]
        result = validator.run_audit_round(endpoints)
        weight_by_uid = dict(zip(result["uids"], result["weights"]))
        self.assertEqual(weight_by_uid[7], 0.0)
        self.assertAlmostEqual(sum(result["weights"]), 1.0, places=6)
        self.assertEqual(len(result["audits"]), 3)
        self.assertEqual(result["auditor"], "_DeterministicAuditor")

    def test_auditor_dropping_a_miner_still_weights_it_zero(self) -> None:
        class DroppingAuditor:
            """Mimics an engine that omits submissions it cannot parse."""

            def audit_batch(self, task_id, envelope_name, submissions):
                kept = [(uid, resp) for uid, resp in submissions if uid != 1]
                return _DeterministicAuditor(passing_uids=[0]).audit_batch(
                    task_id, envelope_name, kept
                )

        validator = self._validator(auditor=DroppingAuditor())
        result = validator.run_audit_round(validator.discover_miners())
        self.assertEqual(sorted(result["uids"]), [0, 1, 2])
        weight_by_uid = dict(zip(result["uids"], result["weights"]))
        self.assertAlmostEqual(weight_by_uid[0], 1.0, places=6)
        self.assertEqual(weight_by_uid[1], 0.0)
        self.assertEqual(weight_by_uid[2], 0.0)

    def test_auditor_exception_falls_back_to_structural(self) -> None:
        class BoomAuditor:
            def audit_batch(self, *_args, **_kwargs):
                raise RuntimeError("engine exploded")

        validator = self._validator(auditor=BoomAuditor())
        result = validator.run_audit_round(validator.discover_miners())
        self.assertIn("fallback", result["auditor"])
        self.assertAlmostEqual(sum(result["weights"]), 1.0, places=6)

    def test_bad_signature_miner_is_rejected(self) -> None:
        # A miner with a different HMAC secret rejects the validator's signature.
        rogue = AnimaRigMiner(
            hotkey=make_mock_hotkey(8, salt="rogue"),
            envelope_name="vtuber_demo",
            mock_mode=True,
            mock_secret="different-secret",
        )
        rogue.load_asset(self.assets.honest)
        server = start_stdlib_server(rogue, "127.0.0.1", 0)
        try:
            endpoint = MinerEndpoint(
                uid=8, hotkey=rogue.hotkey, host="127.0.0.1", port=server.bound_port
            )
            validator = self._validator()
            result = validator.run_audit_round([endpoint])
        finally:
            server.stop()
        self.assertEqual(result["outcomes"][0].http_status, 403)
        self.assertEqual(result["weights"], [0.0])

    def test_fallback_auditor_flags_clipping_and_late_copy(self) -> None:
        validator = self._validator(auditor=StructuralFallbackAuditor())
        result = validator.run_audit_round(validator.discover_miners())
        by_uid = {audit.miner_uid: audit for audit in result["audits"]}
        self.assertEqual(by_uid[0].verdict, "PASS")
        self.assertEqual(by_uid[1].verdict, "FAIL_L2")
        self.assertEqual(by_uid[2].verdict, "FAIL_L1")
        weight_by_uid = dict(zip(result["uids"], result["weights"]))
        self.assertEqual(weight_by_uid[0], 1.0)
        self.assertEqual(weight_by_uid[1], 0.0)
        self.assertEqual(weight_by_uid[2], 0.0)
        self.assertTrue(by_uid[2].l1.late_copy_rejected)


class FallbackRealAssetTests(unittest.TestCase):
    """Envelope gates must discriminate on a real showcase GLB, not just fixtures."""

    def setUp(self) -> None:
        from subnet.validator import measure_gltf_structure

        self.measure = measure_gltf_structure

    def test_measured_structure_reads_real_gltf_json(self) -> None:
        from subnet.validator import _decode_glb_json

        assets = _AssetFactory()
        try:
            doc = _decode_glb_json(assets.honest.read_bytes())
            self.assertIsNotNone(doc)
            stats = self.measure(doc)
            self.assertGreater(stats["triangle_count"], 0)
            self.assertGreater(stats["bone_count"], 0)
            self.assertGreater(stats["height_m"], 1.0)
        finally:
            assets.cleanup()

    def test_fallback_delegates_to_engine_and_screens_real_rigs(self) -> None:
        assets = _AssetFactory()
        # The fallback delegates to the production AuditEngine when present,
        # so a genuine rig must receive *real* L0/L2 screening instead of
        # passing with zero metrics.  ``invalid_schema.glb`` is an unskinned
        # 0.12 m cube, so L0 must reject it on height and rig envelope gates.
        try:
            auditor = StructuralFallbackAuditor()
            self.assertIsNotNone(auditor._delegate, "fallback must delegate to AuditEngine")
            invalid = AnimaRigMiner(hotkey=make_mock_hotkey(21, salt="real"), mock_mode=True)
            invalid.load_asset(_REPO_ROOT / "subnet" / "test_assets" / "invalid_schema.glb")
            invalid_response = invalid.build_response(
                AuditChallenge(task_id="invalid", envelope_name="vtuber_demo", nonce="n")
            )
            invalid_audits, _, invalid_weights = auditor.audit_batch(
                "invalid", "vtuber_demo", [(0, invalid_response)]
            )
            self.assertEqual(invalid_audits[0].verdict, "FAIL_L0")
            self.assertEqual(invalid_weights, [0.0])

            honest = AnimaRigMiner(hotkey=make_mock_hotkey(22, salt="real"), mock_mode=True)
            honest.load_asset(assets.honest, "vtuber_demo")
            honest_response = honest.build_response(
                AuditChallenge(task_id="cc0", envelope_name="vtuber_demo", nonce="n")
            )
            cc0_audits, _, _ = auditor.audit_batch("cc0", "vtuber_demo", [(0, honest_response)])
            self.assertEqual(cc0_audits[0].verdict, "PASS")

            clipping = AnimaRigMiner(hotkey=make_mock_hotkey(23, salt="real"), mock_mode=True)
            clipping.load_asset(assets.clipping, "vtuber_demo")
            clipping_response = clipping.build_response(
                AuditChallenge(task_id="clip", envelope_name="vtuber_demo", nonce="n")
            )
            clip_audits, _, _ = auditor.audit_batch("clip", "vtuber_demo", [(0, clipping_response)])
            self.assertEqual(clip_audits[0].verdict, "FAIL_L2")
            self.assertGreater(clip_audits[0].l2.u_orphan, 0.0)
        finally:
            assets.cleanup()


class ChainBridgeTests(unittest.TestCase):
    """Mock chain ledger and weight normalisation semantics."""

    def test_mock_set_weights_normalises(self) -> None:
        bridge = ChainBridge(netuid=7, mock_mode=True)
        receipt = bridge.set_weights(7, [0, 1, 2], [3.0, 1.0, -2.0])
        self.assertTrue(receipt["ok"])
        self.assertEqual(receipt["mode"], "mock")
        self.assertAlmostEqual(sum(receipt["weights"]), 1.0, places=8)
        self.assertEqual(receipt["weights"][2], 0.0)
        self.assertTrue(receipt["tx"]["block_hash"])
        self.assertIn("timelock", receipt["timelock_note"].lower())

    def test_set_weights_rejects_bad_input(self) -> None:
        bridge = ChainBridge(netuid=7, mock_mode=True)
        with self.assertRaises(ValueError):
            bridge.set_weights(7, [0, 1], [1.0])
        with self.assertRaises(ValueError):
            bridge.set_weights(7, [0, 0], [0.5, 0.5])

    def test_all_zero_weights_stay_zero(self) -> None:
        bridge = ChainBridge(netuid=7, mock_mode=True)
        receipt = bridge.set_weights(7, [0, 1], [0.0, 0.0])
        self.assertEqual(receipt["weights"], [0.0, 0.0])
        self.assertEqual(receipt["weight_sum"], 0.0)

    def test_discover_miners_uses_registered_and_fallback(self) -> None:
        bridge = ChainBridge(netuid=7, mock_mode=True)
        registered = MinerEndpoint(uid=0, hotkey="5Fabc", host="127.0.0.1", port=9001)
        bridge.register_mock_miner(registered)
        found = bridge.discover_miners(7, fallback_endpoints={1: ("5Fdef", "http://127.0.0.1:9002")})
        self.assertEqual([ep.uid for ep in found], [0, 1])
        self.assertEqual(found[1].base_url, "http://127.0.0.1:9002")

    def test_serve_axon_mock_receipt(self) -> None:
        bridge = ChainBridge(netuid=7, mock_mode=True)
        receipt = bridge.serve_axon(7, "127.0.0.1", 8091)
        self.assertTrue(receipt["ok"])
        self.assertEqual(receipt["port"], 8091)
        self.assertEqual(receipt["mode"], "mock")

    def test_parse_miners_argument(self) -> None:
        parsed = proto.parse_miners_argument(
            ["0=5Fabc@http://127.0.0.1:8091", "1=5Fdef@https://miner.example:443"]
        )
        self.assertEqual(parsed[0].uid, 0)
        self.assertEqual(parsed[0].port, 8091)
        self.assertEqual(parsed[1].scheme, "https")
        with self.assertRaises(ValueError):
            proto.parse_miners_argument(["bad-item"])

    def test_normalize_weights_edge_cases(self) -> None:
        self.assertEqual(proto.normalize_weights([]), [])
        norm = proto.normalize_weights([float("nan"), 2.0, float("inf")])
        self.assertEqual(norm, [0.0, 1.0, 0.0])
        norm = proto.normalize_weights([1.0] * 7)
        self.assertAlmostEqual(sum(norm), 1.0, places=12)


class CliTests(unittest.TestCase):
    """``subnet.cli`` and ``neurons/*`` entrypoint wiring."""

    def test_cli_demo_e2e_json(self) -> None:
        import io
        from contextlib import redirect_stdout

        from subnet import cli as cli_mod

        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = cli_mod.main(["demo-e2e", "--json"])
        self.assertEqual(rc, 0)
        payload = json.loads(buf.getvalue())
        self.assertEqual(len(payload["audits"]), 3)
        self.assertAlmostEqual(payload["weight_sum"], 1.0, places=6)
        audits = {audit["miner_uid"]: audit for audit in payload["audits"]}
        self.assertEqual(audits[0]["verdict"], "PASS")
        self.assertEqual(audits[1]["verdict"], "FAIL_L2")
        self.assertEqual(audits[2]["verdict"], "FAIL_L1")
        self.assertEqual(audits[0]["asset_id"], "honest_rig")
        self.assertEqual(audits[1]["asset_id"], "clipping_lazy")
        self.assertEqual(audits[2]["asset_id"], "plagiarist_clone")
        weights = dict(zip(payload["uids"], payload["weights"]))
        self.assertEqual(weights[0], 1.0)
        self.assertEqual(weights[1], 0.0)
        self.assertEqual(weights[2], 0.0)
        self.assertEqual(payload["auditor"], "AuditEngine")
        fixtures = _REPO_ROOT / "subnet" / "test_assets"
        for stale in ("clipping_rig.glb", "late_plagiarist_rig.glb"):
            self.assertFalse((fixtures / stale).exists(), f"stale dummy fixture {stale}")

    def test_cli_audit_json(self) -> None:
        import io
        from contextlib import redirect_stdout

        from subnet import cli as cli_mod

        assets = _AssetFactory()
        try:
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = cli_mod.main(["audit", str(assets.honest), "--json"])
            self.assertEqual(rc, 0)
            payload = json.loads(buf.getvalue())
            self.assertEqual(payload["verdict"], "PASS")
            self.assertEqual(payload["asset_sha256"], proto.body_sha256_hex(assets.honest.read_bytes()))
        finally:
            assets.cleanup()

    def test_cli_audit_rejects_unknown_envelope(self) -> None:
        from subnet.cli import build_parser

        with self.assertRaises(SystemExit):
            build_parser().parse_args(["audit", "x.glb", "--envelope", "unknown"])

    def test_demo_asset_resolver_prefers_cc0_and_never_writes_dummies(self) -> None:
        from subnet.cli import DEMO_FIXTURES, _ensure_demo_assets

        paths = _ensure_demo_assets(_REPO_ROOT / "subnet" / "test_assets")
        self.assertEqual(set(paths), {"honest", "clipping", "plagiarist"})
        self.assertEqual(paths["honest"].name, "honest_rig.glb")
        self.assertEqual(paths["clipping"].name, "clipping_lazy.glb")
        self.assertEqual(paths["plagiarist"].name, "plagiarist_clone.glb")
        for path in paths.values():
            self.assertTrue(path.is_file(), path)
            self.assertGreater(path.stat().st_size, 10_000, "not a header-only fixture")
        for stale_name in set(DEMO_FIXTURES.values()) ^ {
            "honest_rig.glb",
            "clipping_lazy.glb",
            "plagiarist_clone.glb",
        }:
            self.fail(f"unexpected demo fixture mapping {stale_name}")
        self.assertNotIn("clipping_rig.glb", DEMO_FIXTURES.values())
        self.assertNotIn("late_plagiarist_rig.glb", DEMO_FIXTURES.values())

    def test_demo_asset_resolver_regenerates_into_empty_dir(self) -> None:
        import io
        from contextlib import redirect_stdout

        from subnet import cli as cli_mod

        tmpdir = tempfile.TemporaryDirectory()
        try:
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = cli_mod.main(["demo-e2e", "--asset-dir", tmpdir.name, "--json"])
            self.assertEqual(rc, 0)
            payload = json.loads(buf.getvalue())
            audits = {audit["miner_uid"]: audit for audit in payload["audits"]}
            self.assertEqual(audits[0]["verdict"], "PASS")
            self.assertEqual(audits[1]["verdict"], "FAIL_L2")
            self.assertEqual(audits[2]["verdict"], "FAIL_L1")
            generated = {path.name for path in Path(tmpdir.name).glob("*.glb")}
            self.assertIn("honest_rig.glb", generated)
            self.assertIn("clipping_lazy.glb", generated)
            self.assertIn("plagiarist_clone.glb", generated)
            self.assertNotIn("clipping_rig.glb", generated)
            self.assertNotIn("late_plagiarist_rig.glb", generated)
        finally:
            tmpdir.cleanup()

    def test_neurons_help_exits_zero(self) -> None:
        import subprocess

        for script in ("neurons/miner.py", "neurons/validator.py"):
            proc = subprocess.run(
                [sys.executable, script, "--help"],
                cwd=str(_REPO_ROOT),
                capture_output=True,
                text=True,
                timeout=120,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("--netuid", proc.stdout)
            self.assertIn("--mock-chain", proc.stdout)
            self.assertIn("--chain-endpoint", proc.stdout)
            self.assertIn("--wallet.name", proc.stdout)


def _integration_available() -> bool:
    try:
        import importlib

        importlib.import_module("subnet.audit.pipeline")
    except Exception:
        return False
    return True


def _fastapi_available() -> bool:
    try:
        import importlib

        importlib.import_module("fastapi")
        importlib.import_module("uvicorn")
    except Exception:
        return False
    return True


@unittest.skipUnless(_fastapi_available(), "fastapi/uvicorn not installed")
class FastAPITransportTests(unittest.TestCase):
    """FastAPI app serves the same health/audit contract as the stdlib server."""

    @classmethod
    def setUpClass(cls) -> None:
        from subnet.miner import create_fastapi_app

        cls.assets = _AssetFactory()
        cls.miner = AnimaRigMiner(
            hotkey=make_mock_hotkey(11, salt="fastapi"),
            envelope_name="vtuber_demo",
            mock_mode=True,
        )
        cls.miner.load_asset(cls.assets.honest)
        try:
            from fastapi.testclient import TestClient  # type: ignore
        except Exception as exc:  # pragma: no cover
            cls.assets.cleanup()
            raise unittest.SkipTest(f"fastapi.testclient unavailable: {exc}")
        cls.client = TestClient(create_fastapi_app(cls.miner, mock_mode=True))

    @classmethod
    def tearDownClass(cls) -> None:
        cls.assets.cleanup()

    def test_fastapi_health(self) -> None:
        resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["hotkey"], self.miner.hotkey)

    def test_fastapi_audit_and_tamper(self) -> None:
        body = _challenge(task_id="fastapi-task").model_dump_json().encode("utf-8")
        headers = sign_request(
            "POST", "/audit", body, make_mock_hotkey(90, salt="validator"), self.miner.hotkey
        )
        resp = self.client.post("/audit", content=body, headers=headers)
        self.assertEqual(resp.status_code, 200, resp.text)
        response = MinerAssetResponse.model_validate(resp.json())
        self.assertEqual(
            response.asset_sha256, self.miner.bundle.asset_sha256
        )
        tampered = body.replace(b"vtuber_demo", b"pc_high  ")
        bad = self.client.post("/audit", content=tampered, headers=headers)
        self.assertEqual(bad.status_code, 403)


@unittest.skipUnless(
    _integration_available(),
    "subnet.audit.pipeline not present yet (sibling worker in progress)",
)
class AuditPipelineIntegrationTests(unittest.TestCase):
    """Full integration against the real AuditEngine when it exists."""

    def test_real_audit_engine_over_http(self) -> None:
        assets = _AssetFactory()
        servers = []
        endpoints = []
        tmpdir = tempfile.TemporaryDirectory()
        try:
            # Prefer the sibling worker's real rig when it exists; fall back to
            # the synthetic GLB container fixture otherwise.
            shared_root = _REPO_ROOT / "subnet" / "test_assets"
            shared_asset = shared_root / "honest_rig.glb"
            honest_asset = shared_asset if shared_asset.is_file() else assets.honest
            honest = AnimaRigMiner(
                hotkey=make_mock_hotkey(0, salt="integration"),
                envelope_name="vtuber_demo",
                mock_mode=True,
            )
            honest.load_asset(honest_asset)
            clip = AnimaRigMiner(
                hotkey=make_mock_hotkey(1, salt="integration"),
                envelope_name="vtuber_demo",
                mock_mode=True,
            )
            clip.load_asset(assets.clipping)
            for uid, miner in enumerate((honest, clip)):
                server = start_stdlib_server(miner, "127.0.0.1", 0)
                servers.append(server)
                endpoints.append(
                    MinerEndpoint(
                        uid=uid, hotkey=miner.hotkey, host="127.0.0.1", port=server.bound_port
                    )
                )
            bridge = ChainBridge(netuid=1, mock_mode=True)
            bridge.register_mock_miners(endpoints)
            validator = AnimaRigValidator(
                netuid=1,
                envelope_name="vtuber_demo",
                mock_chain=True,
                bridge=bridge,
                output_dir=Path(tmpdir.name),
            )
            result = validator.run_audit_round(validator.discover_miners())
            self.assertEqual(len(result["audits"]), 2)
            self.assertAlmostEqual(sum(result["weights"]), 1.0, places=6)
            self.assertTrue(Path(result["snapshot_path"]).is_file())
            if honest_asset is not assets.honest:
                self.assertIn(result["audits"][0].verdict, {"PASS", "FAIL_L0", "FAIL_L2"})
        finally:
            for server in servers:
                server.stop()
            assets.cleanup()
            tmpdir.cleanup()


if __name__ == "__main__":
    unittest.main(verbosity=2)
