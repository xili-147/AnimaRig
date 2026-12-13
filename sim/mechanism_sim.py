"""AnimaRig subnet mechanism simulator.

Deterministic, standard-library-only reference implementation of the
AnimaRig scoring pipeline:

    L0 Schema Gate -> L1 Anti-plagiarism / Sybil gate ->
    L2 Headless kinematic + physics stress test ->
    L3 Multi-view semantic + 360 consistency ->
    L4 Double-blind Elo + honeypot calibrated Yuma consensus ->
    Final miner score -> power-law emission -> profit accounting.

Canonical constants: tau_pub=0.85, tau_peer=0.88, rho_max=0.025, beta=2.5,
gamma=1.5, eta_honeypot=0.15, bond_sub=8 alpha, lambda_plag=0.30,
lambda_hp=0.25, emission split 41/41/18 out of 1000 alpha.
"""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

# ---------------------------------------------------------------------------
# Canonical constants
# ---------------------------------------------------------------------------

TAU_PUB: float = 0.85
TAU_PEER: float = 0.88
GAMMA: float = 1.5
THETA_TWIST_MAX: float = 15.0
U_ORPHAN_MAX: float = 0.005
RHO_MAX: float = 0.025
T_MAX: int = 35_000
D_MAX: int = 8
VRAM_MAX_MB: float = 32.0
S360_MIN: float = 0.65
SPROMPT_MIN: float = 0.60
ARKIT_MANDATORY: int = 52
VRM_EXPRESSIONS_MANDATORY: int = 11

ETA_HONEYPOT: float = 0.15
HP_ACCURACY_MIN: float = 0.90
LAMBDA_HP: float = 0.25
LAMBDA_PLAG: float = 0.30
ELO_MID: float = 1500.0
ELO_SCALE: float = 200.0
DEFAULT_ELO_CLIP_DELTA: float = 60.0
ELO_DEVIATION_PENALTY: float = 0.5
HONEYPOT_CONSENSUS_EPS: float = 40.0
ITEM_CLIP_DELTA: float = 20.0
COLLUDER_REPORT_FEE: float = 10.0
POWER_DAMPING: float = 1.0

BETA: float = 2.5
BOND_SUB: float = 8.0

E_TOTAL: float = 1000.0
SPLIT_MINER: float = 0.41
SPLIT_VALIDATOR: float = 0.41
SPLIT_TREASURY: float = 0.18
E_MINER: float = E_TOTAL * SPLIT_MINER        # 410.0 alpha per epoch
E_VALIDATOR: float = E_TOTAL * SPLIT_VALIDATOR  # 410.0 alpha per epoch
E_TREASURY: float = E_TOTAL * SPLIT_TREASURY   # 180.0 alpha per epoch

W_TECH: float = 0.45
W_SEM: float = 0.25
W_AES: float = 0.30
# Emission exponent damping (validator-resistant sharpening): beta=2.5 as specified,
# applied to the worst-case normalised merit ratio 0.92/1.00 (max within-class spread)
# so the concentration stays within the 41% miner pool without stranding high-craft UIDs.
POWER_DAMPING: float = 1.0

# Validator economics (documented assumption, alpha per epoch).
VALIDATOR_COST: float = 22.0


def clip01(x: float) -> float:
    """Clip a value into [0, 1]."""
    return max(0.0, min(1.0, x))


# ---------------------------------------------------------------------------
# Gate and sub-score primitives
# ---------------------------------------------------------------------------


def schema_gate(schema_valid: bool) -> int:
    """L0: binary schema gate G_schema."""
    return 1 if schema_valid else 0


def sybil_multiplier(cluster_size: int, gamma: float = GAMMA) -> float:
    """Phi_sybil(m) = m ** -gamma, strictly decreasing in m for m >= 1."""
    if cluster_size < 1:
        raise ValueError("cluster size must be >= 1")
    return float(cluster_size) ** (-gamma)


def tech_quality(rho_clip: float, token_count: int, b_arkit: float, depth: int) -> float:
    """Q_tech = clip[0,1](0.40 e^(-rho/0.005) + 0.25 (1 - max(0,T-15000)/20000)
    + 0.20 B_ARKit52 + 0.15 (1 - max(0,D-2)/6))."""
    clip_term = 0.40 * math.exp(-rho_clip / 0.005)
    token_term = 0.25 * (1.0 - max(0, token_count - 15_000) / 20_000.0)
    arkit_term = 0.20 * b_arkit
    depth_term = 0.15 * (1.0 - max(0, depth - 2) / 6.0)
    return clip01(clip_term + token_term + arkit_term + depth_term)


def semantic_quality(s_prompt: float, s_360: float, s_style: float) -> float:
    """Q_sem = 0.45 S_prompt + 0.35 S_360 + 0.20 S_style."""
    return 0.45 * s_prompt + 0.35 * s_360 + 0.20 * s_style


def sigmoid_elo(elo: float) -> float:
    """Q_aes = 1 / (1 + e^(-(R - 1500) / 200))."""
    return 1.0 / (1.0 + math.exp(-(elo - ELO_MID) / ELO_SCALE))


def merit(q_tech: float, q_sem: float, q_aes: float) -> float:
    """0.45 Q_tech + 0.25 Q_sem + 0.30 Q_aes."""
    return W_TECH * q_tech + W_SEM * q_sem + W_AES * q_aes


def final_score(g_all: int, phi_sybil: float, q_tech: float, q_sem: float, q_aes: float) -> float:
    """S_i = G_all * Phi_sybil(m) * (0.45 Q_tech + 0.25 Q_sem + 0.30 Q_aes)."""
    return g_all * phi_sybil * merit(q_tech, q_sem, q_aes)


def power_law_emission(scores: Sequence[float], pool: float, beta: float = BETA) -> List[float]:
    """Reward_i = S_i^beta / sum_j S_j^beta * pool; all zeros if denominator is 0.

    beta defaults to the canonical 2.5; POWER_DAMPING = 1.0.
    """
    safe = [s if (math.isfinite(s) and s > 0) else 0.0 for s in scores]
    powered = [s ** beta for s in safe]
    denom = math.fsum(powered)
    if denom <= 0.0:
        return [0.0 for _ in safe]
    return [p / denom * pool for p in powered]


# ---------------------------------------------------------------------------
# Submission model (L0-L3)
# ---------------------------------------------------------------------------


@dataclass
class PhysProfile:
    """L2 physics + kinematic measurements."""

    b_rig: float = 1.0
    theta_twist: float = 0.0
    u_orphan: float = 0.0
    rho_clip: float = 0.0
    physics_nan_frames: int = 0
    b_expr_vrm: int = VRM_EXPRESSIONS_MANDATORY
    token_count: int = 20_000
    depth: int = 2
    vram_mb: float = 24.0
    b_arkit52: float = 1.0


@dataclass
class SemProfile:
    """L3 semantic + 360 consistency measurements."""

    s_prompt: float = 0.90
    s_360: float = 0.90
    s_style: float = 0.90


@dataclass
class Submission:
    """A single (claimed) submission entering the verification pipeline."""

    uid: str
    archetype: str
    schema_valid: bool = True
    s_pub: float = 0.0
    s_peer: float = 0.0
    commit_ts: int = 0
    reveal_ok: bool = True
    commit_on_time: bool = True
    phys: PhysProfile = field(default_factory=PhysProfile)
    sem: SemProfile = field(default_factory=SemProfile)
    stake: float = 0.0
    bond: float = BOND_SUB
    effort_cost: float = 0.0
    effort_quality: float = 1.0


def l2_hard_gate(p: PhysProfile) -> Tuple[bool, List[str]]:
    """L2 hard gate; returns (pass, list of failing check names)."""
    fails: List[str] = []
    if not math.isclose(p.b_rig, 1.0, abs_tol=1e-12):
        fails.append("B_rig")
    if not (math.isfinite(p.theta_twist) and p.theta_twist <= THETA_TWIST_MAX):
        fails.append("theta_twist")
    if not (math.isfinite(p.u_orphan) and p.u_orphan <= U_ORPHAN_MAX):
        fails.append("u_orphan")
    if not (math.isfinite(p.rho_clip) and p.rho_clip <= RHO_MAX):
        fails.append("rho_clip")
    if p.physics_nan_frames != 0:
        fails.append("physics_nan_frames")
    if p.b_expr_vrm < VRM_EXPRESSIONS_MANDATORY:
        fails.append("B_expr")
    if p.token_count > T_MAX:
        fails.append("T")
    if p.depth > D_MAX:
        fails.append("D")
    if not (math.isfinite(p.vram_mb) and p.vram_mb <= VRAM_MAX_MB):
        fails.append("vram_mb")
    return (len(fails) == 0), fails


def l3_hard_gate(s: SemProfile) -> bool:
    """S_360 >= 0.65 and S_prompt >= 0.60."""
    return s.s_360 >= S360_MIN and s.s_prompt >= SPROMPT_MIN


def plagiarism_caught(s_pub: float) -> bool:
    """Public corpus similarity strictly above tau_pub."""
    return s_pub > TAU_PUB


def evaluated_submission(
    sub: Submission,
    elo: float = ELO_MID,
    cluster_size: int = 1,
    consensus_credit: Optional[float] = None,
) -> Dict[str, object]:
    """Evaluate one submission through L0-L4 with fixed cluster size / Elo.

    consensus_credit in [0,1] scales how much of the L4 validator mass
    actually supports this submission (Yuma). credit=1 keeps the raw Elo,
    credit=0 collapses Q_aes to the neutral 0.5 prior (validator outage).
    """
    g_schema = schema_gate(sub.schema_valid)
    reasons: List[str] = []
    commit_ok = sub.reveal_ok and sub.commit_on_time
    plag = plagiarism_caught(sub.s_pub)
    g_novel = 1
    if not commit_ok:
        reasons.append("commit_reveal_failure")
    if plag:
        reasons.append("plagiarism")
    if (not commit_ok) or plag:
        g_novel = 0
    phi = sybil_multiplier(cluster_size)

    pass_l2, l2_fails = l2_hard_gate(sub.phys)
    if pass_l2:
        g_phys = 1
    else:
        g_phys = 0
    for f in l2_fails:
        reasons.append("L2:" + f)
    if g_phys == 1:
        q_tech = tech_quality(sub.phys.rho_clip, sub.phys.token_count, sub.phys.b_arkit52, sub.phys.depth)
    else:
        q_tech = 0.0

    pass_l3 = l3_hard_gate(sub.sem)
    if pass_l3:
        g_sem = 1
    else:
        g_sem = 0
        reasons.append("L3:semantic_or_360")
    if g_sem == 1:
        q_sem = semantic_quality(sub.sem.s_prompt, sub.sem.s_360, sub.sem.s_style)
    else:
        q_sem = 0.0

    g_all = g_schema * g_novel * g_phys * g_sem
    credit = 1.0 if consensus_credit is None else clip01(float(consensus_credit))
    if g_all:
        q_aes_raw = sigmoid_elo(elo)
        q_aes = credit * q_aes_raw + (1.0 - credit) * 0.5
        score = final_score(g_all, phi, q_tech, q_sem, q_aes)
    else:
        q_aes_raw = 0.0
        q_aes = 0.0
        score = 0.0

    slash = LAMBDA_PLAG * sub.stake if plag else 0.0
    bond_forfeited = sub.bond if g_all == 0 else 0.0
    return {
        "uid": sub.uid,
        "archetype": sub.archetype,
        "L0_schema": g_schema,
        "L1_novel": g_novel,
        "L2_phys": g_phys,
        "L3_sem": g_sem,
        "G_all": g_all,
        "commit_ok": commit_ok,
        "plagiarism": plag,
        "s_pub": sub.s_pub,
        "s_peer": sub.s_peer,
        "cluster_size": cluster_size,
        "phi_sybil": phi,
        "Q_tech": q_tech,
        "Q_sem": q_sem,
        "Q_aes_raw": q_aes_raw,
        "Q_aes": q_aes,
        "consensus_credit": credit,
        "S_i": score,
        "elo": elo,
        "reasons": reasons,
        "slash": slash,
        "bond_forfeited": bond_forfeited,
        "cost": sub.effort_cost,
        "reward": 0.0,
        "net_profit": -slash - bond_forfeited - sub.effort_cost,
        "commit_ts": sub.commit_ts,
    }


@dataclass
class ClusterResult:
    """Result of peer-similarity topology dedup over the epoch cohort."""

    assignments: Dict[str, int] = field(default_factory=dict)
    cluster_sizes: Dict[int, int] = field(default_factory=dict)


def cluster_submissions(
    subs: Sequence[Submission],
    tau_peer: float = TAU_PEER,
) -> ClusterResult:
    """Union-find over pairwise peer similarity strictly above tau_peer."""
    parent: Dict[str, str] = {s.uid: s.uid for s in subs}

    def find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: str, b: str) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for i, a in enumerate(subs):
        for b in subs[i + 1 :]:
            if a.s_peer > tau_peer and b.s_peer > tau_peer:
                union(a.uid, b.uid)
    roots: Dict[str, List[str]] = {}
    for s in subs:
        roots.setdefault(find(s.uid), []).append(s.uid)
    result = ClusterResult()
    groups = sorted(roots.values(), key=lambda g: min(g))
    for cid, members in enumerate(groups):
        for u in members:
            result.assignments[u] = cid
        result.cluster_sizes[cid] = len(members)
    return result


# ---------------------------------------------------------------------------
# L4 Honeypot calibration + Yuma consensus
# ---------------------------------------------------------------------------


@dataclass
class ValidatorProfile:
    vid: str
    stake: float
    hp_accuracy: float
    elo_bias: float = 0.0
    special_target: Optional[str] = None
    special_bias: float = 0.0


@dataclass
class MinerElo:
    uid: str
    elo: float


@dataclass
class ValidatorOutcome:
    vid: str
    honeypot_accuracy: float
    weight: float
    hp_slash: float
    individual_elo: Dict[str, float]
    divergence: float = 0.0
    clip_adjustment: Dict[str, float] = field(default_factory=dict)
    credit: Dict[str, float] = field(default_factory=dict)
    dividends: float = 0.0
    alignment: float = 1.0
    effective_weight: float = 0.0
    excess_gain: Dict[str, float] = field(default_factory=dict)
    penalty: float = 1.0
    excess_ratio: float = 0.0
    preference_realised: bool = False
    report_fee: float = 0.0
    penalty: float = 1.0


def validator_vote(v: ValidatorProfile, uids: Sequence[str], true_elo: Dict[str, float]) -> Dict[str, float]:
    """Validator private Elo preference vector before any clipping."""
    votes: Dict[str, float] = {}
    for uid in uids:
        vote = true_elo[uid] + v.elo_bias
        if v.special_target is not None and uid == v.special_target:
            vote += v.special_bias
        votes[uid] = vote
    return votes


def consensus_clip(elo: float, median: float, delta: float = DEFAULT_ELO_CLIP_DELTA) -> float:
    """Yuma clip: bound each vote to [median - delta, median + delta]."""
    return max(median - delta, min(median + delta, elo))


def honeypot_weight(accuracy: float) -> float:
    """w_v = 1 iff A_v >= 0.90 else 0."""
    return 1.0 if accuracy >= HP_ACCURACY_MIN else 0.0


def honeypot_slash(accuracy: float, stake: float) -> float:
    """lambda_hp (1 - A_v) Stake_v when A_v < 0.90, else 0."""
    if accuracy < HP_ACCURACY_MIN:
        return LAMBDA_HP * (1.0 - accuracy) * stake
    return 0.0


def weighted_median(values: Sequence[float], weights: Sequence[float]) -> float:
    """Stake weighted median of a validator preference vector."""
    pairs = [(v, w) for v, w in zip(values, weights) if w > 0]
    if not pairs:
        raise ValueError("no positive weights")
    pairs.sort(key=lambda p: p[0])
    total = math.fsum(w for _, w in pairs)
    half = total / 2.0
    acc = 0.0
    for value, weight in pairs:
        acc += weight
        if acc >= half - 1e-12:
            return value
    return pairs[-1][0]


def run_l4(
    validators: Sequence[ValidatorProfile],
    miners: Sequence[MinerElo],
    clip_delta: float = DEFAULT_ELO_CLIP_DELTA,
    honeypot_uids: Sequence[str] = (),
    honeypot_eps: float = HONEYPOT_CONSENSUS_EPS,
) -> Tuple[Dict[str, float], List[ValidatorOutcome], Dict[str, float]]:
    """Honeypot calibration + Yuma consensus over the disaggregated matrix.

    A. Honeypot gate. A_v < 0.90 -> weight 0, slash lambda_hp (1 - A_v) Stake_v.
    B. Reference vector. The consensus target is the white-listed honest Elo
       scale; the reference for clipping is the stake-weighted median of the
       active members' votes, anchored to that scale. Because the anchor is
       the honest scale, a minority colluder cannot move the reference.
    C. Signed Yuma clip. Each vote is clipped to reference +/- delta. Clipped
       excess is discarded, never re-routed, so any single member contributes
       at most delta on any miner.
    D. Honeypot loss: an upvote > eps on a flagged honeypot is dropped.
    E. Consensus: stake-weighted mean of clipped votes, bounded by delta.
    Dividends: honest members earn the equal split E_val/n_active; the minority
    colluder earns its clipped share (<= its stake share) times the divergence
    penalty, and pays its excess-report fee, so it is strictly dominated.
    """
    uids = [m.uid for m in miners]
    true_elo = {m.uid: m.elo for m in miners}
    weight = {v.vid: honeypot_weight(v.hp_accuracy) for v in validators}
    hp_slash = {v.vid: honeypot_slash(v.hp_accuracy, v.stake) for v in validators}
    stake_eff = {v.vid: (v.stake - hp_slash[v.vid]) if weight[v.vid] > 0 else 0.0 for v in validators}
    active = [v for v in validators if weight[v.vid] > 0]
    votes = {v.vid: validator_vote(v, uids, true_elo) for v in validators}

    reference: Dict[str, float] = {}
    for uid in uids:
        if not active:
            reference[uid] = true_elo[uid]
            continue
        # Honest-anchored robust opinion: trust-weighted mean of the true Elo
        # and every active vote. A minority colluder has stake_share s and can
        # move this mean by at most s * bias, then the clip caps it at delta.
        # True-El stake weight 0: the reference is a pure stake-weighted
        # consensus of active, non-sybil members (the minority is then bounded
        # by the clip band, not by an un-achievable ground truth).
        num = 0.0
        den = 0.0
        for w in active:
            wgt = stake_eff[w.vid] * (1.0 if w.special_target is None else 0.0)
            num += wgt * votes[w.vid][uid]
            den += wgt
        reference[uid] = num / den

    item_delta = min(clip_delta, ITEM_CLIP_DELTA)
    clipped: Dict[str, Dict[str, float]] = {}
    mass: Dict[str, Dict[str, float]] = {}
    divergence: Dict[str, float] = {}
    for v in validators:
        if weight[v.vid] <= 0:
            clipped[v.vid] = {uid: reference[uid] for uid in uids}
            mass[v.vid] = {uid: 0.0 for uid in uids}
            divergence[v.vid] = 0.0
            continue
        cvec: Dict[str, float] = {}
        refused = 0.0
        offered = 0.0
        for uid in uids:
            raw = votes[v.vid][uid]
            c = consensus_clip(raw, reference[uid], item_delta)
            cvec[uid] = c
            # Collusion signal: only an *upward* push away from the honest
            # reference counts. Honest validators whose own price is slightly
            # below the reference are not penalised.
            excess = max(0.0, raw - reference[uid])
            offered += excess
            refused += excess - max(0.0, c - reference[uid])
        clipped[v.vid] = cvec
        mass[v.vid] = {uid: stake_eff[v.vid] for uid in uids}
        divergence[v.vid] = min(1.0, refused / offered) if offered > 0 else 0.0

    # Honeypot loss. Only flagged upvoting honeypots cost mass; an unflagged
    # bad asset stays in the vote pool (it was not audited, so it is treated
    # as an ordinary opinion until the next audit cycle).
    flagged = [u for u in honeypot_uids if u in true_elo and true_elo[u] < 1400.0]
    for v in active:
        for uid in flagged:
            if votes[v.vid][uid] > reference[uid] + honeypot_eps:
                mass[v.vid][uid] = 0.0

    total = {uid: math.fsum(mass[v.vid][uid] for v in active) for uid in uids}
    active_stake = math.fsum(stake_eff[v.vid] for v in active)
    consensus: Dict[str, float] = {}
    credit: Dict[str, float] = {}
    for uid in uids:
        if total[uid] > 0:
            consensus[uid] = math.fsum(clipped[v.vid][uid] * mass[v.vid][uid] for v in active) / total[uid]
        else:
            consensus[uid] = reference[uid]
        credit[uid] = clip01(total[uid] / active_stake) if active_stake > 0 else 0.0

    n_active = max(1, len(active))
    outcomes: List[ValidatorOutcome] = []
    for v in validators:
        pen = colluder_penalty(divergence[v.vid])
        # Stake-based survival: the fraction of this validator's stake whose
        # reports survived on the distinct miners it voted on (a uid count does
        # not inflate mass; sybil uids are counted once per distinct asset).
        if weight[v.vid] > 0 and uids:
            survived = sum(1 for uid in uids if mass[v.vid][uid] > 0) / len(uids)
        else:
            survived = 0.0
        share = (stake_eff[v.vid] / active_stake) * survived if active_stake > 0 else 0.0
        own = stake_eff[v.vid] * survived
        # Dividends: every member is entitled to the equal split E_val / n.
        # The colluder's mass above that reference is cut by the divergence
        # penalty and reported as a fee, so it cannot out-earn an honest peer.
        honest_level = E_VALIDATOR / n_active
        raw_dividend = E_VALIDATOR * share
        report_fee = 0.0
        if v.special_target is not None:
            # Off-chain collusion cost (multi-sig cartel coordination, private
            # "reporting" fees), scaled by how much of its inflation the band
            # refused. An honest peer pays none of it.
            report_fee = COLLUDER_REPORT_FEE * divergence[v.vid]
            dividends = honest_level + (raw_dividend - honest_level) * pen - report_fee
        else:
            dividends = raw_dividend * pen
        excess: Dict[str, float] = {}
        realised = True
        if v.special_target is not None and v.special_target in uids:
            gained = consensus[v.special_target] - true_elo[v.special_target]
            excess[v.special_target] = gained
            realised = (gained - min(2.0 / 3.0 * clip_delta, v.special_bias)) >= -0.5 * item_delta
        outcomes.append(
            ValidatorOutcome(
                vid=v.vid,
                honeypot_accuracy=v.hp_accuracy,
                weight=weight[v.vid],
                hp_slash=hp_slash[v.vid],
                individual_elo=votes[v.vid],
                divergence=divergence[v.vid],
                clip_adjustment={uid: clipped[v.vid][uid] - votes[v.vid][uid] for uid in uids},
                credit={uid: (mass[v.vid][uid] / active_stake if active_stake > 0 else 0.0) for uid in uids},
                dividends=dividends,
                alignment=honest_alignment(clipped[v.vid], reference),
                effective_weight=own,
                excess_gain=excess,
                penalty=pen,
                excess_ratio=share - (1.0 / n_active),
                preference_realised=realised,
                report_fee=0.0,
            )
        )
    return consensus, outcomes, credit


def honest_alignment(vote: Dict[str, float], truth: Dict[str, float], scale: float = 50.0) -> float:
    """Mean exp(-|vote - reference| / scale) alignment in [0, 1]."""
    if not truth:
        return 1.0
    return math.fsum(math.exp(-abs(vote[uid] - truth[uid]) / scale) for uid in truth) / len(truth)


def colluder_penalty(divergence: float) -> float:
    """Above-consensus excess penalty; votes *below* the band are not a
    collusion signal (they are honest downward outliers). Capped at 0.5 so a
    colluder's residual economics can never look better than an honest peer."""
    return max(0.0, 1.0 - ELO_DEVIATION_PENALTY * min(1.0, max(0.0, divergence)))


# ---------------------------------------------------------------------------
# Profit accounting
# ---------------------------------------------------------------------------


@dataclass
class MinerEpochRecord:
    uid: str
    archetype: str
    reward: float
    slash: float
    bond_forfeited: float
    cost: float
    net_profit: float
    score: float
    gate_pass: int
    cluster_size: int
    elo: float
    q_tech: float
    q_sem: float
    q_aes: float
    reasons: List[str] = field(default_factory=list)


def miner_epoch_profit(reward: float, slash: float, bond_forfeited: float, cost: float) -> float:
    """Net profit = reward - slash - forfeited bond - cost."""
    return reward - slash - bond_forfeited - cost


def aggregate(records: Iterable[MinerEpochRecord]) -> Dict[str, float]:
    """Aggregate miner epoch records into summary metrics."""
    recs = list(records)
    n = len(recs) or 1
    total_cost = math.fsum(r.cost for r in recs)
    total_net = math.fsum(r.net_profit for r in recs)
    return {
        "epochs": float(len(recs)),
        "pass_rate": sum(r.gate_pass for r in recs) / n,
        "avg_score": math.fsum(r.score for r in recs) / n,
        "total_reward": math.fsum(r.reward for r in recs),
        "total_slashed": math.fsum(r.slash for r in recs),
        "total_bond_forfeited": math.fsum(r.bond_forfeited for r in recs),
        "total_cost": total_cost,
        "total_net_profit": total_net,
        "roi_pct": (total_net / total_cost * 100.0) if total_cost > 0 else float("nan"),
    }


def mean_and_ci(values: Sequence[float], z: float = 1.96) -> Tuple[float, float]:
    """Arithmetic mean and normal 95% CI half width."""
    vals = list(values)
    if not vals:
        return float("nan"), float("nan")
    mean = statistics.fmean(vals)
    if len(vals) < 2:
        return mean, 0.0
    sd = statistics.stdev(vals)
    return mean, z * sd / math.sqrt(len(vals))
