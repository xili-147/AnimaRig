#!/usr/bin/env bash
# AnimaRig -- Testnet miner launcher (Bittensor v11, btauth/1 HTTP miner).
#
# Env:
#   NETUID=123                      Subnet NetUID (required)
#   WALLET_NAME=miner               Coldkey wallet name
#   WALLET_HOTKEY=default           Hotkey name
#   PUBLIC_IP=203.0.113.10          Public IPv4/IPv6 advertised on chain
#   AXON_PORT=8091                  Axon TCP port
#   ASSET_PATH=subnet/test_assets/honest_rig.glb
#   ENVELOPE=vtuber_demo
#
# Note: neurons.miner publishes ServeAxon itself on startup, so this launcher
# does not re-publish; pass --serve-axon only to rehearse the btcli command.
#
# Flags:
#   --serve-axon     Print/execute `btcli tx serve-axon` before launch
#   --dry-run        Print the commands without executing them
#   --foreground     Do not redirect logs (default: logs/miner_<ts>.log)

set -euo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT_DIR="$(CDPATH= cd -- "${SCRIPT_DIR}/.." && pwd)"
VENV_DIR="${ROOT_DIR}/.venv"
LOG_DIR="${ROOT_DIR}/logs"

export BT_NETWORK="test"
NETUID="${NETUID:-}"
WALLET_NAME="${WALLET_NAME:-miner}"
WALLET_HOTKEY="${WALLET_HOTKEY:-default}"
PUBLIC_IP="${PUBLIC_IP:-}"
AXON_PORT="${AXON_PORT:-8091}"
ASSET_PATH="${ASSET_PATH:-subnet/test_assets/honest_rig.glb}"
ENVELOPE="${ENVELOPE:-vtuber_demo}"

SERVE_AXON=0
DRY_RUN=0
FOREGROUND=0

usage() {
  awk 'NR>1 {if ($0 !~ /^#/) exit; sub(/^# ?/, ""); print}' "$0"
}

die() { printf 'error: %s\n' "$*" >&2; exit 1; }

for arg in "$@"; do
  case "${arg}" in
    --serve-axon) SERVE_AXON=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --foreground) FOREGROUND=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option: ${arg}" ;;
  esac
done

[[ -n "${NETUID}" ]] || die "NETUID is required (export NETUID=<N>)"
[[ "${NETUID}" =~ ^[0-9]+$ ]] || die "NETUID must be numeric, got ${NETUID}"
[[ "${BT_NETWORK}" == "test" ]] || die "refusing to run outside the test network"
[[ "${AXON_PORT}" =~ ^[0-9]+$ ]] || die "AXON_PORT must be numeric"

if [[ "${SERVE_AXON}" -eq 1 ]]; then
  [[ -n "${PUBLIC_IP}" ]] || die "--serve-axon requires PUBLIC_IP"
fi

if [[ "${DRY_RUN}" -eq 0 && -z "${PUBLIC_IP}" ]]; then
  die "PUBLIC_IP is required for a live miner (validators must reach the axon)"
fi

if [[ "${ASSET_PATH}" != /* ]]; then
  ASSET_PATH="${ROOT_DIR}/${ASSET_PATH}"
fi
[[ -f "${ASSET_PATH}" ]] || die "asset not found: ${ASSET_PATH} (run scripts/generate_test_assets.py first)"

if [[ "${DRY_RUN}" -eq 0 ]]; then
  [[ -x "${VENV_DIR}/bin/python" ]] || die "missing .venv; run: scripts/deploy_testnet.sh setup"
  # shellcheck disable=SC1091
  source "${VENV_DIR}/bin/activate"
  export BT_NETWORK="test"
  export PYTHONPATH="${ROOT_DIR}${PYTHONPATH:+:${PYTHONPATH}}"
else
  printf '+ source .venv/bin/activate\n'
fi

run() {
  printf '+ %s\n' "$*"
  [[ "${DRY_RUN}" -eq 1 ]] && return 0
  "$@"
}

cd "${ROOT_DIR}"
mkdir -p "${LOG_DIR}"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
log_file="${LOG_DIR}/miner_${timestamp}.log"

if [[ "${SERVE_AXON}" -eq 1 ]]; then
  [[ -n "${PUBLIC_IP}" ]] || die "--serve-axon requires PUBLIC_IP"
  printf 'rehearsing on-chain axon publish %s:%s on netuid %s\n' "${PUBLIC_IP}" "${AXON_PORT}" "${NETUID}"
  printf 'note: neurons.miner will publish ServeAxon again at startup\n'
  run btcli tx serve-axon --netuid "${NETUID}" --ip "${PUBLIC_IP}" --port "${AXON_PORT}" \
    --wallet "${WALLET_NAME}" --wallet-hotkey "${WALLET_HOTKEY}" -n test
fi

miner_cmd=(python -m neurons.miner
  --netuid "${NETUID}"
  --network test
  --chain-endpoint wss://test.finney.opentensor.ai:443
  --wallet.name "${WALLET_NAME}"
  --wallet.hotkey "${WALLET_HOTKEY}"
  --axon.ip "${PUBLIC_IP:-0.0.0.0}"
  --axon.port "${AXON_PORT}"
  --asset-path "${ASSET_PATH}"
  --envelope "${ENVELOPE}")

printf 'starting miner | log=%s\n' "${log_file}"
if [[ "${DRY_RUN}" -eq 1 ]]; then
  printf '+ %s\n' "${miner_cmd[*]}"
elif [[ "${FOREGROUND}" -eq 1 ]]; then
  exec "${miner_cmd[@]}" 2>&1 | tee -a "${log_file}"
else
  exec "${miner_cmd[@]}" >>"${log_file}" 2>&1
fi
