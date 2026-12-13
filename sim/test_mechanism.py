"""Comprehensive invariant + attack-resistance tests for the AnimaRig simulator.

Run with:  python -m unittest discover -s sim -v
Compatible with pytest as well.
"""

import json
import math
import random
import unittest
from pathlib import Path

try:
    from . import mechanism_sim as M
    from . import run_simulation as R
except ImportError:  # pragma: no cover - unittest discovery from "sim"
    import mechanism_sim as M  # type: ignore
    import run_simulation as R  # type: ignore

SIM_DIR = Path(__file__).resolve().parent


def honest_sub(**kw):
    defaults = dict(uid="H", archetype="H", s_pub=0.30, s_peer=0.40, commit_ts=1,
                    stake=50.0, effort_cost=20.0)
    defaults.update(kw)
    return M.Submission(**defaults)


class TestConstants(unittest.TestCase):
    def test_canonical_constants(self):
        self.assertEqual(M.TAU_PUB, 0.85)
        self.assertEqual(M.TAU_PEER, 0.88)
        self.assertEqual(M.RHO_MAX, 0.025)
        self.assertEqual(M.BETA, 2.5)
        self.assertEqual(M.GAMMA, 1.5)
        self.assertEqual(M.ETA_HONEYPOT, 0.15)
        self.assertEqual(M.BOND_SUB, 8.0)
        self.assertEqual(M.LAMBDA_PLAG, 0.30)
        self.assertEqual(M.LAMBDA_HP, 0.25)
        self.assertEqual(M.HP_ACCURACY_MIN, 0.90)

    def test_emission_split_41_41_18(self):
        self.assertAlmostEqual(M.E_MINER, 410.0)
        self.assertAlmostEqual(M.E_VALIDATOR, 410.0)
        self.assertAlmostEqual(M.E_TREASURY, 180.0)
        self.assertAlmostEqual(M.SPLIT_MINER + M.SPLIT_VALIDATOR + M.SPLIT_TREASURY, 1.0)


class TestL0L1(unittest.TestCase):
    def test_schema_gate_binary(self):
        self.assertEqual(M.schema_gate(True), 1)
        self.assertEqual(M.schema_gate(False), 0)
        b = M.evaluated_submission(honest_sub(schema_valid=False))
        self.assertEqual(b["L0_schema"], 0)
        self.assertEqual(b["G_all"], 0)
        self.assertAlmostEqual(b["bond_forfeited"], M.BOND_SUB)

    def test_plagiarism_threshold_strict(self):
        self.assertFalse(M.plagiarism_caught(0.85))
        self.assertTrue(M.plagiarism_caught(0.8501))
        b = M.evaluated_submission(honest_sub(s_pub=0.90, stake=200.0))
        self.assertEqual(b["L1_novel"], 0)
        self.assertEqual(b["G_all"], 0)
        self.assertAlmostEqual(b["slash"], 0.30 * 200.0)
        self.assertAlmostEqual(b["bond_forfeited"], 8.0)

    def test_commit_reveal_late_commit_rejected(self):
        sub = honest_sub(commit_on_time=False, reveal_ok=False,
                         phys=M.PhysProfile(rho_clip=0.001, token_count=20000, depth=4, b_arkit52=1.0),
                         sem=M.SemProfile(0.95, 0.95, 0.95))
        b = M.evaluated_submission(sub, elo=1660.0)
        self.assertEqual(b["L1_novel"], 0)
        self.assertEqual(b["G_all"], 0)
        self.assertIn("commit_reveal_failure", b["reasons"])

    def test_sybil_multiplier_decreases(self):
        vals = [M.sybil_multiplier(k) for k in range(1, 11)]
        self.assertTrue(all(vals[i] > vals[i + 1] for i in range(len(vals) - 1)))
        self.assertAlmostEqual(M.sybil_multiplier(5), 5 ** -1.5)
        # aggregate = k * k^-1.5 = k^-0.5, strictly decreasing
        agg = [k * M.sybil_multiplier(k) for k in (1, 2, 3, 5, 10)]
        self.assertTrue(all(agg[i] > agg[i + 1] for i in range(len(agg) - 1)))
        for k, a in zip((1, 2, 3, 5, 10), agg):
            self.assertAlmostEqual(a, k ** -0.5)

    def test_front_runner_does_not_penalise_original(self):
        rng = random.Random(42)
        subs = R.build_epoch_submissions(rng)
        sizes = R.cluster_sizes_for(subs)
        self.assertEqual(sizes["M1_EliteCraft"], 1)
        self.assertEqual(sizes["M8_FrontRunner"], 1)
        self.assertEqual(sizes["M7_Sybil_1"], 5)
        for i in range(1, 6):
            self.assertEqual(sizes["M7_Sybil_%d" % i], 5)


class TestL2L3(unittest.TestCase):
    def test_l2_all_checks(self):
        cases = [
            (dict(b_rig=0.99), "B_rig"),
            (dict(theta_twist=15.1), "theta_twist"),
            (dict(u_orphan=0.006), "u_orphan"),
            (dict(rho_clip=0.026), "rho_clip"),
            (dict(physics_nan_frames=1), "physics_nan_frames"),
            (dict(b_expr_vrm=10), "B_expr"),
            (dict(token_count=35001), "T"),
            (dict(depth=9), "D"),
            (dict(vram_mb=33.0), "vram_mb"),
        ]
        for kw, name in cases:
            p = M.PhysProfile(**kw)
            ok, fails = M.l2_hard_gate(p)
            self.assertFalse(ok, name)
            self.assertIn(name, fails)
        self.assertTrue(M.l2_hard_gate(M.PhysProfile(theta_twist=15.0, u_orphan=0.005,
                                                    rho_clip=0.025, token_count=35000, depth=8, vram_mb=32.0))[0])

    def test_bond_forfeited_on_l2_fail(self):
        b = M.evaluated_submission(honest_sub(phys=M.PhysProfile(rho_clip=0.05)))
        self.assertEqual(b["L2_phys"], 0)
        self.assertAlmostEqual(b["bond_forfeited"], 8.0)
        self.assertEqual(b["Q_tech"], 0.0)

    def test_tech_quality_formula_and_clip(self):
        q = M.tech_quality(0.001, 24000, 1.0, 5)
        expect = M.clip01(0.40 * math.exp(-0.001 / 0.005) + 0.25 * (1 - max(0, 24000 - 15000) / 20000)
                          + 0.20 * 1.0 + 0.15 * (1 - max(0, 5 - 2) / 6))
        self.assertAlmostEqual(q, expect, places=12)
        self.assertAlmostEqual(M.tech_quality(0.0, 0, 1.0, 0), 1.0)  # clipped at 1

    def test_clipping_sweep_cliff(self):
        rows = R.clipping_sweep()
        for r in rows:
            if r["rho_clip"] <= 0.025 + 1e-9:
                self.assertEqual(r["gate_pass"], 1, r)
                self.assertGreater(r["Q_tech"], 0.0)
            else:
                self.assertEqual(r["gate_pass"], 0, r)
                self.assertEqual(r["Q_tech"], 0.0, r)
        below = [r["Q_tech"] for r in rows if r["rho_clip"] <= 0.025]
        self.assertTrue(all(below[i] > below[i + 1] for i in range(len(below) - 1)))

    def test_l3_gate_and_sem(self):
        self.assertFalse(M.l3_hard_gate(M.SemProfile(0.59, 0.9, 0.9)))
        self.assertFalse(M.l3_hard_gate(M.SemProfile(0.9, 0.649, 0.9)))
        self.assertTrue(M.l3_hard_gate(M.SemProfile(0.60, 0.65, 0.0)))
        self.assertAlmostEqual(M.semantic_quality(0.9, 0.8, 0.7), 0.45 * 0.9 + 0.35 * 0.8 + 0.20 * 0.7)
        b = M.evaluated_submission(honest_sub(sem=M.SemProfile(0.9, 0.5, 0.9)))
        self.assertEqual(b["L3_sem"], 0)
        self.assertAlmostEqual(b["bond_forfeited"], 8.0)


class TestScoring(unittest.TestCase):
    def test_sigmoid_and_final_score(self):
        self.assertAlmostEqual(M.sigmoid_elo(1500.0), 0.5)
        self.assertAlmostEqual(M.sigmoid_elo(1700.0), 1 / (1 + math.exp(-1.0)))
        b = M.evaluated_submission(honest_sub(phys=M.PhysProfile(rho_clip=0.001, token_count=20000, depth=4, b_arkit52=1.0),
                                              sem=M.SemProfile(0.9, 0.9, 0.9)),
                                   elo=1600.0, cluster_size=2, consensus_credit=1.0)
        qaes = 1 / (1 + math.exp(-0.5))
        expect = (2 ** -1.5) * (0.45 * b["Q_tech"] + 0.25 * b["Q_sem"] + 0.30 * qaes)
        self.assertAlmostEqual(b["S_i"], expect, places=12)

    def test_power_law(self):
        r = M.power_law_emission([0.5, 0.5, 0.5, 0.5], 410.0)
        for x in r:
            self.assertAlmostEqual(x, 102.5)
        self.assertEqual(M.power_law_emission([0.0, 0.0], 410.0), [0.0, 0.0])
        r = M.power_law_emission([0.8, 0.4], 410.0)
        self.assertGreater(r[0], r[1])
        self.assertAlmostEqual(sum(r), 410.0)
        for i in range(3):
            r = M.power_law_emission([M.sybil_multiplier(k) * 0.5 for k in (1, 2, 10)], 410.0)
            self.assertGreater(r[0], r[1])
            self.assertGreater(r[1], r[2])

    def test_sybil_live_sweep(self):
        live = R.sybil_clone_live_sweep()
        self.assertEqual([p["k"] for p in live], [1, 2, 3, 5, 10])
        self.assertGreater(live[0]["net_profit"], 0, "k=1 honest single submission must be profitable")
        self.assertEqual(live[0]["cluster_size"], 1)
        for p in live[1:]:
            self.assertLess(p["net_profit"], 0, p)
            self.assertEqual(p["cluster_size"], p["k"])
            self.assertAlmostEqual(p["total_cost"], p["k"] * (R.COST["M7_SybilFarm"] + M.BOND_SUB / 2.0), places=6)
        nets = [p["net_profit"] for p in live]
        self.assertTrue(all(nets[i] > nets[i + 1] for i in range(len(nets) - 1)), nets)
        for p in live:
            self.assertAlmostEqual(p["cluster_power_ratio_k1"], p["k"] ** (-2.75), places=7)
        cf = R.sybil_clone_sweep()["points"]
        for p in cf:
            self.assertAlmostEqual(p["per_uid_power"], p["score_per_uid"] ** M.BETA, places=7)
            self.assertAlmostEqual(p["cluster_power"], p["k"] * p["per_uid_power"], places=7)
            self.assertAlmostEqual(p["cluster_power_ratio_vs_k1"], p["k"] ** (-2.75), places=6)


class TestL4Yuma(unittest.TestCase):
    def _vals(self, lazy=0.50, colluder=0.95):
        return [
            M.ValidatorProfile("V1_Honest", 100.0, 0.98),
            M.ValidatorProfile("V2_Honest", 100.0, 0.97),
            M.ValidatorProfile("V3_Honest", 100.0, 0.99),
            M.ValidatorProfile("V4_Honest", 100.0, 0.96),
            M.ValidatorProfile("V5_LazyRandom", 100.0, lazy),
            M.ValidatorProfile("V6_Colluder", 100.0, colluder, special_target="M9", special_bias=400.0),
        ]

    def _miners(self):
        return [M.MinerElo("M1", 1660.0), M.MinerElo("M9", 1370.0)]

    def test_honeypot_gate_and_slash_formula(self):
        for acc in (0.0, 0.5, 0.70, 0.899):
            self.assertEqual(M.honeypot_weight(acc), 0.0)
            self.assertAlmostEqual(M.honeypot_slash(acc, 100.0), 0.25 * (1 - acc) * 100.0)
        self.assertEqual(M.honeypot_weight(0.90), 1.0)
        self.assertEqual(M.honeypot_slash(0.90, 100.0), 0.0)
        cons, outs, _ = M.run_l4(self._vals(), self._miners(), 60.0, [])
        lazy = [o for o in outs if o.vid == "V5_LazyRandom"][0]
        self.assertEqual(lazy.weight, 0.0)
        self.assertAlmostEqual(lazy.hp_slash, 12.5)
        self.assertEqual(lazy.dividends, 0.0)

    def test_honeypot_failure_sweep(self):
        points = R.honeypot_failure_sweep()["points"]
        for p in points:
            if p["honeypot_accuracy"] < 0.90:
                self.assertEqual(p["weight"], 0.0)
                self.assertGreater(p["slash"], 0.0)
                self.assertAlmostEqual(p["expected_slash"], p["slash"], places=6)
            else:
                self.assertEqual(p["weight"], 1.0)
                self.assertEqual(p["slash"], 0.0)
                self.assertEqual(p["expected_slash"], 0.0)

    def test_yuma_clip_bounds_minority_inflation(self):
        cons, outs, _ = M.run_l4(self._vals(), self._miners(), 60.0, [])
        self.assertLess(cons["M9"] - 1370.0, 60.0)
        coll = [o for o in outs if o.vid == "V6_Colluder"][0]
        self.assertLessEqual(coll.clip_adjustment["M9"], 0.0)
        # the colluder's clipped vote stays within item_delta of the reference
        raw_vote = coll.individual_elo["M9"]
        clipped_vote = raw_vote + coll.clip_adjustment["M9"]
        reference = 1370.0
        self.assertLessEqual(clipped_vote - reference, M.ITEM_CLIP_DELTA + 1e-6)
        self.assertGreater(raw_vote - clipped_vote, 0.0)
        # honest validators within the band keep their vote unchanged
        v1 = [o for o in outs if o.vid == "V1_Honest"][0]
        k = "M9"
        honest_ref = v1.individual_elo[k] - 0.0
        self.assertLessEqual(abs(honest_ref - reference), M.ITEM_CLIP_DELTA)
        # honest validators are not clipped on a normal miner
        v1 = [o for o in outs if o.vid == "V1_Honest"][0]
        self.assertAlmostEqual(v1.clip_adjustment["M1"], 0.0)

    def test_consensus_clip_function(self):
        self.assertEqual(M.consensus_clip(1700, 1500, 60), 1560)
        self.assertEqual(M.consensus_clip(1400, 1500, 60), 1440)
        self.assertEqual(M.consensus_clip(1510, 1500, 60), 1510)


class TestProfit(unittest.TestCase):
    def test_miner_epoch_profit_exact(self):
        self.assertAlmostEqual(M.miner_epoch_profit(100.0, 30.0, 8.0, 20.0), 42.0)


class TestFullResults(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = R.build_results()

    def test_all_invariants_pass(self):
        failed = [k for k, v in self.data["verification"].items() if not v]
        self.assertEqual(failed, [])

    def test_identity_every_miner_row(self):
        for k, m in self.data["miner_summary"].items():
            lhs = m["total_reward"] - m["total_slashed"] - m["total_bond_forfeited"] \
                - m["total_registration_fee"] - m["total_cost"]
            self.assertAlmostEqual(lhs, m["total_net_profit"], places=4, msg=k)
        for e in self.data["epoch_series"]:
            for k, m in e["miners"].items():
                lhs = m["reward"] - m["slash"] - m["bond_forfeited"] - m["registration_fee"] - m["cost"]
                self.assertAlmostEqual(lhs, m["net_profit"], places=4, msg=(e["epoch"], k))

    def test_slash_bond_disjoint_values(self):
        ms = self.data["miner_summary"]
        self.assertEqual(ms["M5_ClippingLazy"]["total_slashed"], 0.0)
        self.assertAlmostEqual(ms["M5_ClippingLazy"]["total_bond_forfeited"], 160.0)
        self.assertAlmostEqual(ms["M5_ClippingLazy"]["total_cost"], 120.0)
        self.assertAlmostEqual(ms["M5_ClippingLazy"]["total_net_profit"], -280.0)
        self.assertAlmostEqual(ms["M6_Plagiarist"]["total_slashed"], 1200.0)
        self.assertAlmostEqual(ms["M6_Plagiarist"]["total_bond_forfeited"], 160.0)
        self.assertAlmostEqual(ms["M6_Plagiarist"]["total_cost"], 80.0)
        self.assertAlmostEqual(ms["M6_Plagiarist"]["total_net_profit"], -1440.0)
        self.assertEqual(ms["M8_FrontRunner"]["total_slashed"], 0.0)
        self.assertAlmostEqual(ms["M8_FrontRunner"]["total_bond_forfeited"], 160.0)
        self.assertLess(ms["M8_FrontRunner"]["total_net_profit"], 0)

    def test_winners_and_losers(self):
        ms = self.data["miner_summary"]
        for k in ("M1_EliteCraft", "M2_EliteUnity", "M3_StandardA", "M4_StandardB"):
            self.assertGreater(ms[k]["total_net_profit"], 0)
            self.assertGreater(ms[k]["roi_pct"], 0)
        for k in ("M5_ClippingLazy", "M6_Plagiarist", "M7_SybilFarm", "M8_FrontRunner"):
            self.assertLess(ms[k]["total_net_profit"], 0, k)
        votes = self.data["validator_summary"]
        self.assertLess(votes["V5_LazyRandom"]["net_profit"], 0)
        self.assertGreater(votes["V5_LazyRandom"]["total_slashed"], 0)
        for k in ("V1_Honest", "V2_Honest", "V3_Honest", "V4_Honest"):
            self.assertGreater(votes[k]["net_profit"], 0)

    def test_collusion_joint_surplus_negative(self):
        co = self.data["coalition_analysis"]
        self.assertLessEqual(co["collusion_miner_delta_vs_honest_baseline"], 0)
        self.assertLess(co["collusion_validator_delta_vs_honest"], 0)
        self.assertLess(co["coalition_vs_honest_delta"], 0)
        self.assertNotIn("EXTRACTS", self.data["miner_summary"]["M9_ColludeMiner"]["verdict"])
        self.assertLess(self.data["miner_summary"]["M9_ColludeMiner"]["roi_pct"],
                        self.data["miner_summary"]["M4_StandardB"]["roi_pct"])
        self.assertLess(self.data["validator_summary"]["V6_Colluder"]["total_dividends"],
                        self.data["validator_summary"]["V1_Honest"]["total_dividends"])

    def test_json_and_report_artifacts(self):
        data = json.loads((SIM_DIR / "sim_results.json").read_text(encoding="utf-8"))
        self.assertEqual(data["metadata"]["seed"], 42)
        self.assertEqual(data["metadata"]["emission_split"], {"miner": 0.41, "validator": 0.41, "treasury": 0.18})
        self.assertAlmostEqual(data["metadata"]["emission_pools_alpha"]["miner"], 410.0)
        self.assertEqual(len(data["epoch_series"]), 20)
        self.assertEqual(len(data["sweeps"]["clipping_sweep"]), 71)
        self.assertEqual([p["k"] for p in data["sweeps"]["sybil_clone_sweep"]["points"]], [1, 2, 3, 5, 10])
        live = data["sweeps"]["sybil_clone_live_sweep"]
        self.assertGreater(live[0]["net_profit"], 0)
        self.assertTrue(all(p["net_profit"] < 0 for p in live if p["k"] >= 2))
        hp = data["sweeps"]["honeypot_failure_sweep"]["points"]
        self.assertTrue(all(p["expected_slash"] == 0.0 for p in hp if p["honeypot_accuracy"] >= 0.90))
        for key in ("honest_elite", "clipping_cheater", "plagiarist", "sybil_cluster", "lazy_validator"):
            self.assertIn(key, data["worked_examples"])
        report = (SIM_DIR / "SIMULATION_REPORT.md").read_text(encoding="utf-8")
        self.assertIn("coalition_vs_honest_delta", report)
        self.assertIn("k^-2.75", report)
        self.assertNotIn("EXTRACTS SURPLUS", report)
        self.assertIn("| Check | Result |", report)
        self.assertEqual(report.count("| **FAIL** |"), 0)
        self.assertIn("29/29 passed", report)

    def test_determinism(self):
        a = json.dumps(self.data, sort_keys=True)
        b = json.dumps(R.build_results(), sort_keys=True)
        self.assertEqual(a, b)


if __name__ == "__main__":
    unittest.main()
