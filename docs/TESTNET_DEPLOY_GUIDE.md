# AnimaRig Testnet Deployment Guide

> **Bittensor v11 · `bittensor==11.3.11` · Ubuntu 22.04 / 24.04 x86_64 · Python 3.12**
> Endpoint: `wss://test.finney.opentensor.ai:443` · Network label: `test`

AnimaRig is a Bittensor subnet for verified, game-ready 3D character rigs. This
runbook takes a fresh Ubuntu cloud VM to a live Testnet NetUID with one miner,
one validator, and commit-reveal weights.

**Never run this on Mainnet.** Subnet registration on Mainnet cost roughly
181.64 TAO at verification time; Testnet registration costs 1 tTAO.

---

## 1. VM and network

| Item | Recommendation |
|---|---|
| OS | Ubuntu 22.04 or 24.04, x86_64 |
| CPU / RAM | 2 vCPU / 4 GB RAM (miner and validator side by side) |
| Disk | 20 GB |
| Inbound | TCP **8091** for the miner axon (open in the cloud firewall **and** `ufw`) |
| Python | 3.12 preferred; anything `>=3.10,<3.15` works |
| Browser | Needed once for the Taoswap faucet (Cloudflare Turnstile) |

Why Linux: `bittensor==11.3.11` depends on `bittensor-core`, which publishes
Linux and macOS wheels only. Native Windows cannot run the on-chain neurons.
Windows can still run the zero-cost local demo and unit tests.

```bash
sudo apt update && sudo apt install -y python3.12 python3.12-venv git curl ufw
sudo ufw allow 8091/tcp
```

## 2. Ten commands to a live Testnet subnet

Run from the repository root. Replace `VM_IP` with the VM's public address.

```bash
# 1  Clone and enter the repository
git clone https://github.com/xili-147/AnimaRig.git && cd AnimaRig

# 2  Create .venv, install bittensor==11.3.11, build CC0 test rigs, run smoke tests
./scripts/deploy_testnet.sh setup

# 3  Create three distinct wallets: owner, validator, miner
./scripts/deploy_testnet.sh wallets

# 4  Fund the owner coldkey at https://taoswap.org (manual Turnstile; 1 tTAO)
echo "step 4 is a browser step; fund owner, validator, and miner coldkeys"

# 5  Quote the subnet cost (expect 1 tTAO = 1_000_000_000 rao)
btcli query subnet-registration-cost -n test --json

# 6  Register the subnet; record the printed NetUID
btcli tx register-subnet --wallet owner -n test

# 7  Activate emissions immediately (StartCallDelay = 0 on Testnet)
btcli tx start-call --netuid <N> --wallet owner -n test

# 8  Register the miner and validator neurons (coldkeys already funded in step 4)
./scripts/deploy_testnet.sh register-neurons --netuid <N>

# 9  Launch the miner; it publishes its own axon from PUBLIC_IP
NETUID=<N> PUBLIC_IP=VM_IP ./scripts/run_miner.sh

# 10 Launch the validator; weights are submitted by the loop
NETUID=<N> ./scripts/run_validator.sh
```

Verify at any time:

```bash
./scripts/deploy_testnet.sh verify --netuid <N>
```

That writes `logs/metagraph_netuid_<N>.json` and prints the metagraph and
`btcli overview` tables.

> **中文提示**：第 3 步会生成 3 个独立冷钱包；**绝不要用 owner 热键挖矿**，
> owner 热键的矿工发射会被销毁。第 5 步的 1 tTAO 注册费进入新子网池且不退还。

## 3. Local zero-cost dry run (no tTAO, no VM)

Anyone can reproduce the end-to-end flow in about five seconds on Windows,
macOS, or Linux:

```bash
python -m subnet.cli demo-e2e
```

The demo runs the local mock chain: commit-reveal submission, L0-L2 audit,
weight aggregation, and the final payout table. It needs no wallet, no
faucet, and no network. Unit tests are standard-library only:

```bash
python -m unittest discover -s sim -p "test_*.py"
```

> **中文提示**：`demo-e2e` 是纯本地 Mock 链演示，用于评委 5 秒复现；它不会
> 连接 Testnet，也不消耗 tTAO。

## 4. What v11 changes (and what trips people up)

### 4.1 One package, not three

`bittensor==11.3.11` ships the SDK, `btcli`, and the wallet together. Do **not**
install legacy `bittensor-cli` or `bittensor-wallet`; mixing them produces
conflicting entry points and old command syntax.

### 4.2 Endpoint and network pinning

Use `wss://test.finney.opentensor.ai:443`. Port `9944` is blocked on some
networks; the TLS WebSocket on `:443` is reliable. Every script exports
`BT_NETWORK=test` and every `btcli` call passes `-n test`. `btcli` defaults to
`finney`, so an unpinned command is a Mainnet command.

### 4.3 Current Testnet parameters (verified 2026-12-14)

| Parameter | Value | Consequence |
|---|---|---|
| Subnet registration | **1 tTAO** (`1,000,000,000` rao) | Locked into the new subnet pool, non-refundable |
| Miner `burned-register` | starts at **0.0005 tTAO** | Floating price; quote before registering |
| `StartCallDelay` | **0** | Call `start-call` immediately after registration |
| Default `Tempo` | **360 blocks** (~72 min) | One epoch is roughly 72 minutes |
| `CommitRevealWeightsEnabled` | **True** | `set-weights` auto-commits with a drand timelock |

### 4.4 Commit-reveal: no manual reveal

v11 `btcli tx set-weights` inspects the subnet and automatically chooses a
plaintext `set_weights` or a timelock-encrypted commit. With
`CommitRevealWeightsEnabled = True`, the chain reveals the commit at the drand
round; you never call `weights reveal`. **Weights become visible on the
metagraph one epoch (~72 minutes) later.** This is normal, not a failure.

```bash
# The launcher does this inside the validator loop; the manual equivalent is:
btcli tx set-weights --netuid <N> --uids 1,2 --weights 0.7,0.3 \
  --wallet validator --wallet-hotkey default -n test
```

### 4.5 HTTP auth is `btauth/1`

Validator-to-miner audit requests use `btauth/1` signed headers over the
miner's FastAPI endpoint. There is no legacy `Synapse` or `Axon` object in this
design: `python -m neurons.miner` serves HTTP and publishes `ServeAxon` on
startup; the manual equivalent is `btcli tx serve-axon`
publishes the public `ip:port` so validators can reach it.

### 4.6 Three wallets, always

| Wallet | Role | Signs |
|---|---|---|
| `owner` | Subnet owner | `tx register-subnet`, `tx start-call` |
| `validator` | Weight setter | `tx set-weights` |
| `miner` | Rig submitter | `tx serve-axon`, audit responses |

Mining from the owner hotkey burns the emissions. Keep the three coldkeys and
hotkeys separate; the scripts create all three automatically.

## 5. Faucet

Primary: **Taoswap** public Testnet faucet at <https://taoswap.org> (API:
`https://api.taoswap.org/testnet-faucet/`). It dispenses 1 tTAO per open claim
and is protected by Cloudflare Turnstile. **Complete the captcha manually in a
browser; never automate it.**

Backup: the Federation Hackathon Telegram group
<https://t.me/+duYu3Ym-dNIwMzFl>.

HackQuest's `/faucets` page does **not** support Bittensor (EVM/Solana/Sui/Near
only). Do not send testnet users there.

> **中文提示**：水龙头每次 1 tTAO，需要人工过 Turnstile。owner 冷钱包先领，
> 再分别给 validator / miner 冷钱包各领一次。

## 6. Operations

```bash
# Miner (foreground logs; neurons.miner publishes ServeAxon itself)
NETUID=<N> PUBLIC_IP=VM_IP ./scripts/run_miner.sh --foreground

# Validator (single round smoke test: add --once)
NETUID=<N> ./scripts/run_validator.sh --foreground

# Rehearse any step without touching the chain
./scripts/deploy_testnet.sh --all --dry-run --netuid <N>
```

Logs are timestamped under `logs/`. The miner publishes its axon **before**
starting the HTTP server. `--serve-axon` additionally rehearses the standalone
`btcli tx serve-axon`; skip it in normal operation to avoid a duplicate publish.

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| `bittensor-core` has no wheel | You are on Windows or an unsupported Python; use Ubuntu + Python 3.12 |
| `Unknown network 'mainnet'` | Use `test`; the endpoint is `wss://test.finney.opentensor.ai:443` |
| `RegistrationPriceLimitExceeded` | Re-quote `burn-cost`; the floating price moved |
| Weights missing from metagraph | Wait one epoch (~72 min); timelock commits reveal automatically |
| Validator cannot reach miner | Open TCP 8091, check `PUBLIC_IP`, re-run `serve-axon` |
| `start_call` fails immediately | Confirm NetUID and owner wallet; check `btcli subnets show <N>` for activation state |

---

MIT-licensed source and CC0 test fixtures; third-party BOOTH commercial model
binaries are not included. See `LICENSE`.
