"""Bittensor v11 subnet network primitives: btauth/1 auth + ChainBridge.

The real Bittensor v11 stack removed legacy ``bt.Axon`` / ``bt.Dendrite`` /
``bt.Synapse``.  AnimaRig therefore speaks plain HTTP(S) with signed
``btauth/1`` headers (``bt.http_auth``) and talks to the chain through
``bt.Subtensor``.  Everything in this module has a deterministic, dependency
free mock counterpart so the full validator <-> miner flow runs on Windows
and in CI without a Bittensor install.

Mock auth notes
---------------
The mock mode emits the same header names as Bittensor v11 plus an explicit
HMAC-SHA256 authentication tag over the exact raw body bytes.  It is a local
developer convenience -- it is *not* on-chain identity and must never be used
on a live subnet.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import math
import os
import secrets
import time
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

from subnet.config import BTAUTH_VERSION

logger = logging.getLogger(__name__)

BTAUTH_VERSION_HEADER = "X-Bittensor-Version"
BTAUTH_SENDER_HEADER = "X-Bittensor-Sender"
BTAUTH_RECEIVER_HEADER = "X-Bittensor-Receiver"
BTAUTH_NONCE_HEADER = "X-Bittensor-Nonce"
BTAUTH_TIMESTAMP_HEADER = "X-Bittensor-Timestamp"
BTAUTH_BODY_HASH_HEADER = "X-Bittensor-Body-Hash"
BTAUTH_SIGNATURE_HEADER = "X-Bittensor-Signature"
BTAUTH_MODE_HEADER = "X-Bittensor-Auth-Mode"

DEFAULT_MOCK_SECRET = "animarig-local-dev"
DEFAULT_TIMESTAMP_WINDOW_S = 300.0
MAX_BODY_BYTES = 50 * 1024 * 1024
MOCK_HOTKEY_PREFIX = "5F"

_MISSING = object()


class AuthError(PermissionError):
    """Raised when an inbound request fails btauth/1 verification."""


@dataclass(frozen=True)
class AuthIdentity:
    """Verified identity of the peer that signed an inbound request."""

    hotkey_ss58: str
    mode: str
    verified: bool = True


@dataclass(frozen=True)
class MinerEndpoint:
    """Reachable HTTP endpoint advertised by (or configured for) one miner."""

    uid: int
    hotkey: str
    host: str
    port: int
    scheme: str = "http"

    @property
    def base_url(self) -> str:
        host = self.host
        if ":" in host and not host.startswith("["):
            host = f"[{host}]"
        return f"{self.scheme}://{host}:{self.port}"

    @property
    def audit_url(self) -> str:
        return self.base_url + "/audit"

    @property
    def health_url(self) -> str:
        return self.base_url + "/health"


# ---------------------------------------------------------------------------
# Bittensor detection
# ---------------------------------------------------------------------------


def is_bittensor_available() -> bool:
    """Return True when an importable Bittensor v11 with http_auth exists."""

    if os.environ.get("ANIMARIG_FORCE_MOCK_CHAIN") == "1":
        return False
    try:  # pragma: no cover - depends on host install
        import bittensor as bt
    except Exception:
        return False
    return hasattr(bt, "http_auth") and hasattr(bt, "Subtensor")


def _import_bittensor():
    import bittensor as bt  # pragma: no cover - Linux only

    return bt


# ---------------------------------------------------------------------------
# Header helpers
# ---------------------------------------------------------------------------


def _header_get(headers: Mapping[str, str], name: str) -> Optional[str]:
    """Case-insensitive header lookup that tolerates any mapping type."""

    lowered = name.lower()
    for key, value in headers.items():
        if str(key).lower() == lowered:
            return str(value)
    return None


def _normalize_headers(headers: Mapping[str, str]) -> Dict[str, str]:
    return {str(k).lower(): str(v) for k, v in headers.items()}


def body_sha256_hex(body_bytes: bytes) -> str:
    return hashlib.sha256(body_bytes).hexdigest()


def canonical_signing_string(
    method: str,
    path: str,
    body_bytes: bytes,
    sender_hotkey: str,
    receiver_hotkey: str,
    nonce: str,
    timestamp: str,
) -> bytes:
    """Deterministic string-to-sign in mock mode (raw-body bound)."""

    digest = body_sha256_hex(body_bytes)
    parts = [
        BTAUTH_VERSION,
        method.upper(),
        path,
        sender_hotkey,
        receiver_hotkey,
        nonce,
        str(timestamp),
        digest,
    ]
    return "\n".join(parts).encode("utf-8")


def _hmac_sign(secret: str, message: bytes) -> str:
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def _gen_nonce() -> str:
    return secrets.token_hex(16)


def _coerce_bytes(body: Any) -> bytes:
    if body is None:
        return b""
    if isinstance(body, bytes):
        return body
    if isinstance(body, bytearray):
        return bytes(body)
    if isinstance(body, memoryview):
        return body.tobytes()
    if isinstance(body, str):
        return body.encode("utf-8")
    raise TypeError(f"body must be bytes-like, got {type(body)!r}")


def make_mock_hotkey(uid: int, salt: str = "animarig") -> str:
    """Deterministic 48-char SS58-looking hotkey for local demos/tests."""

    value = int.from_bytes(hashlib.sha256(f"{salt}:{uid}".encode("utf-8")).digest(), "big")
    alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    chars: List[str] = []
    while len(chars) < 46:
        value, rem = divmod(value, len(alphabet))
        chars.append(alphabet[rem])
    return (MOCK_HOTKEY_PREFIX + "".join(chars))[:48]


def normalize_weights(weights: Sequence[float], ndigits: int = 8) -> List[float]:
    """Clamp negatives/NaN to zero and renormalise to an exact sum of 1.0."""

    cleaned = [float(w) if math.isfinite(float(w)) and float(w) > 0.0 else 0.0 for w in weights]
    total = float(math.fsum(cleaned))
    if total <= 0.0:
        return [0.0 for _ in cleaned]
    norm = [round(w / total, ndigits) for w in cleaned]
    residual = 1.0 - math.fsum(norm)
    if residual:
        idx = max(range(len(norm)), key=lambda i: norm[i])
        norm[idx] = round(norm[idx] + residual, ndigits)
    return norm


def set_weights_payload(uids: Sequence[int], weights: Sequence[float]) -> Tuple[List[int], List[float]]:
    """Validate + normalise a (uids, weights) pair for SetWeights."""

    if len(uids) != len(weights):
        raise ValueError(f"uids and weights length mismatch: {len(uids)} != {len(weights)}")
    if not uids:
        return [], []
    seen = set()
    for uid in uids:
        if not isinstance(uid, int) or uid < 0:
            raise ValueError(f"invalid miner uid {uid!r}")
        if uid in seen:
            raise ValueError(f"duplicate miner uid {uid}")
        seen.add(uid)
    return list(uids), normalize_weights(weights)


# ---------------------------------------------------------------------------
# Signing
# ---------------------------------------------------------------------------


def sign_request(
    method: str,
    path: str,
    body_bytes: bytes,
    sender_hotkey: str,
    receiver_hotkey: str,
    wallet: Any = None,
    mock_secret: str = DEFAULT_MOCK_SECRET,
) -> Dict[str, str]:
    """Produce btauth/1 headers bound to the exact raw request body bytes.

    Real mode (``wallet`` supplied and bittensor importable) delegates to
    ``bt.http_auth.sign``.  Mock mode produces deterministic HMAC headers.
    """

    body_bytes = _coerce_bytes(body_bytes)
    method = method.upper()
    path = path if path.startswith("/") else "/" + path

    if wallet is not None and is_bittensor_available():
        bt = _import_bittensor()
        try:  # pragma: no cover - Linux only
            headers = bt.http_auth.sign(
                wallet=wallet,
                method=method,
                path=path,
                body=body_bytes,
                receiver_ss58=receiver_hotkey,
            )
        except TypeError:
            headers = bt.http_auth.sign(
                wallet,
                method,
                path,
                body_bytes,
                receiver_hotkey,
            )
        out = {str(k): str(v) for k, v in dict(headers).items()}
        out.setdefault(BTAUTH_VERSION_HEADER, BTAUTH_VERSION)
        out.setdefault(BTAUTH_SENDER_HEADER, sender_hotkey)
        out.setdefault(BTAUTH_RECEIVER_HEADER, receiver_hotkey)
        out.setdefault(BTAUTH_MODE_HEADER, "btauth/1")
        return out

    nonce = _gen_nonce()
    timestamp = str(int(time.time()))
    message = canonical_signing_string(
        method, path, body_bytes, sender_hotkey, receiver_hotkey, nonce, timestamp
    )
    signature = _hmac_sign(mock_secret, message)
    return {
        BTAUTH_VERSION_HEADER: BTAUTH_VERSION,
        BTAUTH_SENDER_HEADER: sender_hotkey,
        BTAUTH_RECEIVER_HEADER: receiver_hotkey,
        BTAUTH_NONCE_HEADER: nonce,
        BTAUTH_TIMESTAMP_HEADER: timestamp,
        BTAUTH_BODY_HASH_HEADER: body_sha256_hex(body_bytes),
        BTAUTH_SIGNATURE_HEADER: signature,
        BTAUTH_MODE_HEADER: "mock-hmac",
        "Content-Type": "application/json",
    }


def _verify_mock(
    headers: Dict[str, str],
    body_bytes: bytes,
    method: str,
    path: str,
    self_hotkey: str,
    mock_secret: str,
    allowed_senders: Optional[set],
    timestamp_window_s: float,
) -> AuthIdentity:
    version = headers.get(BTAUTH_VERSION_HEADER.lower())
    if version != BTAUTH_VERSION:
        raise AuthError(f"unsupported auth version {version!r}; expected {BTAUTH_VERSION!r}")

    sender = headers.get(BTAUTH_SENDER_HEADER.lower())
    receiver = headers.get(BTAUTH_RECEIVER_HEADER.lower())
    nonce = headers.get(BTAUTH_NONCE_HEADER.lower())
    timestamp = headers.get(BTAUTH_TIMESTAMP_HEADER.lower())
    claimed_digest = headers.get(BTAUTH_BODY_HASH_HEADER.lower())
    signature = headers.get(BTAUTH_SIGNATURE_HEADER.lower())

    for name, value in (
        ("sender", sender),
        ("receiver", receiver),
        ("nonce", nonce),
        ("timestamp", timestamp),
        ("body-hash", claimed_digest),
        ("signature", signature),
    ):
        if not value:
            raise AuthError(f"missing btauth/1 header: {name}")

    if self_hotkey and receiver != self_hotkey:
        raise AuthError("receiver hotkey mismatch")
    if allowed_senders is not None and sender not in allowed_senders:
        raise AuthError("sender hotkey not in allow-list")

    actual_digest = body_sha256_hex(body_bytes)
    if not hmac.compare_digest(actual_digest, str(claimed_digest)):
        raise AuthError("raw body hash mismatch (body tampered or re-serialised)")

    if not str(timestamp).isdigit():
        raise AuthError("timestamp must be integer unix seconds")
    skew = abs(time.time() - float(timestamp))
    if skew > timestamp_window_s:
        raise AuthError(f"timestamp outside replay window ({skew:.0f}s > {timestamp_window_s:.0f}s)")

    message = canonical_signing_string(
        method, path, body_bytes, str(sender), str(receiver), str(nonce), str(timestamp)
    )
    expected = _hmac_sign(mock_secret, message)
    if not hmac.compare_digest(expected, str(signature)):
        raise AuthError("invalid HMAC signature")

    return AuthIdentity(hotkey_ss58=str(sender), mode="mock-hmac", verified=True)


def _verify_real(
    headers: Mapping[str, str],
    body_bytes: bytes,
    method: str,
    path: str,
    self_hotkey: str,
    allowed_senders: Optional[set],
) -> AuthIdentity:
    bt = _import_bittensor()  # pragma: no cover - Linux only
    raw_headers = dict(headers)
    try:
        caller = bt.http_auth.verify(
            raw_headers,
            body_bytes,
            method=method.upper(),
            path=path,
            self_hotkey_ss58=self_hotkey,
            expected_crypto_type=1,  # sr25519 standard Bittensor hotkey
        )
    except Exception as exc:  # pragma: no cover - Linux only
        raise AuthError(f"btauth/1 verification failed: {exc}") from exc
    if not caller:
        raise AuthError("btauth/1 verification rejected the request")
    sender = (
        getattr(caller, "hotkey_ss58", None)
        or _header_get(headers, BTAUTH_SENDER_HEADER)
        or _header_get(headers, "x-bittensor-hotkey")
        or ""
    )
    if not sender:
        raise AuthError("unsigned request: no sender hotkey")
    if allowed_senders is not None and sender not in allowed_senders:
        raise AuthError("sender hotkey not in allow-list")
    return AuthIdentity(hotkey_ss58=str(sender), mode="btauth/1", verified=True)


def verify_request(
    headers: Mapping[str, str],
    body_bytes: bytes,
    method: str,
    path: str,
    self_hotkey: str,
    mock_mode: bool = False,
    mock_secret: str = DEFAULT_MOCK_SECRET,
    allowed_senders: Optional[set] = None,
    timestamp_window_s: float = DEFAULT_TIMESTAMP_WINDOW_S,
) -> AuthIdentity:
    """Verify an inbound signed request against the exact raw body bytes.

    Raises :class:`AuthError` (a :class:`PermissionError`) for a tampered body,
    wrong receiver, invalid signature, stale timestamp, or disallowed sender.
    """

    body_bytes = _coerce_bytes(body_bytes)
    norm = _normalize_headers(headers)
    # Never let a client downgrade a live deployment into mock HMAC by
    # asserting X-Bittensor-Auth-Mode: mock-hmac.  Mock verification is only
    # reachable when this process is configured for it, or when Bittensor is
    # genuinely unavailable on the host.
    use_mock = mock_mode or not is_bittensor_available()
    if use_mock:
        return _verify_mock(
            norm,
            body_bytes,
            method,
            path,
            self_hotkey,
            mock_secret,
            allowed_senders,
            timestamp_window_s,
        )
    return _verify_real(headers, body_bytes, method, path, self_hotkey, allowed_senders)


# ---------------------------------------------------------------------------
# ChainBridge
# ---------------------------------------------------------------------------


@dataclass
class MockChainState:
    """In-memory ledger used when ``mock_mode=True``."""

    netuid: int = 1
    block: int = 0
    miners: Dict[int, MinerEndpoint] = field(default_factory=dict)
    served_axons: Dict[int, Dict[str, Any]] = field(default_factory=dict)
    weight_history: List[Dict[str, Any]] = field(default_factory=list)

    def register(self, endpoint: MinerEndpoint) -> None:
        self.miners[endpoint.uid] = endpoint


class ChainBridge:
    """Unified chain access: live Bittensor v11 Subtensor or mock ledger."""

    def __init__(
        self,
        netuid: int = 1,
        network: str = "test",
        chain_endpoint: Optional[str] = None,
        mock_mode: bool = False,
        wallet: Any = None,
        seed: int = 42,
    ) -> None:
        self.netuid = int(netuid)
        self.network = network
        self.chain_endpoint = chain_endpoint or network
        self.mock_mode = bool(mock_mode) or not is_bittensor_available()
        self.wallet = wallet
        self._seed = int(seed)
        self._state = MockChainState(netuid=self.netuid)
        self._subtensor: Any = None

    # -- lifecycle ---------------------------------------------------------
    @property
    def is_mock(self) -> bool:
        return self.mock_mode

    def _get_subtensor(self):  # pragma: no cover - Linux only
        if self._subtensor is None:
            bt = _import_bittensor()
            target = self.network if self.network in ("test", "finney", "local") and not str(self.chain_endpoint).startswith("ws") else self.chain_endpoint
            try:
                self._subtensor = bt.Subtensor(target)
            except TypeError:
                self._subtensor = bt.Subtensor(network=target)
        return self._subtensor

    def register_mock_miner(self, endpoint: MinerEndpoint) -> None:
        self._state.register(endpoint)

    def register_mock_miners(self, endpoints: Iterable[MinerEndpoint]) -> None:
        for endpoint in endpoints:
            self._state.register(endpoint)

    # -- discovery ---------------------------------------------------------
    def discover_miners(
        self,
        netuid: Optional[int] = None,
        fallback_endpoints: Optional[Dict[int, Tuple[str, str]]] = None,
    ) -> List[MinerEndpoint]:
        """Return reachable miner endpoints for ``netuid``.

        Live mode reads ``subtensor.subnets.metagraph(netuid)`` and maps axon
        ip/port per UID.  Mock mode uses explicitly registered endpoints or
        ``fallback_endpoints`` (``uid -> (hotkey, "http://host:port")``).
        """

        netuid = self.netuid if netuid is None else int(netuid)
        if self.mock_mode:
            endpoints: List[MinerEndpoint] = list(self._state.miners.values())
            if fallback_endpoints:
                for uid, (hotkey, url) in fallback_endpoints.items():
                    parsed = parse_endpoint(uid, hotkey, url)
                    if parsed.uid not in {ep.uid for ep in endpoints}:
                        endpoints.append(parsed)
            endpoints.sort(key=lambda ep: ep.uid)
            return endpoints

        sub = self._get_subtensor()
        metagraph = sub.subnets.metagraph(netuid)
        endpoints = []

        def _extract_ip_port(entry: Any) -> Tuple[str, int]:
            if entry is None:
                return "", 0
            if isinstance(entry, str):
                s = entry.strip()
                if ":" in s:
                    h, _, p = s.rpartition(":")
                    try:
                        return h, int(p)
                    except ValueError:
                        return "", 0
                return "", 0
            raw_ip = getattr(entry, "ip", "")
            if isinstance(raw_ip, int):
                ip_str = ".".join(str((raw_ip >> shift) & 0xFF) for shift in (24, 16, 8, 0))
            else:
                ip_str = str(raw_ip or "")
            return ip_str, int(getattr(entry, "port", 0) or 0)

        neurons = getattr(metagraph, "neurons", None)
        if neurons is not None:
            for neuron in neurons:
                ip, port = _extract_ip_port(getattr(neuron, "axon", None))
                if not ip or port <= 0 or ip in ("0.0.0.0", "0"):
                    continue
                endpoints.append(
                    MinerEndpoint(
                        uid=int(getattr(neuron, "uid", 0)),
                        hotkey=str(getattr(neuron, "hotkey", "")),
                        host=ip,
                        port=port,
                    )
                )
        else:
            for uid in range(len(metagraph.hotkeys)):
                axon = getattr(metagraph, "axons", None)
                if axon is None:
                    continue
                try:
                    entry = axon[uid]
                except Exception:
                    continue
                ip, port = _extract_ip_port(entry)
                if not ip or port <= 0 or ip in ("0.0.0.0", "0"):
                    continue
                endpoints.append(
                    MinerEndpoint(uid=uid, hotkey=str(metagraph.hotkeys[uid]), host=ip, port=port)
                )
        if fallback_endpoints:
            known = {ep.uid for ep in endpoints}
            for uid, (hotkey, url) in fallback_endpoints.items():
                if uid not in known:
                    endpoints.append(parse_endpoint(uid, hotkey, url))
        endpoints.sort(key=lambda ep: ep.uid)
        logger.info("discover_miners netuid=%s found=%d", netuid, len(endpoints))
        return endpoints

    # -- axon --------------------------------------------------------------

    def serve_axon(
        self,
        netuid: int,
        ip: str,
        port: int,
        wallet: Any = None,
    ) -> Dict[str, Any]:
        """Announce a miner HTTP endpoint to the chain (v11 ServeAxon)."""

        netuid = int(netuid)
        wallet = wallet or self.wallet
        if self.mock_mode:
            record = {
                "netuid": netuid,
                "ip": ip,
                "port": int(port),
                "mode": "mock",
                "ok": True,
                "block": self._state.block,
                "hotkey": getattr(wallet, "hotkey", None) and getattr(wallet.hotkey, "ss58_address", None),
            }
            self._state.served_axons[netuid] = record
            return record

        if wallet is None:  # pragma: no cover - requires chain
            raise ValueError("serve_axon requires a wallet in live chain mode")
        bt = _import_bittensor()
        sub = self._get_subtensor()
        axon = bt.ServeAxon(netuid=netuid, ip=ip, port=int(port), protocol=4)
        receipt = sub.execute(axon, wallet)
        ok = bool(getattr(receipt, "success", True))
        return {
            "netuid": netuid,
            "ip": ip,
            "port": int(port),
            "mode": "testnet",
            "ok": ok,
            "block": getattr(receipt, "block_number", None) or block_of(sub),
            "block_hash": getattr(receipt, "block_hash", None),
            "tx": str(receipt) if receipt is not None else None,
            "error": str(getattr(receipt, "error", None)) if not ok else None,
        }

    # -- weights -----------------------------------------------------------

    def set_weights(
        self,
        netuid: int,
        uids: List[int],
        weights: List[float],
        wallet: Any = None,
    ) -> Dict[str, Any]:
        """Publish normalised miner weights via v11 ``bt.SetWeights``."""

        netuid = int(netuid)
        wallet = wallet or self.wallet
        norm_uids, norm_weights = set_weights_payload(uids, weights)
        total = float(math.fsum(norm_weights))
        timelock_note = (
            "Bittensor v11 may enforce commit-reveal timelock for weights; "
            "the validator keeps a local snapshot and re-reveals on the next epoch."
        )
        base = {
            "netuid": netuid,
            "uids": norm_uids,
            "weights": norm_weights,
            "weight_sum": round(total, 8),
            "n": len(norm_uids),
            "timelock_note": timelock_note,
        }
        if self.mock_mode:
            block = self._state.block + 1
            self._state.block = block
            tx_hash = hashlib.sha256(
                json.dumps(
                    {"netuid": netuid, "uids": norm_uids, "weights": norm_weights, "block": block},
                    sort_keys=True,
                ).encode("utf-8")
            ).hexdigest()
            tx = {"block_hash": tx_hash, "extrinsic_index": 0}
            record = {**base, "mode": "mock", "ok": True, "tx": tx, "block": block}
            self._state.weight_history.append(record)
            return record

        if wallet is None:  # pragma: no cover - requires chain
            raise ValueError("set_weights requires a wallet in live chain mode")
        bt = _import_bittensor()
        sub = self._get_subtensor()
        config = bt.SetWeights(netuid=netuid, uids=norm_uids, weights=norm_weights)
        receipt = sub.execute(config, wallet)  # pragma: no cover - Linux only
        ok = bool(getattr(receipt, "success", True))
        return {
            **base,
            "mode": "testnet",
            "ok": ok,
            "block": getattr(receipt, "block_number", None) or block_of(sub),
            "block_hash": getattr(receipt, "block_hash", None),
            "tx": {"block_hash": getattr(receipt, "block_hash", None), "repr": str(receipt)} if receipt is not None else None,
            "error": str(getattr(receipt, "error", None)) if not ok else None,
        }


def parse_endpoint(uid: int, hotkey: str, url: str) -> MinerEndpoint:
    """Parse ``http://host:port`` (also ``host:port`` / ``https://...``)."""

    raw = url.strip()
    scheme = "http"
    if "://" in raw:
        scheme, rest = raw.split("://", 1)
        scheme = scheme.lower()
    else:
        rest = raw
    rest = rest.rstrip("/")
    if rest.startswith("["):
        host, _, port_part = rest[1:].partition("]")
        port_str = port_part.lstrip(":")
    else:
        host, sep, port_str = rest.rpartition(":")
        if not sep:
            raise ValueError(f"endpoint {url!r} must include host:port")
    if scheme not in ("http", "https"):
        raise ValueError(f"unsupported endpoint scheme {scheme!r}")
    return MinerEndpoint(uid=int(uid), hotkey=hotkey, host=host, port=int(port_str), scheme=scheme)


def parse_miners_argument(items: Sequence[str]) -> List[MinerEndpoint]:
    """Parse repeated ``uid=hotkey@http://host:port`` CLI values."""

    out: List[MinerEndpoint] = []
    for item in items:
        if not item or "=" not in item or "@" not in item:
            raise ValueError(f"bad --miners item {item!r}; expected uid=hotkey@http://host:port")
        uid_part, rest = item.split("=", 1)
        hotkey, url = rest.split("@", 1)
        endpoint = parse_endpoint(int(uid_part), hotkey, url)
        out.append(endpoint)
    return out


def block_of(subtensor: Any) -> Optional[int]:  # pragma: no cover - chain only
    try:
        return int(subtensor.block)
    except Exception:
        return None


__all__ = [
    "AuthError",
    "AuthIdentity",
    "BTAUTH_BODY_HASH_HEADER",
    "BTAUTH_MODE_HEADER",
    "BTAUTH_NONCE_HEADER",
    "BTAUTH_RECEIVER_HEADER",
    "BTAUTH_SENDER_HEADER",
    "BTAUTH_SIGNATURE_HEADER",
    "BTAUTH_TIMESTAMP_HEADER",
    "BTAUTH_VERSION_HEADER",
    "ChainBridge",
    "DEFAULT_MOCK_SECRET",
    "DEFAULT_TIMESTAMP_WINDOW_S",
    "MinerEndpoint",
    "MockChainState",
    "body_sha256_hex",
    "canonical_signing_string",
    "is_bittensor_available",
    "make_mock_hotkey",
    "normalize_weights",
    "parse_endpoint",
    "parse_miners_argument",
    "set_weights_payload",
    "sign_request",
    "verify_request",
]
