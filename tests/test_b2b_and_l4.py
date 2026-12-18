"""Exercise the real CC0 assets, simulator bridge and multipart HTTP API."""

import hashlib
import json
import random
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from sim import mechanism_sim as sim
from subnet import b2b_api
from subnet.audit import run_l0_audit, run_l2_audit
from subnet.audit.l4_honeypot import HoneypotCalibrator
from subnet.config import TASK_ENVELOPES

try:
    from fastapi.testclient import TestClient
    import python_multipart
except ImportError:
    TestClient = None


ASSETS = Path(__file__).resolve().parents[1] / "subnet" / "test_assets"
HONEST = (ASSETS / "honest_rig.glb").read_bytes()
CLIPPING = (ASSETS / "clipping_lazy.glb").read_bytes()


class HoneypotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.calibrator = HoneypotCalibrator(seed=736)
        cls.batch = cls.calibrator.build_batch({f"artist-{index}": HONEST for index in range(56)})
        cls.answers = {key: item.expected_pass for key, item in cls.calibrator.honeypots.items()}
        cls.item_id, cls.asset_id = next(iter(cls.calibrator.asset_ids.items()))

    def test_final_batch_has_at_least_fifteen_percent_traps(self):
        self.assertEqual(len(self.answers), 10)
        self.assertGreaterEqual(len(self.answers) / len(self.batch), sim.ETA_HONEYPOT)
        self.assertEqual(len({item.item_id for item in self.batch}), len(self.batch))
        self.assertEqual(len(self.batch), len(self.answers) + len(self.calibrator.asset_ids))

    def test_seeded_replay_is_order_independent(self):
        first = HoneypotCalibrator(seed="private-round-key")
        second = HoneypotCalibrator(seed="private-round-key")
        data = {"miner-one": HONEST, "miner-two": CLIPPING}
        batch = first.build_batch(data)
        self.assertEqual(batch, second.build_batch(dict(reversed(data.items()))))
        self.assertNotEqual(batch, HoneypotCalibrator(seed="rotated-key").build_batch(data))
        self.assertEqual(len(first.honeypots), 3)

    def test_review_copy_hides_answers_and_authorship(self):
        for item in self.batch:
            self.assertEqual(set(vars(item)), {"item_id", "asset_bytes"})
            self.assertNotIn(b"fixtureMode", item.asset_bytes)
            self.assertNotIn(b"AnimaRig CC0", item.asset_bytes)
            self.assertNotIn("artist-", repr(item))
        self.assertIn(b"fixtureMode", HONEST)

    def test_blinded_fixtures_retain_real_gate_results(self):
        envelope = TASK_ENVELOPES["vtuber_demo"]
        gates = set()
        for item in self.batch:
            trap = self.calibrator.honeypots.get(item.item_id)
            if trap is None:
                continue
            l0, parsed = run_l0_audit(item.asset_bytes, envelope)
            verdict = "FAIL_L0"
            if l0.passed:
                verdict = "PASS" if run_l2_audit(parsed, envelope).passed else "FAIL_L2"
            self.assertEqual(verdict, trap.reason)
            self.assertEqual(verdict == "PASS", trap.expected_pass)
            gates.add(verdict)
        self.assertEqual(gates, {"PASS", "FAIL_L0", "FAIL_L2"})

    def test_honest_validator(self):
        report = self.calibrator.score_validator("honest", self.answers, 120)
        self.assertEqual((report.A_v, report.w_v, report.delta_stake), (1.0, 1.0, 0))
        self.assertEqual(report.verdict, "honest")

    def test_borderline_is_inclusive_and_costs_nothing(self):
        decisions = dict(self.answers)
        key = next(iter(decisions))
        decisions[key] = not decisions[key]
        report = self.calibrator.score_validator("borderline", decisions, 120)
        self.assertEqual(report.accuracy, sim.HP_ACCURACY_MIN)
        self.assertEqual((report.weight, report.slash, report.verdict), (1.0, 0.0, "honest"))

    def test_random_validator_matches_simulator_slash(self):
        generator = random.Random(736)
        decisions = {key: bool(generator.getrandbits(1)) for key in self.answers}
        report = self.calibrator.score_validator("lazy", decisions, 350)
        self.assertLess(report.A_v, 0.90)
        self.assertEqual((report.w_v, report.verdict), (0.0, "lazy"))
        self.assertGreater(report.slash, 0.0)
        self.assertEqual(report.slash, sim.honeypot_slash(report.A_v, 350))
        self.assertEqual(report.delta_stake, -sim.LAMBDA_HP * (1 - report.A_v) * 350)

    def test_missing_and_nonboolean_answers_cannot_improve_accuracy(self):
        partial = {self.item_id: True, "unknown": True, next(iter(self.answers)): 1}
        report = self.calibrator.score_validator("abstaining", partial, 100)
        self.assertEqual((report.correct, report.total, report.delta_stake), (0, 10, -25.0))

    def test_invalid_stake_and_uninitialized_round(self):
        with self.assertRaises(RuntimeError):
            HoneypotCalibrator().score_validator("validator", {}, 1)
        for stake in (-1, float("nan"), float("inf")):
            with self.subTest(stake=stake), self.assertRaises(ValueError):
                self.calibrator.score_validator("validator", self.answers, stake)

    def test_lazy_missing_and_misattributed_validators_are_excluded(self):
        honest = self.calibrator.score_validator("honest", self.answers, 10)
        lazy = self.calibrator.score_validator("lazy", {}, 100000)
        votes = {
            "honest": {self.item_id: 1700, next(iter(self.answers)): 1900},
            "lazy": {self.item_id: 100},
            "unknown": {self.item_id: 0},
            "wrong-key": {self.item_id: 200},
        }
        scores = self.calibrator.aggregate_blind_elo(votes, {"honest": honest, "lazy": lazy, "wrong-key": honest})
        self.assertAlmostEqual(scores[self.asset_id], sim.sigmoid_elo(1700))
        self.assertEqual(set(scores), set(self.calibrator.asset_ids.values()))
        self.assertEqual(sum(score != 0.5 for score in scores.values()), 1)

    def test_clipped_stake_weighted_elo_matches_canonical_run(self):
        votes = {"heavy": {self.item_id: 1660}, "light": {self.item_id: 1500}}
        reports = {
            "heavy": self.calibrator.score_validator("heavy", self.answers, 75),
            "light": self.calibrator.score_validator("light", self.answers, 25),
        }
        consensus, _, _ = sim.run_l4(
            [sim.ValidatorProfile("heavy", 75, 1, elo_bias=160), sim.ValidatorProfile("light", 25, 1)],
            [sim.MinerElo("real", sim.ELO_MID)],
        )
        scores = self.calibrator.aggregate_blind_elo(votes, reports)
        self.assertAlmostEqual(scores[self.asset_id], sim.sigmoid_elo(consensus["real"]))

    def test_stale_report_and_zero_stake_revert_to_neutral(self):
        old = HoneypotCalibrator(seed=2)
        old.build_batch({"old": HONEST})
        stale = old.score_validator("old", {key: trap.expected_pass for key, trap in old.honeypots.items()}, 10)
        zero = self.calibrator.score_validator("zero", self.answers, 0)
        votes = {"old": {self.item_id: 100}, "zero": {self.item_id: 600}}
        scores = self.calibrator.aggregate_blind_elo(votes, {"old": stale, "zero": zero})
        self.assertEqual(set(scores.values()), {0.5})


class InMemoryAuditTests(unittest.TestCase):
    def test_repeatable_canonical_digest(self):
        report = b2b_api.audit_bytes(HONEST).model_dump(mode="json")
        digest = report.pop("report_sha256")
        self.assertGreaterEqual(report.pop("elapsed_ms"), 0)
        canonical = json.dumps(report, sort_keys=True, separators=(",", ":")).encode()
        self.assertEqual(digest, hashlib.sha256(canonical).hexdigest())
        self.assertEqual(digest, b2b_api.audit_bytes(HONEST).report_sha256)
        self.assertNotEqual(digest, b2b_api.audit_bytes(HONEST, "pc_high").report_sha256)

    def test_actual_gate_and_fingerprint(self):
        for data, verdict in ((HONEST, "PASS"), (CLIPPING, "FAIL_L2")):
            with self.subTest(verdict=verdict):
                report = b2b_api.audit_bytes(data)
                self.assertEqual(report.verdict, verdict)
                self.assertTrue(report.l0.passed and report.l1.commit_verified)
                self.assertEqual(report.l1.asset_sha256, hashlib.sha256(data).hexdigest())
                self.assertEqual(report.l2.l2_mode, "static_geometry_proxy")


@unittest.skipUnless(TestClient, "FastAPI, TestClient and python-multipart are required for HTTP tests")
class B2BTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(b2b_api.create_b2b_app())
        cls.addClassCleanup(cls.client.close)

    def post_file(self, payload=HONEST, filename="rig.glb", **kwargs):
        return self.client.post(
            "/api/v1/audit", files={"file": (filename, payload, "model/gltf-binary")}, **kwargs
        )

    def test_health_and_service_card(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "status": "ok", "service": "animarig-b2b-audit-api", "netuid": 736,
            "network": "test", "version": "0.1.0",
        })
        card = self.client.get("/").json()
        self.assertEqual([card[key] for key in ("docs", "health", "status", "audit")],
                         ["/docs", "/health", "/api/v1/status", "/api/v1/audit"])

    def test_swagger_and_cors_preflight(self):
        self.assertEqual(self.client.get("/docs").status_code, 200)
        schema = self.client.get("/openapi.json").json()
        post = schema["paths"]["/api/v1/audit"]["post"]
        self.assertIn("multipart/form-data", post["requestBody"]["content"])
        result = self.client.options("/api/v1/audit", headers={
            "Origin": "https://example.org", "Access-Control-Request-Method": "POST",
        })
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.headers["access-control-allow-origin"], "*")

    def test_status_envelopes_and_pricing(self):
        response = self.client.get("/api/v1/status")
        self.assertEqual(response.status_code, 200)
        status = response.json()
        self.assertEqual((status["netuid"], status["network"], status["l2_mode"]), (736, "test", "static_geometry_proxy"))
        self.assertEqual(set(status["envelopes"]), {"mobile_vrm", "pc_high", "vtuber_demo"})
        self.assertEqual(status["pricing_tiers"]["subscription"]["cny_per_month"], 299)
        self.assertEqual(status["max_upload_bytes"], 25 * 1024 * 1024)

    def test_status_refreshes_from_local_public_evidence_only(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with TestClient(b2b_api.create_b2b_app(root=root)) as client:
                self.assertIsNone(client.get("/api/v1/status").json()["metagraph"])
                evidence = root / "docs" / "evidence"
                evidence.mkdir(parents=True)
                graph = {"netuid": 736, "block": 123, "validator_permit": [True, True], "coldkeys": ["private"]}
                (evidence / "metagraph_netuid_736.json").write_text(json.dumps(graph))
                for name in ("weights", "weights_uid1"):
                    folder = root / "logs" / name
                    folder.mkdir(parents=True)
                    snapshot = {"netuid": 736, "chain_mode": "testnet", "weights": [1, 0], "audits": ["private"]}
                    (folder / "round.json").write_text(json.dumps(snapshot))
                    (folder / "in_progress.json").write_text("{")
                    (folder / "other.json").write_text('{"netuid":1,"chain_mode":"testnet"}')
                response = client.get("/api/v1/status")
                status = response.json()
                self.assertEqual(status["metagraph"]["block"], 123)
                self.assertEqual(status["latest_weights"]["weights"], [1, 0])
                self.assertEqual([entry["validator_uid"] for entry in status["validator_snapshots"]], [0, 1])
                self.assertNotIn("private", response.text)

    def test_live_fixture_reports(self):
        verdicts = {
            "honest_rig": "PASS", "clipping_lazy": "FAIL_L2",
            "plagiarist_clone": "FAIL_L1", "invalid_schema": "FAIL_L0",
        }
        for name, expected in verdicts.items():
            with self.subTest(fixture=name):
                result = self.client.get("/api/v1/sample-audit/" + name)
                self.assertEqual(result.status_code, 200)
                report = result.json()
                self.assertEqual(report["verdict"], expected)
                self.assertEqual(report["netuid"], 736)
                self.assertEqual(report["l2_mode"], "static_geometry_proxy")
                self.assertEqual(report["asset_sha256"], hashlib.sha256((ASSETS / (name + ".glb")).read_bytes()).hexdigest())
                self.assertEqual(report["l1"]["late_copy_rejected"], name == "plagiarist_clone")
                self.assertEqual(report["final_score"] > 0, expected == "PASS")
                self.assertNotIn(str(ASSETS), result.text)

    def test_fixture_allowlist_and_unknown_envelope(self):
        self.assertIn(self.client.get("/api/v1/sample-audit/manifest").status_code, (400, 404, 422))
        self.assertEqual(self.client.get("/api/v1/sample-audit/honest_rig?envelope=none").status_code, 400)

    def test_real_multipart_uploads_match_samples(self):
        for data, name, verdict in ((HONEST, "honest_rig", "PASS"), (CLIPPING, "clipping_lazy", "FAIL_L2")):
            with self.subTest(name=name):
                result = self.post_file(data, "confidential-name.glb")
                self.assertEqual(result.status_code, 200)
                report = result.json()
                self.assertEqual(report["verdict"], verdict)
                self.assertEqual(report["asset_sha256"], hashlib.sha256(data).hexdigest())
                sample = self.client.get("/api/v1/sample-audit/" + name).json()
                self.assertEqual(report["report_sha256"], sample["report_sha256"])
                self.assertNotIn("confidential-name", result.text)

    def test_vrm_form_and_query_envelopes(self):
        form = self.post_file(filename="rig.VRM", data={"envelope": "mobile_vrm"})
        self.assertEqual(form.json()["envelope_name"], "mobile_vrm")
        self.assertEqual(form.json()["verdict"], "FAIL_L0")
        query = self.post_file(filename="rig.vrm", params={"envelope": "pc_high"})
        self.assertEqual((query.json()["envelope_name"], query.json()["verdict"]), ("pc_high", "PASS"))

    def test_invalid_uploads_are_bad_requests(self):
        responses = [
            self.post_file(filename="rig.zip"), self.post_file(b""), self.post_file(b"not a GLB"),
            self.post_file(HONEST[:32]), self.post_file(params={"envelope": "unknown"}),
            self.client.post("/api/v1/audit", files={"wrong": ("rig.glb", HONEST)}),
            self.client.post("/api/v1/audit", json={"file": "not multipart"}),
            self.client.post("/api/v1/audit", content=b"--missing", headers={"Content-Type": "multipart/form-data"}),
        ]
        for response in responses:
            self.assertEqual(response.status_code, 400, response.text[:140])
            self.assertIn("detail", response.json())

    def test_exact_limit_stays_in_memory(self):
        data = bytearray(HONEST)
        chunk = 20 + struct.unpack_from("<I", data, 12)[0]
        data.extend(bytes(b2b_api.MAX_UPLOAD_BYTES - len(data)))
        struct.pack_into("<I", data, 8, len(data))
        struct.pack_into("<I", data, chunk, len(data) - chunk - 8)
        with patch.object(tempfile.SpooledTemporaryFile, "rollover", side_effect=AssertionError("disk write")):
            result = self.post_file(bytes(data))
        self.assertEqual(result.status_code, 200, result.text[:150])
        self.assertEqual(result.json()["asset_sha256"], hashlib.sha256(data).hexdigest())

    def test_one_byte_over_limit_is_rejected_before_audit(self):
        with patch.object(b2b_api, "audit_bytes", side_effect=AssertionError("unexpected audit")):
            result = self.post_file(bytes(b2b_api.MAX_UPLOAD_BYTES + 1))
        self.assertEqual(result.status_code, 413)

    def test_unknown_length_stream_is_bounded(self):
        with patch.object(b2b_api, "MAX_REQUEST_BYTES", 2048):
            result = self.client.post(
                "/api/v1/audit", headers={"Content-Type": "multipart/form-data; boundary=demo"},
                content=iter([b"--demo\r\n", bytes(2049)]),
            )
        self.assertEqual(result.status_code, 413)


if __name__ == "__main__":
    unittest.main()
