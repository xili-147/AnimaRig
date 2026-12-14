#!/usr/bin/env bash
# AnimaRig -- Testnet validator launcher (Bittensor v11, btauth/1 audit).
#
# Env:
#   NETUID=123                      Subnet NetUID (required)
#   WALLET_NAME=validator           Coldkey wallet name
#   WALLET_HOTKEY=default           Hotkey name
#   ENVELOPE=vtuber_demo            Task envelope the validator audits
#   INTERVAL=3600                   Seconds between audit rounds
#   OUTPUT_DIR=runs/weights         Weight-snapshot output directory
#
# Flags:
#   --once          Run a single audit round, then exit
#   --dry-run       Print the command without executing it
#   --foreground    Do not redirect logs (default: logs/validator_<ts>.log)

set -euo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT_DIR="$(CDPATH= cd -- "${SCRIPT_DIR}/.." && pwd)"
VENV_DIR="${ROOT_DIR}/.venv"
LOG_DIR="${ROOT_DIR}/logs"

export BT_NETWORK="test"
NETUID="${NETUID:-}"
WALLET_NAME="${WALLET_NAME:-validator}"
WALLET_HOTKEY="${WALLET_HOTKEY:-default}"
ENVELOPE="${ENVELOPE:-vtuber_demo}"
INTERVAL="${INTERVAL:-3600}"
OUTPUT_DIR="${OUTPUT_DIR:-runs/weights}"

ONCE=0
DRY_RUN=0
FOREGROUND=0

usage() {
  awk 'NR>1 {if ($0 !~ /^#/) exit; sub(/^# ?/, ""); print}' "$0"
}

die() { printf 'error: %s\n' "$*" >&2; exit 1; }

for arg in "$@"; do
  case "${arg}" in
    --once) ONCE=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --foreground) FOREGROUND=1 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option: ${arg}" ;;
  esac
done

[[ -n "${NETUID}" ]] || die "NETUID is required (export NETUID=<N>)"
[[ "${NETUID}" =~ ^[0-9]+$ ]] || die "NETUID must be numeric, got ${NETUID}"
[[ "${BT_NETWORK}" == "test" ]] || die "refusing to run outside the test network"

if [[ "${DRY_RUN}" -eq 0 ]]; then
  [[ -x "${VENV_DIR}/bin/python" ]] || die "missing .venv; run: scripts/deploy_testnet.sh setup"
  # shellcheck disable=SC1091
  source "${VENV_DIR}/bin/activate"
  export BT_NETWORK="test"
  export PYTHONPATH="${ROOT_DIR}${PYTHONPATH:+:${PYTHONPATH}}"
else
  printf '+ source .venv/bin/activate\n'
fi

cd "${ROOT_DIR}"
mkdir -p "${LOG_DIR}" "${OUTPUT_DIR}"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
log_file="${LOG_DIR}/validator_${timestamp}.log"

validator_cmd=(python -m neurons.validator
  --netuid "${NETUID}"
  --network test
  --chain-endpoint wss://test.finney.opentensor.ai:443
  --wallet.name "${WALLET_NAME}"
  --wallet.hotkey "${WALLET_HOTKEY}"
  --envelope "${ENVELOPE}"
  --interval "${INTERVAL}"
  --output-dir "${OUTPUT_DIR}")

if [[ "${ONCE}" -eq 1 ]]; then
  validator_cmd+=(--once)
fi

printf 'starting validator | log=%s\n' "${log_file}"
if [[ "${DRY_RUN}" -eq 1 ]]; then
  printf '+ %s\n' "${validator_cmd[*]}"
elif [[ "${FOREGROUND}" -eq 1 ]]; then
  exec "${validator_cmd[@]}" 2>&1 | tee -a "${log_file}"
else
  exec "${validator_cmd[@]}" >>"${log_file}" 2>&1
fi
