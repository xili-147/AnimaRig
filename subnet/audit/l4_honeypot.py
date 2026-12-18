"""Coordinator-side L4 calibration. Only BlindedItem copies go to reviewers."""

from __future__ import annotations

import hashlib
import hmac
import json
import math
import secrets
import struct
from dataclasses import dataclass, field
from pathlib import Path
from types import MappingProxyType
from typing import Mapping

from sim.mechanism_sim import (
    ELO_MID,
    ETA_HONEYPOT,
    HP_ACCURACY_MIN,
    LAMBDA_HP,
    MinerElo,
    ValidatorProfile,
    honeypot_slash,
    honeypot_weight,
    run_l4,
    sigmoid_elo,
)

ASSET_DIR = Path(__file__).resolve().parents[1] / "test_assets"
_TRAPS = (
    ("honest_rig.glb", True, "PASS"),
    ("clipping_lazy.glb", False, "FAIL_L2"),
    ("invalid_schema.glb", False, "FAIL_L0"),
)


@dataclass(frozen=True)
class HoneypotItem:
    item_id: str
    expected_pass: bool
    asset_path: Path
    reason: str


@dataclass(frozen=True)
class BlindedItem:
    item_id: str
    asset_bytes: bytes = field(repr=False)


@dataclass(frozen=True)
class ValidatorCalibrationReport:
    validator_hotkey: str
    batch_id: str
    stake_alpha: float
    correct: int
    total: int

    @property
    def accuracy(self) -> float:
        return self.correct / self.total

    @property
    def weight(self) -> float:
        return honeypot_weight(self.accuracy)

    @property
    def slash(self) -> float:
        return honeypot_slash(self.accuracy, self.stake_alpha)

    @property
    def delta_stake(self) -> float:
        return -self.slash

    @property
    def verdict(self) -> str:
        return "honest" if self.accuracy >= HP_ACCURACY_MIN else "lazy"

    A_v = accuracy
    w_v = weight


def _review_copy(data: bytes, item_id: str) -> bytes:
    """Remove fixture labels and author metadata without changing geometry or the source."""
    if len(data) < 20:
        raise ValueError("expected a GLB v2 review asset")
    magic, version, size, json_size, kind = struct.unpack_from("<4sIII4s", data)
    if (magic, version, size, kind) != (b"glTF", 2, len(data), b"JSON") or json_size > size - 20:
        raise ValueError("expected a GLB v2 review asset")
    document = json.loads(data[20:20 + json_size].rstrip(b"\x00 "))
    document.pop("extras", None)
    asset = document["asset"]
    for key in ("generator", "copyright", "extras"):
        asset.pop(key, None)
    asset["extras"] = {"review_id": item_id}
    for extension in ("VRM", "VRMC_vrm"):
        meta = document.get("extensions", {}).get(extension, {}).get("meta", {})
        for key in ("name", "title", "author", "authors", "contactInformation", "references", "reference"):
            meta.pop(key, None)
    encoded = json.dumps(document, separators=(",", ":"), allow_nan=False).encode()
    encoded += b" " * (-len(encoded) % 4)
    tail = data[20 + json_size:]
    header = struct.pack("<4sIII4s", magic, version, 20 + len(encoded) + len(tail), len(encoded), kind)
    return header + encoded + tail


class HoneypotCalibrator:
    """One active round per coordinator. Keep the seed and both lookup tables private.

    Supply the same private seed and submissions for replay; rotate the seed each round.
    The bundled traps are calibrated for the vtuber_demo task envelope.
    """

    def __init__(self, seed: str | bytes | int | None = None, asset_dir: Path = ASSET_DIR):
        if seed is None:
            seed = secrets.token_bytes(32)
        self._key = seed if isinstance(seed, bytes) else str(seed).encode()
        self._asset_dir = Path(asset_dir)
        self.batch_id = ""
        self.honeypots: Mapping[str, HoneypotItem] = MappingProxyType({})
        self.asset_ids: Mapping[str, str] = MappingProxyType({})

    def build_batch(self, submissions: Mapping[str, bytes]) -> tuple[BlindedItem, ...]:
        """Bind opaque IDs to audited GLB bytes; the trap fraction uses the final batch size."""
        real = sorted(submissions.items())
        traps = [(self._asset_dir / name, passed, reason) for name, passed, reason in _TRAPS]
        fixtures = {path: path.read_bytes() for path, _, _ in traps}
        hashes = [(name, hashlib.sha256(data).hexdigest()) for name, data in real]
        hashes.extend((path.name, hashlib.sha256(data).hexdigest()) for path, data in fixtures.items())
        batch_key = hmac.digest(self._key, json.dumps(hashes).encode(), "sha256")
        count = max(len(traps), math.ceil(len(real) * ETA_HONEYPOT / (1 - ETA_HONEYPOT)))
        answer_key = {}
        asset_ids = {}
        batch = []
        for index in range(len(real) + count):
            item_id = hmac.digest(batch_key, str(index).encode(), "sha256").hex()
            if index < len(real):
                asset_ids[item_id], data = real[index]
            else:
                path, passed, reason = traps[(index - len(real)) % len(traps)]
                answer_key[item_id] = HoneypotItem(item_id, passed, path, reason)
                data = fixtures[path]
            batch.append(BlindedItem(item_id, _review_copy(data, item_id)))
        self.batch_id = hashlib.sha256(batch_key).hexdigest()
        self.honeypots = MappingProxyType(answer_key)
        self.asset_ids = MappingProxyType(asset_ids)
        return tuple(sorted(batch, key=lambda item: item.item_id))

    def score_validator(
        self, validator_hotkey: str, decisions: Mapping[str, bool], stake_alpha: float
    ) -> ValidatorCalibrationReport:
        """Missing or non-boolean trap answers count as misses, never as abstentions."""
        if not self.honeypots:
            raise RuntimeError("build a blinded batch before scoring")
        if not validator_hotkey or not math.isfinite(stake_alpha) or stake_alpha < 0:
            raise ValueError("a validator hotkey and finite nonnegative stake are required")
        correct = sum(decisions.get(key) is item.expected_pass for key, item in self.honeypots.items())
        return ValidatorCalibrationReport(
            validator_hotkey, self.batch_id, stake_alpha, correct, len(self.honeypots)
        )

    def aggregate_blind_elo(
        self,
        votes: Mapping[str, Mapping[str, float]],
        calibrator_reports: Mapping[str, ValidatorCalibrationReport],
    ) -> dict[str, float]:
        """Map votes[validator_hotkey][blind_id] to q_aes[original_asset_id].

        One simulator call per asset preserves independent, sparse Elo vectors:
        each profile's bias reconstructs its actual vote relative to ELO_MID.
        """
        if not self.batch_id:
            raise RuntimeError("build a blinded batch before aggregating")
        profiles = {item_id: [] for item_id in self.asset_ids}
        for hotkey, ballot in sorted(votes.items()):
            report = calibrator_reports.get(hotkey)
            if (report is None or report.validator_hotkey != hotkey or report.batch_id != self.batch_id
                    or not report.weight or report.stake_alpha <= 0):
                continue
            for item_id, elo in ballot.items():
                if item_id not in profiles:
                    continue
                if not math.isfinite(elo) or not 0 <= elo <= 10000:
                    raise ValueError("expected a finite Elo rating between 0 and 10000")
                profiles[item_id].append(
                    ValidatorProfile(hotkey, report.stake_alpha, report.accuracy, elo_bias=elo - ELO_MID)
                )
        scores = {}
        for item_id, reviewers in profiles.items():
            asset_id = self.asset_ids[item_id]
            if not reviewers:
                scores[asset_id] = sigmoid_elo(ELO_MID)
                continue
            consensus, _, credit = run_l4(reviewers, [MinerElo(item_id, ELO_MID)])
            retained = credit[item_id]
            scores[asset_id] = retained * sigmoid_elo(consensus[item_id]) + (1 - retained) * 0.5
        return scores


__all__ = [
    "BlindedItem", "HoneypotCalibrator", "HoneypotItem", "ValidatorCalibrationReport",
    "ETA_HONEYPOT", "HP_ACCURACY_MIN", "LAMBDA_HP",
]
