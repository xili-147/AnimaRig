#!/usr/bin/env bash
# AnimaRig -- Bittensor v11 Testnet deployment kit (Ubuntu 22.04 / 24.04).
#
# Safe, idempotent, flag-driven. Every btcli call is pinned to `-n test`
# (BT_NETWORK=test), and the script refuses to start if anyone points it at
# Mainnet. Steps can be run separately or all at once.
#
# Usage:
#   ./scripts/deploy_testnet.sh --all --dry-run
#   ./scripts/deploy_testnet.sh setup
#   ./scripts/deploy_testnet.sh wallets
#   ./scripts/deploy_testnet.sh register-subnet --netuid 123
#   ./scripts/deploy_testnet.sh register-neurons --netuid 123 --public-ip 1.2.3.4
#   ./scripts/deploy_testnet.sh verify --netuid 123
#
# Steps: setup | wallets | register-subnet | register-neurons | verify

set -euo pipefail

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
ROOT_DIR="$(CDPATH= cd -- "${SCRIPT_DIR}/.." && pwd)"
VENV_DIR="${ROOT_DIR}/.venv"
LOG_DIR="${ROOT_DIR}/logs"
TESTNET_ENDPOINT="wss://test.finney.opentensor.ai:443"
TESTNET_COST_RAO=1000000000

# ------------------------------------------------------------- safety guard

if [[ -n "${BT_ENDPOINT:-}" ]]; then
  printf 'error: BT_ENDPOINT is set; this kit only supports the pinned test endpoint\n' >&2
  exit 2
fi

case "${BT_NETWORK:-test}" in
  finney|mainnet|archive)
    printf 'error: BT_NETWORK=%s selects Mainnet; this kit is Testnet-only\n' "${BT_NETWORK}" >&2
    exit 2
    ;;
esac

case "${BT_CHAIN_ENDPOINT:-${TESTNET_ENDPOINT}}" in
  "${TESTNET_ENDPOINT}") ;;
  *)
    printf 'error: BT_CHAIN_ENDPOINT must be %s (got %s)\n' "${TESTNET_ENDPOINT}" "${BT_CHAIN_ENDPOINT}" >&2
    exit 2
    ;;
esac

export BT_NETWORK="test"
export BT_CHAIN_ENDPOINT="${TESTNET_ENDPOINT}"

if [[ -f "${HOME}/.bittensor/config.json" ]] && grep -Eq '"network"[[:space:]]*:[[:space:]]*"(finney|mainnet|archive)"' "${HOME}/.bittensor/config.json" 2>/dev/null; then
  printf 'warning: ~/.bittensor/config.json selects Mainnet; -n test overrides every call\n' >&2
fi

# ----------------------------------------------------------------- helpers

DRY_RUN=0
ASSUME_YES=0
NO_PASSWORD=0
NETUID=""
PUBLIC_IP=""
AXON_PORT="${AXON_PORT:-8091}"
START_DELAY_SECONDS="${START_DELAY_SECONDS:-0}"
STEPS=()

die()  { printf 'error: %s\n' "$*" >&2; exit 1; }
info() { printf '\n==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }

usage() {
  awk 'NR>1 {if ($0 !~ /^#/) exit; sub(/^# ?/, ""); print}' "$0"
  cat <<'EOF'

Options:
  --all                      Run setup, wallets, register-subnet, register-neurons, verify.
  --dry-run                  Print every command without changing chain state.
  --yes                      Pass --yes to btcli writes (non-interactive).
  --no-password              Create coldkeys without a password (testnet convenience).
  --netuid N                 Subnet NetUID.
  --public-ip IP             Public IPv4/IPv6 for the miner axon.
  --axon-port PORT           Miner axon TCP port (default 8091).
  --start-delay SECONDS      Wait before start-call (default 0 on this testnet).
  --endpoint WSS             Must equal the pinned test endpoint.
  -h, --help                 Show this help.
EOF
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "missing required command: $1"
}

run() {
  printf '+ %s\n' "$*"
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    return 0
  fi
  "$@"
}

activate_venv() {
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    printf '+ source .venv/bin/activate\n'
    return 0
  fi
  if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
    die "no virtualenv at ${VENV_DIR}; run: $0 setup"
  fi
  # shellcheck disable=SC1091
  source "${VENV_DIR}/bin/activate"
  export BT_NETWORK="test"
  hash -r
}

python_ok() {
  "${PYTHON_BIN}" - <<'PY'
import sys
major, minor = sys.version_info[:2]
raise SystemExit(0 if (major, minor) >= (3, 10) and (major, minor) < (3, 15) else 1)
PY
}

pick_python() {
  local candidate
  for candidate in python3.12 python3 python3.13 python3.11 python3.10; do
    if command -v "${candidate}" >/dev/null 2>&1; then
      printf '%s\n' "${candidate}"
      return 0
    fi
  done
  return 1
}

require_netuid() {
  [[ -n "${NETUID}" ]] || die "--netuid is required; use the value printed by register-subnet"
  [[ "${NETUID}" =~ ^[0-9]+$ ]] || die "--netuid must be numeric, got ${NETUID}"
}

# ------------------------------------------------------------------- steps

step_setup() {
  info "setup: Python, virtualenv, dependencies, CC0 test assets, tests"
  PYTHON_BIN="$(pick_python)" || die "no Python found; install python3.12 + python3.12-venv"

  if ! python_ok; then
    die "Python 3.10-3.14 required; found $(${PYTHON_BIN} --version 2>&1). Try: sudo apt install python3.12 python3.12-venv"
  fi

  if [[ ! -x "${VENV_DIR}/bin/python" ]]; then
    run "${PYTHON_BIN}" -m venv "${VENV_DIR}"
  fi

  if [[ "${DRY_RUN}" -eq 0 ]]; then
    # shellcheck disable=SC1091
    source "${VENV_DIR}/bin/activate"
    python -m pip install --upgrade pip
    python -m pip install -r "${ROOT_DIR}/requirements-subnet.txt"
    python -c 'import bittensor, sys; v=getattr(bittensor, "__version__", ""); print("bittensor", v); sys.exit(0 if v == "11.3.11" else 1)' \
      || die "bittensor==11.3.11 was not installed correctly"
  else
    printf '+ python -m pip install -r requirements-subnet.txt\n'
  fi

  if [[ -f "${ROOT_DIR}/scripts/generate_test_assets.py" ]]; then
    run python "${ROOT_DIR}/scripts/generate_test_assets.py"
  elif [[ "${DRY_RUN}" -eq 0 ]]; then
    die "missing scripts/generate_test_assets.py (required to build CC0 test rigs)"
  else
    warn "scripts/generate_test_assets.py not present yet; dry run continues"
  fi

  if find "${ROOT_DIR}/tests" -name 'test_*.py' -print -quit 2>/dev/null | grep -q .; then
    run python -m unittest discover -s "${ROOT_DIR}/tests" -p "test_*.py"
  elif [[ "${DRY_RUN}" -eq 0 ]]; then
    warn "no tests/test_*.py yet; skipping unit tests"
  else
    printf '+ python -m unittest discover -s tests -p test_*.py  # once tests land\n'
  fi

  if [[ "${DRY_RUN}" -eq 0 ]]; then
    mkdir -p "${LOG_DIR}"
    printf '\nsetup complete. Next: %s wallets\n' "$0"
  fi
}

step_wallets() {
  info "wallets: owner, validator, miner (three distinct coldkeys)"
  activate_venv

  local password_flag=()
  if [[ "${NO_PASSWORD}" -eq 1 ]]; then
    password_flag=(--no-password)
  fi

  for wallet in owner validator miner; do
    if [[ -f "${HOME}/.bittensor/wallets/${wallet}/coldkeypub.txt" ]]; then
      printf 'skip: wallet %s already exists\n' "${wallet}"
    else
      run btcli wallet create --wallet "${wallet}" --wallet-hotkey default \
        ${password_flag[@]+"${password_flag[@]}"} -n test
    fi
  done

  info "SS58 addresses for the Taoswap faucet"
  for wallet in owner validator miner; do
    printf '\n-- %s --\n' "${wallet}"
    run btcli wallet show --wallet "${wallet}" --offline -n test
  done

  cat <<'EOF'

Faucet: https://taoswap.org  (manual Cloudflare Turnstile; 1 tTAO per claim)
Fund the owner coldkey first: subnet registration costs 1 tTAO and is
non-refundable. Burned neuron registration starts at 0.0005 tTAO.
EOF
}

quote_subnet_cost() {
  run btcli query subnet-registration-cost --json -n test \
    || warn "cost read failed; documented Testnet quote is ${TESTNET_COST_RAO} rao (1 tTAO)"
}

register_subnet_tx() {
  local yes_flag=()
  [[ "${ASSUME_YES}" -eq 1 ]] && yes_flag=(--yes)
  run btcli tx register-subnet --wallet owner ${yes_flag[@]+"${yes_flag[@]}"} -n test
}

start_call_tx() {
  local yes_flag=()
  [[ "${ASSUME_YES}" -eq 1 ]] && yes_flag=(--yes)
  run btcli tx start-call --netuid "${NETUID}" --wallet owner ${yes_flag[@]+"${yes_flag[@]}"} -n test
}

step_register_subnet() {
  info "register-subnet: quote, confirm, execute, start-call"
  activate_venv

  quote_subnet_cost
  run btcli wallet show --wallet owner --offline -n test

  if [[ "${DRY_RUN}" -eq 1 ]]; then
    printf '+ btcli tx register-subnet --dry-run --wallet owner -n test\n'
    printf '+ btcli tx register-subnet --wallet owner -n test\n'
    if [[ -n "${NETUID}" ]]; then
      printf '+ btcli tx start-call --netuid %s --wallet owner -n test\n' "${NETUID}"
    else
      printf '+ btcli tx start-call --netuid <N> --wallet owner -n test\n'
    fi
    return 0
  fi

  btcli tx register-subnet --dry-run --wallet owner -n test

  printf '\nAbout to register a subnet on Testnet. Cost: 1 tTAO, non-refundable.\n'
  if [[ "${ASSUME_YES}" -eq 0 ]]; then
    read -r -p 'Type REGISTER to continue: ' answer
    [[ "${answer}" == "REGISTER" ]] || die "aborted; no subnet registered"
  fi

  register_subnet_tx
  warn "record the NetUID printed above; it is required for the remaining steps"

  if [[ -n "${NETUID}" ]]; then
    if [[ "${START_DELAY_SECONDS}" -gt 0 ]]; then
      printf 'sleeping %s seconds before start-call...\n' "${START_DELAY_SECONDS}"
      sleep "${START_DELAY_SECONDS}"
    fi
    start_call_tx
    printf 'start-call submitted: emissions activate on this subnet.\n'
  else
    warn "no --netuid given; run: btcli tx start-call --netuid <N> --wallet owner -n test"
  fi
}

quote_neuron_burn() {
  run btcli query burn --netuid "${NETUID}" --json -n test \
    || warn "burn read failed; burned-register starts at 0.0005 tTAO"
}

register_neuron() {
  local wallet="$1"
  local yes_flag=()
  [[ "${ASSUME_YES}" -eq 1 ]] && yes_flag=(--yes)
  run btcli tx burned-register --netuid "${NETUID}" --wallet "${wallet}" \
    ${yes_flag[@]+"${yes_flag[@]}"} -n test
}

step_register_neurons() {
  info "register-neurons: burned-register miner + validator"
  activate_venv
  require_netuid

  quote_neuron_burn
  register_neuron miner
  register_neuron validator

  cat <<EOF

Miner endpoint: ${PUBLIC_IP:-<set PUBLIC_IP when launching run_miner.sh>}:${AXON_PORT}
REMINDER: open TCP ${AXON_PORT} for the miner in the cloud firewall AND ufw:
  sudo ufw allow ${AXON_PORT}/tcp
Never mine with the owner hotkey: owner-hotkey mining emissions are burned.
EOF
}

step_verify() {
  info "verify: metagraph + overview snapshot"
  activate_venv
  require_netuid
  mkdir -p "${LOG_DIR}"

  local snapshot="${LOG_DIR}/metagraph_netuid_${NETUID}.json"
  run btcli query metagraph --netuid "${NETUID}" -n test
  run btcli overview --netuid "${NETUID}" -n test

  if [[ "${DRY_RUN}" -eq 0 ]]; then
    btcli query metagraph --netuid "${NETUID}" --json -n test > "${snapshot}"
    printf 'snapshot: %s\n' "${snapshot}"
  fi
}

run_step() {
  case "$1" in
    setup)            step_setup ;;
    wallets)          step_wallets ;;
    register-subnet)  step_register_subnet ;;
    register-neurons) step_register_neurons ;;
    verify)           step_verify ;;
    *) die "unknown step: $1 (expected setup|wallets|register-subnet|register-neurons|verify)" ;;
  esac
}

# --------------------------------------------------------------------- CLI

while [[ $# -gt 0 ]]; do
  case "$1" in
    setup|wallets|register-subnet|register-neurons|verify)
      STEPS+=("$1"); shift ;;
    --all)
      STEPS=(setup wallets register-subnet register-neurons verify); shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    --yes) ASSUME_YES=1; shift ;;
    --no-password) NO_PASSWORD=1; shift ;;
    --netuid) NETUID="${2:?--netuid needs a value}"; shift 2 ;;
    --netuid=*) NETUID="${1#*=}"; shift ;;
    --public-ip) PUBLIC_IP="${2:?--public-ip needs a value}"; shift 2 ;;
    --public-ip=*) PUBLIC_IP="${1#*=}"; shift ;;
    --axon-port) AXON_PORT="${2:?--axon-port needs a value}"; shift 2 ;;
    --axon-port=*) AXON_PORT="${1#*=}"; shift ;;
    --start-delay) START_DELAY_SECONDS="${2:?--start-delay needs a value}"; shift 2 ;;
    --start-delay=*) START_DELAY_SECONDS="${1#*=}"; shift ;;
    --endpoint)
      [[ "${2:-}" == "${TESTNET_ENDPOINT}" ]] || die "refusing non-test endpoint: ${2:-<empty>}"
      shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option: $1 (see --help)" ;;
  esac
done

[[ ${#STEPS[@]} -gt 0 ]] || { usage; exit 2; }

[[ "${AXON_PORT}" =~ ^[0-9]+$ ]] || die "--axon-port must be numeric"
[[ "${START_DELAY_SECONDS}" =~ ^[0-9]+$ ]] || die "--start-delay must be a non-negative integer"

export BT_NETWORK="test"
export BT_CHAIN_ENDPOINT="${TESTNET_ENDPOINT}"
printf 'AnimaRig Testnet | network=test | endpoint=%s | dry_run=%s\n' "${TESTNET_ENDPOINT}" "${DRY_RUN}"

for step in "${STEPS[@]}"; do
  run_step "${step}"
done

printf '\nAll requested steps completed.\n'
