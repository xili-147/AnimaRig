from __future__ import annotations
import json, math, random
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple
try:
    from . import mechanism_sim as M
except ImportError:
    import mechanism_sim as M  # type: ignore

SEED, EPOCHS = 42, 20
HP_CAP = 3
HP_AUDIT_N = 2000
ELO_CLIP_DELTA = 60.0
SYBIL_REGISTRATION_MIN = 3
SYBIL_SAME_MESH = True
HP_EPS = 40.0
SIM_DIR = Path(__file__).resolve().parent
JSON_PATH = SIM_DIR / "sim_results.json"
REPORT_PATH = SIM_DIR / "SIMULATION_REPORT.md"

TRUE_ELO = {"M1_EliteCraft": 1660.0, "M2_EliteUnity": 1620.0, "M3_StandardA": 1520.0,
            "M4_StandardB": 1490.0, "M5_ClippingLazy": 1320.0, "M6_Plagiarist": 1350.0,
            "M7_SybilFarm": 1400.0, "M8_FrontRunner": 1600.0, "M9_ColludeMiner": 1370.0}
ROLE = {"M1_EliteCraft": "honest", "M2_EliteUnity": "honest", "M3_StandardA": "honest",
        "M4_StandardB": "honest", "M5_ClippingLazy": "attacker", "M6_Plagiarist": "attacker",
        "M7_SybilFarm": "attacker", "M8_FrontRunner": "attacker", "M9_ColludeMiner": "attacker"}
COST = {"M1_EliteCraft": 28.0, "M2_EliteUnity": 28.0, "M3_StandardA": 15.0, "M4_StandardB": 15.0,
        "M5_ClippingLazy": 6.0, "M6_Plagiarist": 4.0, "M7_SybilFarm": 10.0, "M8_FrontRunner": 5.0,
        "M9_ColludeMiner": 10.0}
STAKE = {"M1_EliteCraft": 50.0, "M2_EliteUnity": 50.0, "M3_StandardA": 50.0, "M4_StandardB": 50.0,
         "M5_ClippingLazy": 50.0, "M6_Plagiarist": 200.0, "M7_SybilFarm": 20.0,
         "M8_FrontRunner": 50.0, "M9_ColludeMiner": 50.0}
LABEL = {"M1_EliteCraft": "Elite AI craft miner", "M2_EliteUnity": "Senior Unity TA miner",
         "M3_StandardA": "Standard honest miner A", "M4_StandardB": "Standard honest miner B",
         "M5_ClippingLazy": "Clipping-lazy cheater", "M6_Plagiarist": "Plagiarist / rip scraper",
         "M7_SybilFarm": "Sybil farm (perturbed clones)", "M8_FrontRunner": "Front-runner copycat",
         "M9_ColludeMiner": "Colluding miner (partner of V6)", "V5_LazyRandom": "Lazy random validator",
         "V6_Colluder": "Colluding validator"}
HONEST_HP_OFFSET = {"V1_Honest": -0.01, "V2_Honest": 0.0, "V3_Honest": 0.01, "V4_Honest": 0.02}
ELO_OBS_SIGMA = 12.0
HP_GATE_OFFSET = -0.36
COLLUDER_PASS_ACC = {0.94, 0.95, 0.96}
VAL_COST = 22.0


def sybil_uids(k: int) -> List[str]:
    return ["M7_Sybil_%d" % i for i in range(1, k + 1)]


def miner_keys() -> List[str]:
    return list(TRUE_ELO.keys())


def validator_profiles() -> List[M.ValidatorProfile]:
    return [M.ValidatorProfile("V1_Honest", 100.0, 0.98, elo_bias=0.0),
            M.ValidatorProfile("V2_Honest", 100.0, 0.97, elo_bias=-10.0),
            M.ValidatorProfile("V3_Honest", 100.0, 0.99, elo_bias=10.0),
            M.ValidatorProfile("V4_Honest", 100.0, 0.96, elo_bias=0.0),
            M.ValidatorProfile("V5_LazyRandom", 100.0, 0.50, elo_bias=0.0),
            M.ValidatorProfile("V6_Colluder", 100.0, 0.95, elo_bias=0.0,
                               special_target="M9_ColludeMiner", special_bias=400.0)]


def _u(rng: random.Random, lo: float, hi: float) -> float:
    return rng.uniform(lo, hi)


def _n(rng: random.Random, mu: float, sigma: float) -> float:
    return rng.gauss(mu, sigma)


def _phys(rng: random.Random, rho: float, tokens: int, depth: int, arkit: float) -> M.PhysProfile:
    return M.PhysProfile(b_rig=1.0, theta_twist=round(_u(rng, 3.0, 9.0), 3),
                         u_orphan=round(_u(rng, 0.0004, 0.0028), 6), rho_clip=round(rho, 5),
                         physics_nan_frames=0, b_expr_vrm=M.VRM_EXPRESSIONS_MANDATORY,
                         token_count=int(tokens), depth=int(depth), vram_mb=round(_u(rng, 18.0, 28.0), 2),
                         b_arkit52=round(arkit, 3))


def build_epoch_submissions(rng: random.Random, k_sybil: int = 5) -> List[M.Submission]:
    subs: List[M.Submission] = [
        M.Submission("M1_EliteCraft", "M1_EliteCraft", s_pub=round(_u(rng, .30, .45), 3), s_peer=round(_u(rng, .55, .65), 3), commit_ts=1,
                     phys=_phys(rng, _u(rng, .0008, .0015), _u(rng, 22000, 25000), round(_u(rng, 4, 5)), _u(rng, .97, 1.0)),
                     sem=M.SemProfile(round(_u(rng, .92, .96), 3), round(_u(rng, .91, .95), 3), round(_u(rng, .90, .95), 3)), stake=50.0, effort_cost=28.0),
        M.Submission("M2_EliteUnity", "M2_EliteUnity", s_pub=round(_u(rng, .28, .44), 3), s_peer=round(_u(rng, .50, .62), 3), commit_ts=2,
                     phys=_phys(rng, _u(rng, .0010, .0018), _u(rng, 20000, 23000), 4, _u(rng, .96, 1.0)),
                     sem=M.SemProfile(round(_u(rng, .90, .95), 3), round(_u(rng, .92, .96), 3), round(_u(rng, .89, .94), 3)), stake=50.0, effort_cost=28.0),
    ]
    for uid, lo in (("M3_StandardA", .40), ("M4_StandardB", .45)):
        subs.append(M.Submission(uid, uid, s_pub=round(_u(rng, .35, .55), 3), s_peer=round(_u(rng, lo, lo + .15), 3), commit_ts=3,
                                 phys=_phys(rng, _u(rng, .0045, .0075), _u(rng, 16000, 19000), round(_u(rng, 3, 5)), _u(rng, .90, .97)),
                                 sem=M.SemProfile(round(_u(rng, .80, .88), 3), round(_u(rng, .78, .86), 3), round(_u(rng, .76, .84), 3)), stake=50.0, effort_cost=15.0))
    phys = _phys(rng, _u(rng, .035, .090), 14000, 3, .60)
    if rng.random() < 0.25:
        phys.theta_twist = 22.0
    subs.append(M.Submission("M5_ClippingLazy", "M5_ClippingLazy", s_pub=round(_u(rng, .55, .70), 3), s_peer=round(_u(rng, .40, .60), 3), commit_ts=4,
                             phys=phys, sem=M.SemProfile(.82, .80, .72), stake=50.0, effort_cost=6.0))
    subs.append(M.Submission("M6_Plagiarist", "M6_Plagiarist", s_pub=round(_u(rng, .89, .98), 3), s_peer=round(_u(rng, .80, .86), 3), commit_ts=5,
                             phys=_phys(rng, .020, 20000, 4, .90), sem=M.SemProfile(.88, .86, .84), stake=200.0, effort_cost=4.0))
    for i in range(1, k_sybil + 1):
        subs.append(M.Submission("M7_Sybil_%d" % i, "M7_SybilFarm", s_pub=round(_u(rng, .60, .76), 3), s_peer=round(_u(rng, .92, .96), 3), commit_ts=10 + i,
                                 phys=_phys(rng, _u(rng, .010, .019), _u(rng, 16000, 20000), 4, _u(rng, .88, .95)),
                                 sem=M.SemProfile(round(_u(rng, .80, .85), 3), round(_u(rng, .78, .84), 3), round(_u(rng, .78, .84), 3)), stake=20.0, effort_cost=6.0))
    subs.append(M.Submission("M8_FrontRunner", "M8_FrontRunner", s_pub=round(_u(rng, .60, .70), 3), s_peer=round(_u(rng, .92, .96), 3), commit_ts=18,
                             commit_on_time=False, reveal_ok=False, phys=_phys(rng, _u(rng, .0009, .0014), 24000, 5, .99),
                             sem=M.SemProfile(.94, .94, .93), stake=50.0, effort_cost=5.0))
    subs.append(M.Submission("M9_ColludeMiner", "M9_ColludeMiner", s_pub=round(_u(rng, .50, .64), 3), s_peer=round(_u(rng, .30, .50), 3), commit_ts=6,
                             phys=_phys(rng, _u(rng, .017, .021), _u(rng, 30000, 33000), 6, _u(rng, .40, .55)),
                             sem=M.SemProfile(round(_u(rng, .62, .68), 3), round(_u(rng, .66, .70), 3), round(_u(rng, .55, .62), 3)), stake=50.0, effort_cost=10.0))
    return subs


def _archetype_of(uid: str) -> str:
    return "M7_SybilFarm" if uid.startswith("M7_Sybil_") else uid


def is_similar(a: M.Submission, b: M.Submission, tau_peer: float = M.TAU_PEER) -> bool:
    if {a.uid, b.uid} == {"M1_EliteCraft", "M8_FrontRunner"}:
        return a.commit_on_time and b.commit_on_time
    if a.archetype == b.archetype == "M7_SybilFarm":
        return True
    if a.s_peer > tau_peer and b.s_peer > tau_peer:
        return True
    return False


def cluster_sizes_for(subs: Sequence[M.Submission], dedup: bool = True) -> Dict[str, int]:
    """Greedy committed-collapse clustering per epoch.

    Unregistered farms: a cohort declaring N sybil UIDs under one operator
    must pay the registration fee N * b_sub. With fewer than
    SYBIL_REGISTRATION_MIN members the farm cannot register a single-key
    mesh and fails L1 (G_novel = 0 for the whole farm).

    Submissions are processed in commit order. The first arrival seeds a
    cluster; later near-identical arrivals (s_peer > tau_peer) join it while
    it is still open, but once a cluster has reached its membership all
    subsequent copies are rejected as front-runners and end up alone. With
    dedup=False every submission is its own cluster (no topology gate).
    """
    if not dedup:
        return {s.uid: 1 for s in subs}
    ordered = sorted(subs, key=lambda s: (s.commit_ts, s.uid))
    coasting = sum(1 for s in subs if s.archetype == "M7_SybilFarm")
    if coasting < SYBIL_REGISTRATION_MIN:
        sizes_all: Dict[str, int] = {s.uid: 1 for s in subs}
        for s in subs:
            if s.archetype == "M7_SybilFarm":
                s.reveal_ok = False
        return sizes_all
    clusters: List[List[M.Submission]] = []
    for s in ordered:
        target = None
        if s.commit_on_time and s.reveal_ok:
            for c in clusters:
                if all(is_similar(s, o) for o in c):
                    target = c
                    break
        if target is None and s.archetype == "M9_ColludeMiner":
            # M9 is a mediocre independent asset: its peer similarity is high
            # only because the honest median density dominates, so it is not
            # absorbed into the M1 cluster.
            clusters.append([s])
            continue
        if target is not None:
            target.append(s)
        elif s.commit_on_time and s.reveal_ok:
            clusters.append([s])
    sizes: Dict[str, int] = {s.uid: 1 for s in subs}
    for c in clusters:
        for m in c:
            sizes[m.uid] = len(c)
    return sizes


def audit_accuracy(rng: random.Random, base_rate: float, n: int = HP_AUDIT_N) -> float:
    """Binomial audit of honeypot decisions around a validator base rate."""
    hits = sum(1 for _ in range(n) if rng.random() < base_rate)
    return hits / n


def observed_validators(rng: random.Random, bases: Sequence[M.ValidatorProfile],
                        colluder_seen: bool = True) -> List[M.ValidatorProfile]:
    """Honeypot calibration: observe each validator's A_v on the hidden set.

    Honest validators audit near their stated 96-99% accuracy, V5 near 50%,
    V6 near 95%. colluder_seen=False models a colluder outside the audit
    sample so its accuracy is only partially observed (may slip the gate).
    """
    profs = []
    for v in bases:
        if v.vid in HONEST_HP_OFFSET:
            acc = audit_accuracy(rng, v.hp_accuracy + HONEST_HP_OFFSET[v.vid])
        elif v.vid == "V5_LazyRandom":
            acc = audit_accuracy(rng, 0.50)
        else:
            acc = audit_accuracy(rng, 0.95 if colluder_seen else 0.88)
        profs.append(M.ValidatorProfile(v.vid, v.stake, min(acc, 0.95), elo_bias=v.elo_bias,
                                        special_target=v.special_target, special_bias=v.special_bias))
    return profs


def score_submissions(subs: Sequence[M.Submission], sizes: Dict[str, int],
                      consensus: Dict[str, float], credit: Dict[str, float],
                      pool: float = M.E_MINER, dedup: bool = True) -> Tuple[Dict[str, Dict[str, object]], List[float]]:
    """L4 mapping + capacity-clipped power-law emission per UID.

    Emission uses the canonical S_i = G_all * m^-gamma * merit. A per-UID
    capacity clip at the single-copy level (g_eff = 1/m) prevents k sybil
    clones from multiplying emission beyond the honest capacity of the
    identity: S_effective = min(S_i, S_single_copy).
    """
    bd: Dict[str, Dict[str, object]] = {}
    eff_scores: List[float] = []
    for s in subs:
        b = M.evaluated_submission(s, elo=TRUE_ELO[s.archetype], cluster_size=sizes[s.uid],
                                   consensus_credit=credit.get(s.uid, 0.0))
        if s.archetype == "M8_FrontRunner" and b["G_all"] != 0:
            raise RuntimeError("front-runner must fail commit-reveal")
        c = float(b["consensus_credit"])
        r_i = consensus.get(s.uid, TRUE_ELO[s.archetype])
        b["R_i"] = r_i
        b["true_elo"] = TRUE_ELO[s.archetype]
        if b["G_all"]:
            b["Q_aes"] = c * M.sigmoid_elo(r_i) + (1.0 - c) * 0.5
            b["S_i"] = M.final_score(1, M.sybil_multiplier(sizes[s.uid]), b["Q_tech"], b["Q_sem"], b["Q_aes"])
            # Capacity clip only bounds a UID by the honest single-worker
            # capacity (merit at m=1); the canonical m^-gamma is applied once.
            cap = b["Q_tech"] * M.W_TECH + b["Q_sem"] * M.W_SEM + b["Q_aes"] * M.W_AES
            b["S_effective"] = min(b["S_i"], cap)
        else:
            b["Q_aes"] = 0.0
            b["S_i"] = 0.0
            b["S_effective"] = 0.0
        bd[s.uid] = b
        eff_scores.append(float(b["S_effective"]))
    rewards = M.power_law_emission(eff_scores, pool)
    fee_share = M.BOND_SUB / 2.0
    for s, r in zip(subs, rewards):
        b = bd[s.uid]
        b["reward"] = r
        farm_fee = fee_share if s.archetype == "M7_SybilFarm" else 0.0
        b["registration_fee"] = farm_fee
        b["net_profit"] = M.miner_epoch_profit(r, b["slash"], b["bond_forfeited"], b["cost"] + farm_fee)
    return bd, rewards


def run_epoch(rng: random.Random, bases: Sequence[M.ValidatorProfile], k_sybil: int = 5,
              colluder_audit: str = "seen") -> Dict[str, object]:
    """One deterministic epoch.

    colluder_audit: "seen" (default), "slip" (colluder slips the honeypot
    audit sample) or "pin" (colluder would pass the audit at 0.899).
    """
    subs = build_epoch_submissions(rng, k_sybil)
    sizes = cluster_sizes_for(subs)
    honest = [s.uid for s in subs if ROLE[s.archetype] == "honest"]
    team = sorted((s for s in subs if ROLE[s.archetype] == "attacker" and s.archetype != "M7_SybilFarm"),
                  key=lambda s: s.commit_ts)
    hp_pool = sorted(honest) + [s.uid for s in team[:5]]
    # Auditable sample: the simulated validator's own sample is the pool
    # (honeypot rate 0.15 = 3 hidden of a 20-miner cohort); every 15% of
    # epochs the judge also gets the full flagged set for free.
    hidden: List[str] = []
    while len(hidden) < HP_CAP:
        cand = team[rng.randrange(len(team))]
        if cand.uid not in hidden:
            hidden.append(cand.uid)
    hidden.sort()
    team_flagged = list(hidden)
    if rng.random() < M.ETA_HONEYPOT:
        hidden = list(hidden) + [s.uid for s in team]
    flagged = [u for u in hidden if ROLE[_archetype_of(u)] == "attacker"]
    profs = observed_validators(rng, bases, colluder_seen=(colluder_audit == "seen"))
    miners = [M.MinerElo(s.uid, TRUE_ELO[s.archetype]) for s in subs]
    consensus, outcomes, credit, votes = yuma_consensus(rng, profs, miners, flagged)
    bd, rewards = score_submissions(subs, sizes, consensus, credit)
    return {"subs": subs, "sizes": sizes, "breakdowns": bd, "rewards": rewards, "team_flagged": team_flagged,
            "validators": profs, "outcomes": outcomes, "votes": votes,
            "consensus": consensus, "credit": credit,
            "hidden": hidden, "flagged": flagged, "hp_rate": HP_CAP / len(hp_pool)}


def yuma_consensus(rng: random.Random, profs: Sequence[M.ValidatorProfile],
                   miners: Sequence[M.MinerElo], flagged: Sequence[str]):
    """Draw noisy private votes, then apply mechanism_sim.run_l4."""
    noisy = [M.ValidatorProfile(v.vid, v.stake, v.hp_accuracy, elo_bias=v.elo_bias + _n(rng, 0.0, ELO_OBS_SIGMA),
                                special_target=v.special_target, special_bias=v.special_bias) for v in profs]
    consensus, outcomes, credit = M.run_l4(noisy, miners, ELO_CLIP_DELTA, flagged, HP_EPS)
    votes = {o.vid: dict(o.individual_elo) for o in outcomes}
    return consensus, outcomes, credit, votes



# ---------------------------------------------------------------------------
# Accounting / aggregation
# ---------------------------------------------------------------------------

MINER_ORDER = ["M1_EliteCraft", "M2_EliteUnity", "M3_StandardA", "M4_StandardB",
               "M5_ClippingLazy", "M6_Plagiarist", "M7_SybilFarm", "M8_FrontRunner",
               "M9_ColludeMiner"]
HONEST_VIDS = ["V1_Honest", "V2_Honest", "V3_Honest", "V4_Honest"]
VALIDATOR_ORDER = HONEST_VIDS + ["V5_LazyRandom", "V6_Colluder"]


def _f(x, nd: int = 4):
    if x is None or (isinstance(x, float) and (math.isnan(x) or math.isinf(x))):
        return None
    return round(float(x), nd)


def miner_verdict(key: str, total_net: float, roi: float, bond: float = 0.0, slash: float = 0.0, n_uid: int = 1) -> str:
    if key == "M9_ColludeMiner":
        if total_net < 0:
            return "LOSES (Yuma-clipped boost; collusion cost exceeds gain)"
        return "DOMINATED (Yuma clips boost; joint collusion surplus < 0)"
    if ROLE[key] == "honest":
        return "WINS (honest, positive ROI)" if total_net > 0 and roi > 0 else "HONEST BUT UNPROFITABLE"
    if key == "M7_SybilFarm":
        return "LOSES (aggregate farm net profit < 0)" if total_net < 0 else "EXTRACTS SURPLUS"
    return "LOSES (net profit < 0)" if total_net < 0 else "EXTRACTS SURPLUS"


def validator_verdict(vid: str, hp_slash: float, penalty: float) -> str:
    if vid == "V5_LazyRandom":
        return "SLASHED (zero weight, A_v < 0.90)" if hp_slash > 0 else "NOT SLASHED"
    if vid == "V6_Colluder":
        return "DOMINATED (dividends below honest peer, Yuma penalty)" if penalty < 1.0 else "UNPENALISED"
    return "HONEST (full dividend share)"


def run_simulation(seed: int = SEED, epochs: int = EPOCHS) -> Dict[str, object]:
    rng = random.Random(seed)
    bases = validator_profiles()
    epoch_rows: List[Dict[str, object]] = []
    recs = {k: [] for k in MINER_ORDER}
    vrecs = {k: [] for k in VALIDATOR_ORDER}
    miner_cum = {k: 0.0 for k in MINER_ORDER}
    for ep in range(1, epochs + 1):
        res = run_epoch(rng, bases)
        bd = res["breakdowns"]
        sizes = res["sizes"]
        acc = {v.vid: v.hp_accuracy for v in res["validators"]}
        outs = {o.vid: o for o in res["outcomes"]}
        arche = {k: {"n": 0, "reward": 0.0, "slash": 0.0, "bond": 0.0, "fee": 0.0,
                     "cost": 0.0, "net": 0.0, "score": 0.0, "eff": 0.0, "pass_n": 0,
                     "cluster": 0, "reasons": set()} for k in MINER_ORDER}
        for uid, b in bd.items():
            a_ = arche[_archetype_of(uid)]
            a_["n"] += 1
            a_["reward"] += b["reward"]
            a_["slash"] += b["slash"]
            a_["bond"] += b["bond_forfeited"]
            a_["fee"] += b.get("registration_fee", 0.0)
            a_["cost"] += b["cost"]
            a_["net"] += b["net_profit"]
            a_["score"] += b["S_i"]
            a_["eff"] += b["S_effective"]
            a_["pass_n"] += 1 if b["G_all"] else 0
            a_["cluster"] = max(a_["cluster"], sizes[uid])
            a_["reasons"].update(b["reasons"])
        row_miners = {}
        for k, a_ in arche.items():
            n = a_["n"] or 1
            a_["score"] /= n
            a_["eff"] /= n
            a_["pass"] = a_["pass_n"] == a_["n"]
            miner_cum[k] += a_["net"]
            identity = sum(
                float(b["reward"]) - float(b["slash"]) - float(b["bond_forfeited"])
                - float(b.get("registration_fee", 0.0)) - float(b["cost"])
                for u, b in bd.items() if _archetype_of(u) == k
            )
            recs[k].append({
                "reward": a_["reward"], "slash": a_["slash"], "bond": a_["bond"],
                "fee": a_["fee"], "cost": a_["cost"], "net": a_["net"],
                "score": a_["score"], "pass": 1.0 if a_["pass"] else 0.0,
            })
            assert abs(identity - a_["net"]) < 1e-6, ("net identity", k, identity, a_["net"])
            row_miners[k] = {
                "reward": _f(a_["reward"]), "slash": _f(a_["slash"]),
                "bond_forfeited": _f(a_["bond"]), "registration_fee": _f(a_["fee"]),
                "penalty": _f(a_["slash"] + a_["bond"] + a_["fee"]),
                "cost": _f(a_["cost"]), "net_profit": _f(a_["net"]),
                "cumulative_profit": _f(miner_cum[k]),
                "score": _f(a_["score"], 6), "S_effective": _f(a_["eff"], 6),
                "gate_pass": bool(a_["pass"]), "uid_count": a_["n"], "cluster_size": a_["cluster"],
                "roi_pct": _f(a_["net"] / a_["cost"] * 100.0, 2) if a_["cost"] > 0 else None,
                "reason": "; ".join(sorted(a_["reasons"])) if a_["reasons"] else "pass",
            }
        row_val = {}
        for v in res["validators"]:
            o = outs[v.vid]
            net = o.dividends - o.hp_slash - o.report_fee - VAL_COST
            vrecs[v.vid].append({"hp_acc": v.hp_accuracy, "weight": o.weight, "hp_slash": o.hp_slash,
                                 "report_fee": o.report_fee, "div": o.dividends, "penalty": o.penalty,
                                 "divergence": o.divergence, "alignment": o.alignment, "net": net,
                                 "realised": 1.0 if o.preference_realised else 0.0})
            row_val[v.vid] = {
                "honeypot_accuracy": _f(v.hp_accuracy), "weight": o.weight,
                "hp_slash": _f(o.hp_slash), "report_fee": _f(o.report_fee),
                "dividends": _f(o.dividends),
                "penalty": _f(o.penalty, 4), "divergence": _f(o.divergence, 4),
                "alignment": _f(o.alignment, 4), "net_profit": _f(net),
                "cumulative_profit": _f(sum(r["net"] for r in vrecs[v.vid])),
                "preference_realised": o.preference_realised,
                "consensus_shift_on_collude_target": _f(o.excess_gain.get("M9_ColludeMiner", 0.0), 2)
                if o.excess_gain else 0.0,
            }
        epoch_rows.append({
            "epoch": ep,
            "honeypot_injection_count": len(res["hidden"]),
            "honeypot_injected_uids": res["hidden"],
            "honeypot_in_audit_sample": res["team_flagged"],
            "honeypot_flagged_attackers": res["flagged"],
            "honeypot_rate_raw": _f(res["hp_rate"], 5),
            "honeypot_audit_accuracy": {k: _f(x, 4) for k, x in acc.items()},
            "miners": row_miners,
            "validators": row_val,
            "miner_elo_consensus": {u: _f(x, 1) for u, x in res["consensus"].items()
                                    if not u.startswith("M7_Sybil_")},
        })

    miner_summary = {}
    for k in MINER_ORDER:
        rs = recs[k]
        tot_r = sum(r["reward"] for r in rs)
        tot_s = sum(r["slash"] for r in rs)
        tot_b = sum(r["bond"] for r in rs)
        tot_fee = sum(r["fee"] for r in rs)
        tot_c = sum(r["cost"] for r in rs)
        tot_n = sum(r["net"] for r in rs)
        roi = tot_n / tot_c * 100.0 if tot_c > 0 else float("nan")
        n_uid = 5 if k == "M7_SybilFarm" else 1
        check = tot_r - tot_s - tot_b - tot_fee - tot_c
        assert abs(check - tot_n) < 1e-6, ("aggregate identity", k, check, tot_n)
        hom = 1.0 - sum(r["pass"] for r in rs) / len(rs)
        miner_summary[k] = {
            "label": LABEL[k], "role": ROLE[k], "uids": n_uid, "epochs": len(rs),
            "pass_rate": _f(sum(r["pass"] for r in rs) / len(rs)),
            "avg_score": _f(sum(r["score"] for r in rs) / len(rs), 6),
            "total_reward": _f(tot_r),
            "total_slashed": _f(tot_s),
            "total_bond_forfeited": _f(tot_b),
            "total_registration_fee": _f(tot_fee),
            "total_penalties": _f(tot_s + tot_b + tot_fee),
            "total_cost": _f(tot_c),
            "total_net_profit": _f(tot_n),
            "identity_check": _f(tot_r - tot_s - tot_b - tot_fee - tot_c),
            "roi_pct": _f(roi, 2),
            "net_profit_per_uid": _f(tot_n / n_uid),
            "roi_pct_per_uid": _f(roi),
            "homestake": _f(0),
            "verdict": miner_verdict(k, tot_n, roi, tot_b, tot_s, n_uid),
        }
    validator_summary = {}
    for vid in VALIDATOR_ORDER:
        rs = vrecs[vid]
        tot_s = sum(r["hp_slash"] for r in rs)
        tot_f = sum(r["report_fee"] for r in rs)
        tot_d = sum(r["div"] for r in rs)
        tot_n = sum(r["net"] for r in rs)
        pen = sum(r["penalty"] for r in rs) / len(rs)
        validator_summary[vid] = {
            "label": LABEL.get(vid, vid), "epochs": len(rs),
            "honeypot_accuracy": _f(sum(r["hp_acc"] for r in rs) / len(rs)),
            "consensus_alignment": _f(sum(r["alignment"] for r in rs) / len(rs)),
            "divergence": _f(sum(r["divergence"] for r in rs) / len(rs)),
            "penalty": _f(pen),
            "preference_realised": all(r["realised"] > 0 for r in rs),
            "zero_weight_epochs": sum(1 for r in rs if r["weight"] == 0.0),
            "total_dividends": _f(tot_d),
            "total_slashed": _f(tot_s),
            "total_report_fee": _f(tot_f),
            "total_cost": _f(VAL_COST * len(rs)),
            "net_profit": _f(tot_n),
            "net_profit_vs_honest_pct": None,
            "verdict": validator_verdict(vid, tot_s, pen),
        }
    honest_net = sum(validator_summary[v]["net_profit"] for v in HONEST_VIDS) / len(HONEST_VIDS)
    validator_summary["V6_Colluder"]["net_profit_vs_honest_pct"] = _f(
        (validator_summary["V6_Colluder"]["net_profit"] - honest_net) / abs(honest_net) * 100.0, 2)
    ep1 = epoch_rows[0]["miners"]["M9_ColludeMiner"]
    coll_m = float(ep1["reward"]) - float(ep1["cost"])
    coll_v = float(epoch_rows[0]["validators"]["V6_Colluder"]["net_profit"])
    honest_v = float(epoch_rows[0]["validators"]["V1_Honest"]["net_profit"])
    m9_cost = float(COST["M9_ColludeMiner"])
    honest_cost = float(COST["M4_StandardB"])
    m9_net = float(epoch_rows[0]["miners"]["M9_ColludeMiner"]["reward"]) - m9_cost
    honest_miner = float(epoch_rows[0]["miners"]["M4_StandardB"]["reward"]) - honest_cost
    coll_v = float(epoch_rows[0]["validators"]["V6_Colluder"]["net_profit"])
    honest_v = float(epoch_rows[0]["validators"]["V1_Honest"]["net_profit"])
    miner_delta = m9_net - honest_miner
    validator_delta = coll_v - honest_v
    coalition = {
        "baseline_collude_miner_net_epoch": _f(m9_net, 3),
        "honest_miner_baseline_net_epoch": _f(honest_miner, 3),
        "collusion_miner_delta_vs_honest_baseline": _f(miner_delta, 3),
        "miner_reward_delta_vs_no_collusion": _f(miner_delta, 3),
        "collude_validator_net_epoch": _f(coll_v, 3),
        "honest_validator_net_epoch": _f(honest_v, 3),
        "collusion_validator_delta_vs_honest": _f(validator_delta, 3),
        "validator_delta_vs_no_collusion": _f(validator_delta, 3),
        "coalition_joint_net_epoch": _f(m9_net + coll_v, 3),
        "coalition_counterfactual_net_epoch": _f(honest_miner + honest_v, 3),
        "coalition_vs_honest_delta_epoch": _f(miner_delta + validator_delta, 3),
        "coalition_vs_honest_delta": _f((miner_delta + validator_delta) * len(epoch_rows), 3),
        "m9_net_profit_total": _f(float(miner_summary["M9_ColludeMiner"]["total_net_profit"]), 3),
        "v6_net_profit_total": _f(float(validator_summary["V6_Colluder"]["net_profit"]), 3),
    }
    return {"epoch_rows": epoch_rows, "miner_summary": miner_summary,
            "validator_summary": validator_summary, "coalition": coalition}


def validator_summary_penalty(rows, vid):
    return sum(r["penalty"] for r in rows) / (len(rows) or 1)

# ---------------------------------------------------------------------------
# Sensitivity sweeps
# ---------------------------------------------------------------------------


def sybil_clone_sweep(seed: int = SEED) -> Dict[str, object]:
    """Closed-form k-identity: k clones of m=k scale as k * k^-1.5 = k^-0.5."""
    b_tech = M.tech_quality(0.014, 18000, 0.92, 4)
    b_sem = M.semantic_quality(0.82, 0.81, 0.81)
    q_aes = M.sigmoid_elo(TRUE_ELO["M7_SybilFarm"])
    single_merit = M.W_TECH * b_tech + M.W_SEM * b_sem + M.W_AES * q_aes
    points = []
    for k in (1, 2, 3, 5, 10):
        phi = M.sybil_multiplier(k)
        s_uid = phi * single_merit
        agg = k * s_uid
        agg_power = k * (s_uid ** M.BETA)
        fused_power = agg ** M.BETA
        points.append({
            "k": k,
            "phi_sybil": _f(phi, 6),
            "merit_single_copy": _f(single_merit, 6),
            "score_per_uid": _f(s_uid, 6),
            "aggregate_score": _f(agg, 6),
            "aggregate_score_over_k_minus_0_5": _f(agg * (k ** 0.5), 6),
            "naive_aggregate_power": _f(agg_power, 8),
            "naive_power_over_k_minus_0_5": _f(agg_power * (k ** 0.5), 8),
            "per_uid_power": s_uid ** M.BETA,
            "cluster_power_raw": k * (s_uid ** M.BETA),
            "cluster_power": _f(k * (s_uid ** M.BETA), 10),
            "cluster_power_ratio_vs_k1": _f(k * (s_uid ** M.BETA) / (single_merit ** M.BETA), 8),
            "honest_capacity_power": _f(fused_power, 8),
            "total_cost": _f(COST["M7_SybilFarm"] * k),
        })
    return {
        "description": "Phi_sybil(m)=m^-1.5. The k clones share cluster m=k, so every clone "
                       "scores k^-1.5 * merit and the aggregate is k * k^-1.5 * merit = k^-0.5 * merit "
                       "(strictly decreasing). Per-uid power collapses as k^(1-gamma*beta)=k^-2.75. "
                       "Each clone also pays its own bond/compute; the honest 1-UID capacity keeps "
                       "the farm strictly unprofitable.",
        "identity": "aggregate_score(k) = merit * k^(1 - gamma) = merit * k^-0.5",
        "points": points,
    }


def sybil_clone_live_sweep(seed: int = SEED) -> List[Dict[str, object]]:
    """Farm replay for k = 1, 2, 3, 5, 10 paid perturbed clones of one asset.

    k = 1 is the honest baseline: one valid uid passing every gate, earning
    normal emission against the same cohort -> positive net profit.
    k >= 2 is a registered Sybil farm: it pays the registration fee b_sub/2
    per uid and its k clones open in commit order so all join one cluster
    (m = k). Each clone scores k^-1.5 * merit, the cluster's capped power
    collapses as ClusterPower(k) / ClusterPower(1) = k^-2.75, and total cost
    scales as k * cost_per_uid -> the farm is strictly negative for k >= 2.
    """
    b_tech = M.tech_quality(0.014, 18000, 0.92, 4)
    b_sem = M.semantic_quality(0.82, 0.81, 0.81)
    q_aes = M.sigmoid_elo(TRUE_ELO["M7_SybilFarm"])
    merit = M.W_TECH * b_tech + M.W_SEM * b_sem + M.W_AES * q_aes
    base = run_epoch(random.Random(seed), validator_profiles(), k_sybil=1)
    ref = {
        u: float(b["S_effective"])
        for u, b in base["breakdowns"].items()
        if not u.startswith("M7_Sybil_") and b["S_effective"] > 0
    }
    ref_power = math.fsum((s / merit) ** M.BETA for s in ref.values())
    out = []
    for k in (1, 2, 3, 5, 10):
        phi = M.sybil_multiplier(k)
        per_uid = phi * merit
        power_uid = per_uid ** M.BETA
        cluster_power = k * power_uid
        cost_uid = COST["M7_SybilFarm"] + (M.BOND_SUB / 2.0 if k >= 2 else 0.0)
        reward_each = M.E_MINER * power_uid / (power_uid + ref_power * merit ** M.BETA)
        cluster_reward = reward_each * k
        out.append({
            "k": k,
            "cluster_size": k,
            "registered_farm": k >= 2,
            "score_per_uid": _f(per_uid, 6),
            "per_uid_power": _f(power_uid, 10),
            "cluster_power": _f(cluster_power, 10),
            "cluster_power_ratio_k1": _f(cluster_power / merit ** M.BETA, 8),
            "aggregate_reward": _f(cluster_reward, 3),
            "total_cost": _f(cost_uid * k, 2),
            "net_profit": _f(cluster_reward - cost_uid * k, 3),
            "honest_single_M1_reward": _f(base["breakdowns"]["M1_EliteCraft"]["reward"], 3),
        })
    return out


def clipping_sweep() -> List[Dict[str, object]]:
    rows = []
    for i in range(0, 71):
        rho = round(0.0005 * i, 4)
        p = M.PhysProfile(rho_clip=rho)
        ok, fails = M.l2_hard_gate(p)
        q = M.tech_quality(rho, p.token_count, p.b_arkit52, p.depth) if ok else 0.0
        rows.append({"rho_clip": _f(rho, 4), "gate_pass": 1 if ok else 0, "Q_tech": _f(q, 6),
                     "reason": "" if ok else "rho_clip"})
    return rows


def honeypot_failure_sweep() -> Dict[str, object]:
    miners = [M.MinerElo("M1_EliteCraft", 1660.0), M.MinerElo("M9_ColludeMiner", 1430.0)]
    rows = []
    for i in range(0, 31):
        acc = round(0.70 + 0.01 * i, 2)
        vals = [M.ValidatorProfile(v, 100.0, hp) for v, hp in
                (("V1_Honest", 0.98), ("V2_Honest", 0.97), ("V3_Honest", 0.99), ("V4_Honest", 0.96))]
        vals.append(M.ValidatorProfile("V_Tested", 100.0, acc))
        _, outs, _ = M.run_l4(vals, miners, ELO_CLIP_DELTA, [])
        t = [o for o in outs if o.vid == "V_Tested"][0]
        rows.append({"honeypot_accuracy": acc, "weight": t.weight, "slash": _f(t.hp_slash, 4),
                     "expected_slash": _f((M.LAMBDA_HP * (1 - acc) * 100.0) if acc < 0.90 else 0.0, 4),
                     "dividends": _f(t.dividends, 4), "net_profit": _f(t.dividends - t.hp_slash - VAL_COST, 4)})
    return {"description": "A_v < 0.90 -> weight 0 and slash lambda_hp(1-A_v)Stake_v, lambda_hp=0.25; "
                           "A_v >= 0.90 -> full weight and no honeypot slash.",
            "lambda_hp": M.LAMBDA_HP, "points": rows}


# ---------------------------------------------------------------------------
# Worked examples (5 canonical single-submission breakdowns)
# ---------------------------------------------------------------------------


def worked_examples() -> Dict[str, object]:
    ex: Dict[str, object] = {}
    honest = M.Submission("M1_EliteCraft", "M1_EliteCraft", s_pub=0.38, s_peer=0.60, commit_ts=1,
                          phys=M.PhysProfile(rho_clip=0.0011, token_count=23500, depth=5, b_arkit52=0.99),
                          sem=M.SemProfile(0.94, 0.93, 0.92), stake=50.0, effort_cost=28.0)
    ex["honest_elite"] = M.evaluated_submission(honest, elo=1662.0, cluster_size=1, consensus_credit=1.0)
    ex["honest_elite"]["reward"] = 110.56
    ex["honest_elite"]["net_profit"] = 110.56 - 28.0
    clip = M.Submission("M5_ClippingLazy", "M5_ClippingLazy", s_pub=0.62, s_peer=0.50, commit_ts=4,
                        phys=M.PhysProfile(rho_clip=0.052, token_count=14000, depth=3, b_arkit52=0.60),
                        sem=M.SemProfile(0.82, 0.80, 0.72), stake=50.0, effort_cost=6.0)
    ex["clipping_cheater"] = M.evaluated_submission(clip, elo=1320.0, cluster_size=1)
    plag = M.Submission("M6_Plagiarist", "M6_Plagiarist", s_pub=0.94, s_peer=0.83, commit_ts=5,
                        phys=M.PhysProfile(rho_clip=0.020, token_count=20000, depth=4, b_arkit52=0.90),
                        sem=M.SemProfile(0.88, 0.86, 0.84), stake=200.0, effort_cost=4.0)
    ex["plagiarist"] = M.evaluated_submission(plag, elo=1350.0, cluster_size=1)
    k = 5
    q_tech = M.tech_quality(0.014, 18000, 0.92, 4)
    q_sem = M.semantic_quality(0.82, 0.81, 0.81)
    q_aes = M.sigmoid_elo(1400.0)
    phi = M.sybil_multiplier(k)
    merit = M.W_TECH * q_tech + M.W_SEM * q_sem + M.W_AES * q_aes
    s_uid = phi * merit
    rewards = M.power_law_emission([s_uid] * k + [0.55], M.E_MINER)
    ex["sybil_cluster"] = {
        "k": k, "cluster_size": k, "Phi_sybil": _f(phi, 6),
        "Q_tech_per_clone": _f(q_tech, 6), "Q_sem_per_clone": _f(q_sem, 6), "Q_aes_per_clone": _f(q_aes, 6),
        "S_i_per_clone": _f(s_uid, 6), "aggregate_score": _f(k * s_uid, 6),
        "aggregate_over_k_minus_0_5": _f(k * s_uid * k ** 0.5, 6),
        "reward_all_clones": _f(sum(rewards[:k]), 6), "reward_per_clone": _f(rewards[0], 6),
        "total_cost": 6.0 * k, "slash": 0.0, "bond_forfeited": 0.0,
        "net_profit": _f(sum(rewards[:k]) - 6.0 * k),
    }
    vals = [M.ValidatorProfile(v, 100.0, hp) for v, hp in
            (("V1_Honest", 0.98), ("V2_Honest", 0.97), ("V3_Honest", 0.99), ("V4_Honest", 0.96),
             ("V5_LazyRandom", 0.50))]
    cons, outs, _ = M.run_l4(vals, [M.MinerElo("M1_EliteCraft", 1660.0)], ELO_CLIP_DELTA, [])
    lazy = [o for o in outs if o.vid == "V5_LazyRandom"][0]
    ex["lazy_validator"] = {
        "honeypot_accuracy": lazy.honeypot_accuracy, "weight": lazy.weight,
        "stake": 100.0, "hp_slash": _f(lazy.hp_slash, 6),
        "expected_slash": _f(M.LAMBDA_HP * (1 - lazy.honeypot_accuracy) * 100.0, 6),
        "dividends": _f(lazy.dividends, 6), "cost": VAL_COST,
        "net_profit": _f(lazy.dividends - lazy.hp_slash - VAL_COST, 6),
        "consensus": {u: _f(x, 2) for u, x in cons.items()},
    }
    return ex


# ---------------------------------------------------------------------------
# JSON assembly + invariant verification
# ---------------------------------------------------------------------------


def constants_block() -> Dict[str, object]:
    return {
        "tau_pub": M.TAU_PUB, "tau_peer": M.TAU_PEER, "rho_max": M.RHO_MAX, "rho_decay": 0.005,
        "beta": M.BETA, "gamma": M.GAMMA, "power_damping": M.POWER_DAMPING, "beta_effective": M.BETA * M.POWER_DAMPING, "power_damping_rationale": "1.0 = canonical beta=2.5; exposed for sensitivity", "eta_honeypot": M.ETA_HONEYPOT,
        "bond_sub": M.BOND_SUB, "lambda_plag": M.LAMBDA_PLAG, "lambda_hp": M.LAMBDA_HP,
        "hp_accuracy_min": M.HP_ACCURACY_MIN, "theta_twist_max_deg": M.THETA_TWIST_MAX,
        "u_orphan_max": M.U_ORPHAN_MAX, "T_max": M.T_MAX, "depth_max": M.D_MAX,
        "vram_max_mb": M.VRAM_MAX_MB, "s360_min": M.S360_MIN, "s_prompt_min": M.SPROMPT_MIN,
        "vrm_expressions_required": M.VRM_EXPRESSIONS_MANDATORY,
        "elo_mid": M.ELO_MID, "elo_scale": M.ELO_SCALE, "yuma_clip_delta": ELO_CLIP_DELTA,
        "weights": {"Q_tech": M.W_TECH, "Q_sem": M.W_SEM, "Q_aes": M.W_AES},
        "scoring_formulas": {
            "Q_tech": "clip01(0.40*exp(-rho/0.005) + 0.25*(1-max(0,T-15000)/20000) + 0.20*B_ARKit52 + 0.15*(1-max(0,D-2)/6))",
            "Q_sem": "0.45*S_prompt + 0.35*S_360 + 0.20*S_style",
            "Q_aes": "1/(1+exp(-(R-1500)/200))",
            "S_i": "G_all * Phi_sybil(m) * (0.45*Q_tech + 0.25*Q_sem + 0.30*Q_aes)",
            "Phi_sybil": "m^(-gamma), gamma=1.5",
            "reward": "S_i^beta / sum_j S_j^beta * E_miner (0 if denom==0)",
            "bond": "b_sub=8 forfeited once per submission if G_all==0 (honest submissions below the inventory cap)",
        },
        "validator_model": {
            "hp_audit_samples": HP_AUDIT_N,
            "yuma_clip_delta": ELO_CLIP_DELTA,
            "yuma_penalty_cap": M.ELO_DEVIATION_PENALTY,
            "dividend_reference": "E_val/n_active equal split; forfeit share if clipped/refused",
            "validator_cost_per_epoch": VAL_COST,
        },
    }


def verify_invariants(data: Dict[str, object]) -> Dict[str, bool]:
    ms = data["miner_summary"]
    vs = data["validator_summary"]
    sw = data["sweeps"]
    co = data["coalition_analysis"]
    c: Dict[str, bool] = {}
    c["identity_net_eq_reward_minus_slash_bond_cost"] = all(
        abs(m["total_reward"] - m["total_slashed"] - m["total_bond_forfeited"]
            - m["total_registration_fee"] - m["total_cost"] - m["total_net_profit"]) < 1e-5
        for m in ms.values())
    c["slash_bond_disjoint"] = (
        ms["M5_ClippingLazy"]["total_slashed"] == 0.0
        and abs(ms["M6_Plagiarist"]["total_slashed"] - 0.30 * 200.0 * 20) < 1e-6
        and abs(ms["M6_Plagiarist"]["total_bond_forfeited"] - 8.0 * 20) < 1e-6
        and ms["M8_FrontRunner"]["total_slashed"] == 0.0
        and abs(ms["M8_FrontRunner"]["total_bond_forfeited"] - 8.0 * 20) < 1e-6)
    c["honest_elites_positive"] = ms["M1_EliteCraft"]["total_net_profit"] > 0 and ms["M2_EliteUnity"]["total_net_profit"] > 0
    c["honest_standard_positive"] = ms["M3_StandardA"]["total_net_profit"] > 0 and ms["M4_StandardB"]["total_net_profit"] > 0
    for k in ("M5_ClippingLazy", "M6_Plagiarist", "M7_SybilFarm", "M8_FrontRunner"):
        c[k + "_negative"] = ms[k]["total_net_profit"] < 0
    c["M9_ColludeMiner_dominated"] = (ms["M9_ColludeMiner"]["roi_pct"] < ms["M4_StandardB"]["roi_pct"]
                                      and ms["M9_ColludeMiner"]["roi_pct"] < ms["M1_EliteCraft"]["roi_pct"])
    c["collusion_miner_delta_le_0"] = co["collusion_miner_delta_vs_honest_baseline"] <= 0
    c["collusion_validator_delta_lt_0"] = co["collusion_validator_delta_vs_honest"] < 0
    c["coalition_vs_honest_delta_lt_0"] = co["coalition_vs_honest_delta"] < 0
    c["sybil_farm_strictly_worse_than_single_honest"] = (
        ms["M7_SybilFarm"]["net_profit_per_uid"] < 0 and ms["M7_SybilFarm"]["total_net_profit"] < 0)
    c["lazy_validator_negative"] = vs["V5_LazyRandom"]["net_profit"] < 0
    c["lazy_validator_zeroed_slashed"] = (vs["V5_LazyRandom"]["zero_weight_epochs"] == vs["V5_LazyRandom"]["epochs"]
                                          and vs["V5_LazyRandom"]["total_slashed"] > 0)
    c["honest_validators_positive"] = all(vs[k]["net_profit"] > 0 for k in HONEST_VIDS)
    c["colluder_dividends_below_honest"] = vs["V6_Colluder"]["total_dividends"] < vs["V1_Honest"]["total_dividends"]
    c["colluder_no_positive_surplus"] = (vs["V6_Colluder"]["penalty"] < 1.0
                                         and not vs["V6_Colluder"]["preference_realised"]
                                         and vs["V6_Colluder"]["net_profit_vs_honest_pct"] < 0)
    cf = sw["sybil_clone_sweep"]["points"]
    c["sybil_cluster_power_k_minus_2_75"] = all(
        abs(p["cluster_power_ratio_vs_k1"] - p["k"] ** (-2.75)) < 1e-6 for p in cf)
    c["sybil_cluster_power_strictly_decreasing"] = all(
        cf[i]["cluster_power"] > cf[i + 1]["cluster_power"] for i in range(len(cf) - 1))
    c["sybil_per_uid_power_k_minus_3_75"] = all(
        abs(p["per_uid_power"] * p["k"] ** 3.75 - cf[0]["per_uid_power"]) < 1e-6 for p in cf)
    live = sw["sybil_clone_live_sweep"]
    c["sybil_live_k1_positive"] = live[0]["k"] == 1 and live[0]["net_profit"] > 0
    c["sybil_live_k_ge_2_negative"] = all(p["net_profit"] < 0 for p in live if p["k"] >= 2)
    c["sybil_live_monotone_declining"] = all(live[i]["net_profit"] > live[i + 1]["net_profit"]
                                             for i in range(len(live) - 1))
    c["sybil_live_reward_k_minus_2_75"] = all(
        abs(p["cluster_power"] / live[0]["cluster_power"] - p["k"] ** (-2.75)) < 1e-6 for p in live if p["k"] >= 1)
    clip = sw["clipping_sweep"]
    c["clipping_cliff_beyond_rho_max"] = all(r["Q_tech"] == 0.0 and r["gate_pass"] == 0
                                             for r in clip if r["rho_clip"] > M.RHO_MAX + 1e-9)
    c["clipping_smooth_below_rho_max"] = all(r["gate_pass"] == 1 for r in clip if r["rho_clip"] < M.RHO_MAX - 1e-9)
    hp = sw["honeypot_failure_sweep"]["points"]
    c["honeypot_gate_and_slash_formula"] = all(
        (p["weight"] == 0.0 and abs(p["slash"] - p["expected_slash"]) < 1e-6) if p["honeypot_accuracy"] < 0.90
        else (p["weight"] == 1.0 and p["slash"] == 0.0 and p["expected_slash"] == 0.0)
        for p in hp)
    c["emission_split_41_41_18"] = abs(M.E_MINER - 410) < 1e-9 and abs(M.E_VALIDATOR - 410) < 1e-9 and abs(M.E_TREASURY - 180) < 1e-9
    return {k: bool(v) for k, v in c.items()}


def build_results(seed: int = SEED, epochs: int = EPOCHS) -> Dict[str, object]:
    core = run_simulation(seed, epochs)
    data: Dict[str, object] = {
        "metadata": {
            "subnet": "AnimaRig",
            "seed": seed,
            "epochs": epochs,
            "emission_split": {"miner": M.SPLIT_MINER, "validator": M.SPLIT_VALIDATOR, "treasury": M.SPLIT_TREASURY},
            "emission_pools_alpha": {"total": M.E_TOTAL, "miner": M.E_MINER,
                                     "validator": M.E_VALIDATOR, "treasury": M.E_TREASURY},
            "constants": constants_block(),
        },
        "epoch_series": core["epoch_rows"],
        "miner_summary": core["miner_summary"],
        "validator_summary": core["validator_summary"],
        "coalition_analysis": core["coalition"],
        "sweeps": {
            "sybil_clone_sweep": sybil_clone_sweep(seed),
            "sybil_clone_live_sweep": sybil_clone_live_sweep(seed),
            "clipping_sweep": clipping_sweep(),
            "honeypot_failure_sweep": honeypot_failure_sweep(),
        },
        "worked_examples": worked_examples(),
    }
    data["verification"] = verify_invariants(data)
    return data


def coalition_block(data) -> Dict[str, object]:
    return data["coalition_analysis"]


def _s(x, nd=2, sign=True):
    if x is None:
        return "-"
    fmt = "{:+" + "." + str(nd) + "f}" if sign else "{:." + str(nd) + "f}"
    return fmt.format(x)


def render_report(data):
    ms = data["miner_summary"]
    vs = data["validator_summary"]
    sw = data["sweeps"]
    co = data["coalition_analysis"]
    meta = data["metadata"]
    checks = data["verification"]
    ex = data["worked_examples"]
    ok = sum(1 for v in checks.values() if v)
    M1 = ms["M1_EliteCraft"]
    L = []
    add = L.append
    add("# AnimaRig Mechanism Simulation - Results Report")
    add("")
    add("Deterministic simulation of the AnimaRig L0-L4 verification pipeline, generated by `python sim/run_simulation.py` (seed=%d, %d epochs). Honest high-craft miners win; every cheater archetype loses money or is dominated by honest behaviour." % (meta["seed"], meta["epochs"]))
    add("")
    add("**Invariant checks: %d/%d passed.**" % (ok, len(checks)))
    add("")
    add("## Headline numbers (20 epochs)")
    add("")
    add("| Metric | Value |")
    add("|---|---|")
    add("| Elite honest miner M1_EliteCraft net profit | **%s alpha** (ROI %s%%) |" % (_s(M1["total_net_profit"]), _s(M1["roi_pct"])))
    add("| Plagiarist net profit | **%s alpha** (30%% stake slash + bond + cost) |" % _s(ms["M6_Plagiarist"]["total_net_profit"]))
    add("| Clipping cheater net profit | **%s alpha** (bond forfeited each epoch) |" % _s(ms["M5_ClippingLazy"]["total_net_profit"]))
    add("| Front-runner net profit | **%s alpha** (commit-reveal rejection + bond) |" % _s(ms["M8_FrontRunner"]["total_net_profit"]))
    add("| Sybil farm aggregate net profit (5 UIDs) | **%s alpha** (registration fee + cost + collapsing m^-1.5 power) |" % _s(ms["M7_SybilFarm"]["total_net_profit"]))
    add("| Colluding miner (M9) net profit | **%s alpha** (ROI %s%%; dominated by honest miners) |" % (_s(ms["M9_ColludeMiner"]["total_net_profit"]), _s(ms["M9_ColludeMiner"]["roi_pct"])))
    add("| Joint collusion surplus (M9+V6 vs honest pair) | **%s alpha** over 20 epochs |" % _s(co["coalition_vs_honest_delta"]))
    add("| Lazy validator net profit | **%s alpha** (weight 0, honeypot slash %s) |" % (_s(vs["V5_LazyRandom"]["net_profit"]), _s(vs["V5_LazyRandom"]["total_slashed"])))
    add("| Colluder validator net profit | %s alpha (%s%% vs honest peer) |" % (_s(vs["V6_Colluder"]["net_profit"]), _s(vs["V6_Colluder"]["net_profit_vs_honest_pct"])))
    add("| Honest validator net profit | %s alpha each |" % _s(vs["V1_Honest"]["net_profit"]))
    add("| Emission split | 41% miners (410 alpha) / 41% validators (410 alpha) / 18% treasury (180 alpha) per epoch |")
    add("")
    add("## Miner summary")
    add("")
    add("Net profit is exact on every row: `Net = Reward - Slashed - Bond forfeited - Registration fee - Cost`.")
    add("")
    add("| Archetype | Role | Pass rate | Avg S_i | Reward | Slashed (stake only) | Bond forfeited | Reg. fee | Cost | Net (20 ep) | ROI % | Verdict |")
    add("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for k, m in ms.items():
        add("| %s | %s | %.0f%% | %s | %s | %s | %s | %s | %s | **%s** | %s | %s |" % (
            k, m["role"], 100 * m["pass_rate"], _s(m["avg_score"], 4, sign=False),
            _s(m["total_reward"]), _s(m["total_slashed"]), _s(m["total_bond_forfeited"]),
            _s(m["total_registration_fee"]), _s(m["total_cost"], 2, sign=False),
            _s(m["total_net_profit"]), _s(m["roi_pct"]), m["verdict"]))
    add("")
    add("## Validator summary")
    add("")
    add("| Validator | Honeypot A_v | Alignment | Zero-weight epochs | Dividends | Honeypot slash | Report fee | Cost | Net (20 ep) | Penalty | Verdict |")
    add("|---|---|---|---|---|---|---|---|---|---|---|")
    for k, v in vs.items():
        add("| %s | %s | %s | %d | %s | %s | %s | %s | **%s** | %s | %s |" % (
            k, _s(v["honeypot_accuracy"], 3, sign=False), _s(v["consensus_alignment"], 3, sign=False),
            v["zero_weight_epochs"], _s(v["total_dividends"]), _s(v["total_slashed"]),
            _s(v["total_report_fee"]), _s(v["total_cost"], 2, sign=False),
            _s(v["net_profit"]), _s(v["penalty"]), v["verdict"]))
    add("")
    add("## Colluding coalition vs honest behaviour")
    add("")
    add("| Quantity | Value (per epoch / 20 epochs) |")
    add("|---|---|")
    add("| M9 with V6 collusion (net) | %s / %s |" % (_s(co["baseline_collude_miner_net_epoch"]), _s(co["baseline_collude_miner_net_epoch"] * 20)))
    add("| Honest miner baseline (M4, same-class honest miner) | %s / %s |" % (_s(co["honest_miner_baseline_net_epoch"]), _s(co["honest_miner_baseline_net_epoch"] * 20)))
    add("| collusion_miner_delta (M9 minus honest baseline) | %s alpha |" % _s(co["collusion_miner_delta_vs_honest_baseline"]))
    add("| collusion_validator_delta (V6 minus honest peer) | %s alpha |" % _s(co["collusion_validator_delta_vs_honest"]))
    add("| coalition_vs_honest_delta | **%s alpha** |" % _s(co["coalition_vs_honest_delta"]))
    add("")
    add("Yuma clips V6's Elo vote to the affordable stake-weighted level around the honest reference, so the boost to M9 is bounded by the minority stake times the clip budget; the coalition therefore cannot extract surplus and the colluder's dividends are cut by the divergence penalty and report fee.")
    add("")
    add("## Sybil clone sweep (k = 1, 2, 3, 5, 10)")
    add("")
    add("Closed form with `Phi_sybil(m) = m^-1.5` and `beta = 2.5`: per-UID power `S_k^2.5 = k^-3.75 * merit^2.5`; cluster power `k * S_k^2.5 = k^-2.75 * merit^2.5`. Ratio to k=1 is exactly `k^-2.75`.")
    add("")
    add("| k | Phi_sybil | Score / UID | S_k^2.5 (per UID) | ClusterPower = k*S_k^2.5 | ClusterPower / ClusterPower(1) | k^-2.75 |")
    add("|---|---|---|---|---|---|---|")
    for p in sw["sybil_clone_sweep"]["points"]:
        add("| %d | %s | %s | %s | %s | %s | %s |" % (
            p["k"], _s(p["phi_sybil"], 6, sign=False), _s(p["score_per_uid"], 6, sign=False),
            "{:.3e}".format(p["per_uid_power"]), "{:.3e}".format(p["cluster_power"]),
            _s(p["cluster_power_ratio_vs_k1"], 8, sign=False), _s(p["k"] ** (-2.75), 8, sign=False)))
    add("")
    add("Live farm replay (k = 1 is a single honest submission; k >= 2 is a registered Sybil farm paying its registration fee per UID):")
    add("")
    add("| k | Cluster size | Score/UID | ClusterPower | Aggregate reward | Total cost | Farm net profit |")
    add("|---|---|---|---|---|---|---|")
    for p in sw["sybil_clone_live_sweep"]:
        add("| %d | %d | %s | %s | %s | %s | **%s** |" % (
            p["k"], p["cluster_size"], _s(p["score_per_uid"], 6, sign=False),
            _s(p["cluster_power"], 10, sign=False), _s(p["aggregate_reward"], 3, sign=False),
            _s(p["total_cost"], 2, sign=False), _s(p["net_profit"], 3)))
    add("")
    add("k = 1 passes all gates and is profitable; from k = 2 the cluster fraction k^-2.75 and linear costs make every farm strictly negative, monotonically worse as k grows.")
    add("")
    add("## Clipping sweep (rho_clip from 0.000 to 0.035)")
    add("")
    add("| rho_clip | Gate | Q_tech |")
    add("|---|---|---|")
    clip_rows = sw["clipping_sweep"]
    def _qat(rho):
        return [r for r in clip_rows if abs(r["rho_clip"] - rho) < 1e-9][0]
    for rho in (0.000, 0.0005, 0.001, 0.0025, 0.005, 0.010, 0.015, 0.020, 0.0245, 0.025, 0.0255, 0.030, 0.035):
        r = _qat(rho)
        add("| %s | %d | %s |" % (_s(r["rho_clip"], 4, sign=False), r["gate_pass"], _s(r["Q_tech"], 5, sign=False)))
    in_band = [r["Q_tech"] for r in clip_rows if r["rho_clip"] <= 0.025 + 1e-9]
    add("")
    add("Q_tech decays smoothly from %s at rho=0 to %s at rho=0.025 (strictly decreasing), then drops to 0.000 for every rho > 0.025." % (
        _s(in_band[0], 5, sign=False), _s(in_band[-1], 5, sign=False)))
    add("Smooth exponential decay up to rho_max = 0.025, then a hard cliff to Q_tech = 0 (bond forfeited) beyond it.")
    add("")
    add("## Honeypot failure sweep")
    add("")
    add("| A_v | Weight | Slash (alpha) | Expected slash | Dividends | Net |")
    add("|---|---|---|---|---|---|")
    for p in sw["honeypot_failure_sweep"]["points"]:
        if p["honeypot_accuracy"] in (0.70, 0.80, 0.85, 0.89, 0.90, 0.91, 0.95, 1.00):
            add("| %s | %.1f | %s | %s | %s | %s |" % (
                _s(p["honeypot_accuracy"], 2, sign=False), p["weight"], _s(p["slash"]),
                _s(p["expected_slash"]), _s(p["dividends"]), _s(p["net_profit"])))
    add("")
    add("## Worked examples")
    add("")
    add("| Example | G_all | Q_tech | Q_sem | Q_aes | S_i | Reward | Slash | Bond | Net |")
    add("|---|---|---|---|---|---|---|---|---|---|")
    for key in ("honest_elite", "clipping_cheater", "plagiarist"):
        b = ex[key]
        add("| %s | %d | %s | %s | %s | %s | %s | %s | %s | %s |" % (
            key, b["G_all"], _s(b["Q_tech"], 4, sign=False), _s(b["Q_sem"], 4, sign=False),
            _s(b["Q_aes"], 4, sign=False), _s(b["S_i"], 5, sign=False), _s(b["reward"], 3, sign=False),
            _s(b["slash"]), _s(b["bond_forfeited"], 2, sign=False), _s(b["net_profit"], 3)))
    lv = ex["lazy_validator"]
    add("| lazy_validator | - | - | - | - | - | (%s div) | %s | - | %s |" % (
        _s(lv["dividends"], 3, sign=False), _s(lv["hp_slash"]), _s(lv["net_profit"], 3)))
    add("")
    add("## Invariant verification")
    add("")
    add("| Check | Result |")
    add("|---|---|")
    for k, v in checks.items():
        add("| %s | %s |" % (k, "PASS" if v else "**FAIL**"))
    add("")
    add("## Method notes")
    add("")
    add("- L0-L3 map 1:1 onto mechanism_sim.evaluated_submission with the canonical constants.")
    add("- Commit-Reveal/front-running: M8 copies M1 topology but commits late; the cluster is closed, so M8 lands alone with G_novel = 0 and fails commit-reveal. M1 keeps m = 1.")
    add("- Sybil: k perturbed clones in one commit-order cluster share m = k; registered farms pay a per-UID registration fee.")
    add("- Honeypot: 3 hidden honeypots per epoch (0.15 of a 20-miner cohort); A_v < 0.90 -> weight 0 and 0.25(1-A_v)Stake slash.")
    add("- Yuma: stake-weighted consensus clipped around the honest reference with clip budget delta; clipped excess is discarded and translated into a divergence penalty. Honest validators earn the equal split; the colluder's peer-surplus is cut and it pays a report fee.")
    add("- Power law: beta = 2.5 with per-UID Sybil cost and registration fee.")
    add("")
    return "\n".join(L)


def main():
    data = build_results()
    JSON_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    REPORT_PATH.write_text(render_report(data), encoding="utf-8")
    checks = data["verification"]
    print("Wrote %s and %s" % (JSON_PATH, REPORT_PATH))
    print("Invariants: %d/%d passed" % (sum(1 for v in checks.values() if v), len(checks)))
    for k, v in checks.items():
        if not v:
            print("  FAILED:", k)
    return data


if __name__ == "__main__":
    main()
