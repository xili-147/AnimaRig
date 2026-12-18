# AnimaRig（灵骨子网）

**2026 Bittensor Global Hackathon · HackQuest · Track 1: Build a Subnet（$11,000）· Solo Builder · Live Testnet `NetUID 736`**

AnimaRig 让游戏工作室和 VTuber 按可复算的标准采购**可驱动 3D 角色**。技术美术、MMD 改模师和 AI 3D 创作者按交付质量获得奖励。工作室可购买附审计报告的角色包，也可通过 **Continuous Rig Audit API** 验收已有资产。

[官网](https://xili-147.github.io/AnimaRig/) · [🎬 真 3D 实录视频（审计台 + 6 幕展厅）](https://xili-147.github.io/AnimaRig/#reel) · [交互路演](https://xili-147.github.io/AnimaRig/pitch/slides.html) · [10 页 PDF](pitch/AnimaRig_Pitch_Deck.pdf) · [审计控制台](https://xili-147.github.io/AnimaRig/demo/index.html) · [角色展厅](https://xili-147.github.io/AnimaRig/showcase/index.html) · [白皮书](docs/WHITEPAPER.md) · [HackQuest 提交手册](docs/HACKQUEST_SUBMISSION.md) · [测试网部署指南](docs/TESTNET_DEPLOY_GUIDE.md)

> [!IMPORTANT]
> **⛓️ Live Bittensor Testnet Deployment · `NetUID 736`（`AnimaRig`，已激活并持续提交真实权重）**
> - **链上验证命令**：`btcli query metagraph --netuid 736 -n test --json`
> - **实跑角色（5 UIDs）**：`UID 0` Owner/Validator（`validator_permit=True`）· `UID 1` Staked Validator · `UID 2` Honest Miner (`http://152.175.246.208:8091/health`, `honest_rig.glb` → `PASS`, weight `1.0`) · `UID 3` Clipping Miner (`http://152.175.246.208:8092/health`, `clipping_lazy.glb` → `FAIL_L2`, weight `0.0`) · `UID 4` Late Plagiarist (`http://152.175.246.208:8093/health`, `plagiarist_clone.glb` → `FAIL_L1`, weight `0.0`)
> - **核心链上块哈希**：
>   - `RegisterSubnet (NetUID 736)`: `0xcf2b7f56dad1b6d6c8ab870dd6e374b895c9c5edb51bd17f5c238828353c8363`
>   - `StartCall`: `0x38f20a54ed618b781dcf712af8cea4a7e40fa1f4455abd852c4ad40af0d5b458`
>   - `SetSubnetIdentity (AnimaRig)`: `0x8f8c1258fe88ddcd873146f32c96f2384816e86e822f6247d6ea2b6e836cb81e`
>   - `ServeAxon (UIDs 2/3/4)`: `0x366ee2a1887b544134ae01a2d5d566848a8ecf1b47566b74c3b0926b9b6f49d2`
>   - `SetWeights ([1.0, 0.0, 0.0])`: `0xde893cede0319f8aa5505dad30f18353b3640c9bcd6614b24f2aba4f697c8cee`（v11 自动 drand timelock commit-reveal）

## 三态诚实矩阵 · 3-State Honesty Matrix

评委看代码和链上回执，不看形容词。下表把每一项能力清晰划清边界，**不把仿真或路线图冒充为已上线功能**。

| 能力 | ① Implemented & Tested Today（本机 + Linux 实测） | ② Live on Bittensor Testnet（`NetUID 736`, v11） | ③ Phase 2 Roadmap |
|---|---|---|---|
| **静态 GLB 审计** | ✅ 真实 Python 解析器对**真实 `.glb`** 跑 L0/L1/L2 静态审计：GLB 2.0 容器与 buffer 闭合、身高包络、三角面 / 顶点 / 材质 / 骨骼 / 形态键统计、VRAM 估算、L2 几何代理（`static_geometry_proxy`）。三件 Unity 改模样本（Eku 361 骨 / 165,349 tri、Nemesis 374 骨 / 101,320 tri、Chocolat 419 骨 / 124,832 tri）全部精确复现；`python -m subnet.cli demo-e2e` 实测 `PASS / FAIL_L2 / FAIL_L1`。 | ✅ 同一 `AuditEngine` 运行于香港 Ubuntu 24.04 云主机验证者节点，实时接收 `btauth/1` 签名后的 `.glb` 字节流复算并打分。 | 无头 Unity 4 段动作（Idle / Sprint & Jump / 360° Spin / Stylized Dance）的真实穿模体积率 `ρ_clip`、关节扭转 `θ_twist`、孤点率 `u_orphan` 实测，替换静态代理。 |
| **Bittensor v11 网络层** | ✅ `btauth/1` SR25519 原始字节签名/验签、FastAPI 矿工 `POST /audit`、httpx 验证者 fan-out、三档任务包络（`mobile_vrm` / `pc_high` / `vtuber_demo`）、归一化权重向量与 `WeightSnapshot`。**75 项子网与审计测试 + 27 项仿真测试（共 102 项）在 Windows 与 Ubuntu Linux 双平台全绿**。 | ✅ **`NetUID 736` 已上线激活**：`bittensor==11.3.11` 完成 `RegisterSubnet`、`StartCall`、`SetSubnetIdentity`、5 UID 注册、3 个 24/7 公网矿工 `ServeAxon`（`152.175.246.208:8091–8093`）、常驻验证者持续调用 `bt.SetWeights`。 | 多验证者异构评分聚合、跨窗口权重刷新、主网抗女巫质押门槛校准。 |
| **链上经济机制** | ✅ 20 个模拟 Epoch、`seed = 42`，**27/27 机制仿真测试**、**29/29 不变量**；8 α 保证金、`m^-1.5` 簇折分、`β = 2.5` 幂律、15% 蜜罐、`A_v < 0.90` 权重归零均已复算（[报告](sim/SIMULATION_REPORT.md)）。 | ✅ `NetUID 736` 实测 `Tempo = 360`、`CommitRevealWeightsEnabled = True`、`RevealPeriodEpochs = 1`，验证者已提交权重 `[1.0, 0.0, 0.0]`（由 drand 滞后 1 Epoch ≈ 72 分钟自动揭示）。 | 真实矿工 / 验证者对抗演练（Rig-Off ≥30 人）、付费试点与主网迁移。 |
| **动态物理与语义评分** | ⚠️ 当前 L2 为静态几何/蒙皮代理（`L2Report.l2_mode = "static_geometry_proxy"`），绝不冒充无头 Unity 动画结果。 | ✅ 链上权重仅基于真实可复算的 L0/L1/L2 静态实测结果生成，确保机制与原型 100% 一致。 | 无头 Unity 执行、八视角语义模型、双盲 Elo 与蜜罐真实投票。 |
| **资产可复现性** | ✅ 4 只 CC0 程序化测试 rig（`subnet/test_assets/*.glb`，共 380 KB）随库公开；商业 BOOTH `.glb` 严守授权不随库分发。 | ✅ 3 个公网矿工实时提供 CC0 测试 rig，任何评委可直接 `curl http://152.175.246.208:8091/health` 核验。 | 白名单基模库、授权谱系与净增量评分。 |

> 一句话：**今天已经在线实跑的是“活体 Testnet `NetUID 736` + 3 个公网 `btauth/1` FastAPI 矿工 + 真 `.glb` L0–L2 审计引擎 + 真实链上 `SetWeights`”；无头 Unity 4 段动画压测诚实归入 Phase 2。**

## 既有项目披露 · Pre-Existing Project Disclosure

按 HackQuest 规则（Pre-Existing Projects / Previously Awarded Projects 必须清晰披露并证明实质性新开发），AnimaRig 的**设计提案与离线原型**（机制白皮书、20 轮确定性仿真、WebGL 3D 展厅与 10 页路演 deck，当时 **0 行 Bittensor 代码、0 个测试网节点**）曾于 **2026-12-13** 参与 **Bittensor & Federation Shenzhen Ideathon** 并获得优胜奖。

**Global Hackathon 期间新增的实质性工程开发（自 commit `065e418` 起全部可公开查证，评委重点评估此部分）**：

| 新增项 | 位置 / 证据 | 可核验方式 |
|---|---|---|
| **活体 Bittensor Testnet `NetUID 736` 全链路部署** | 5 UIDs + 3 个 24/7 公网矿工（`152.175.246.208:8091–8093`）+ 常驻验证者 + 链上 `SetWeights` | `btcli query metagraph --netuid 736 -n test --json`；`curl http://152.175.246.208:8091/health` |
| Bittensor v11 `btauth/1` 子网网络层：FastAPI 矿工 `POST /audit` + httpx 验证者 fan-out + `ServeAxon` / `SetWeights` | `subnet/protocol_v11.py`、`subnet/miner.py`、`subnet/validator.py`、`neurons/` | `python -m subnet.cli demo-e2e`；实时 `btauth/1` SR25519 验签 |
| 真实纯 Python `.glb` L0/L1/L2 静态审计引擎（容器闭合、包络、骨骼、权重孤点、静穿模代理、三模态指纹与晚到/女巫识别） | `subnet/audit/`、`tests/test_audit_engine.py` | `python -m unittest discover -s tests -v`（**75 项新测试全绿**） |
| 4 只可再分发的 CC0 程序化测试 rig（诚实 / 穿模 / 抄袭 / 破损，共 380 KB） | `scripts/generate_test_assets.py`、`subnet/test_assets/` | 零商业模型依赖，评委克隆即可一键复现全套测试 |
| Ubuntu 24.04 测试网部署脚本、MIT 开源协议与 v11 文档升级 | `scripts/deploy_testnet.sh`、`docs/TESTNET_DEPLOY_GUIDE.md`、`LICENSE` | 已在 Ubuntu 24.04 + Python 3.12 + `bittensor==11.3.11` 实机跑通 |

## 快速开始 · Quick Start（≤10 条命令）

**A. 5 秒本地 E2E（Windows / macOS / Linux，仅需 Python 3.10+）**

```bash
python -m subnet.cli demo-e2e                    # 1. 3 个 HTTP 矿工 → 签名 POST /audit → 审计 → 归一化权重
python -m subnet.cli audit subnet/test_assets/honest_rig.glb --json  # 2. 对任意本地 .glb 跑 L0/L1/L2
python -m unittest discover -s sim -v            # 3. 27 项机制仿真测试（seed = 42）
python -m unittest discover -s tests -v          # 4. 75 项子网 / 审计 / 协议 E2E 测试
```

实测（2026-12-18，Windows Python 3.15 & Ubuntu 24.04 Python 3.12 + `bittensor==11.3.11` 双平台全绿）：诚实矿工 `PASS / weight 1.0`、穿模矿工 `FAIL_L2`、晚到抄袭者 `FAIL_L1`，权重和 = `1.00000000`。

**B. 验证已上线的 Testnet `NetUID 736` 或自行复现部署（Ubuntu 24.04，`bittensor==11.3.11`）**

```bash
curl -s http://152.175.246.208:8091/health       # 5. 直连验证 NetUID 736 诚实矿工在线（8092/8093 同理）
btcli query metagraph --netuid 736 -n test --json # 6. 链上直读 AnimaRig Metagraph（5 UIDs + 3 Axons）
git clone https://github.com/xili-147/AnimaRig.git && cd AnimaRig  # 7. 克隆仓库
./scripts/deploy_testnet.sh setup                # 8. venv + bittensor==11.3.11 + CC0 rig + 102 项测试
./scripts/deploy_testnet.sh wallets              # 9. 创建 owner / validator / miner 测试网钱包
./scripts/deploy_testnet.sh register-subnet      # 10. 若需自建副本网，创建并激活新 NetUID
```

后续 `start-call`、`burned-register`、`serve-axon`、`set-weights` 与读回，按 **[docs/TESTNET_DEPLOY_GUIDE.md](docs/TESTNET_DEPLOY_GUIDE.md)** Step 7–10 执行。

## 为什么是 Bittensor v11（不是 v10 模板）

`opentensor/bittensor-subnet-template` 已归档，`Synapse` / `Axon` / `Dendrite` 在 Bittensor 11 中**已被移除**。AnimaRig 直接对齐 v11 原语：

- **身份与传输** · `bt.http_auth.sign` / `bt.http_auth.verify`，`btauth/1` 对**收到的原始 HTTP body bytes** 做哈希与签名；矿工是自建 FastAPI，验证者是 httpx 客户端，不再依赖 `Synapse` schema。
- **发现** · 验证者读 `metagraph` 的 `axon` 字段（`"ip:port"`）定位矿工，准入按已验证 hotkey + `validator_permit` / stake 阈值。
- **端点公布** · 矿工用 `bt.ServeAxon` 写入链上 `ip:port`。
- **权重** · `bt.SetWeights`；v11 新子网默认 `CommitRevealWeightsEnabled = True`、`Tempo = 360`、`RevealPeriodEpochs = 1`，由 drand 自动 timelock 揭示，**没有手动 reveal 交易**。
- **注册** · testnet `StakeThreshold = 0`，矿工/验证者用 `burned-register` 自助注册，**不需要官方手动分配 UID**。

### 架构 · Bittensor v11（`btauth/1` Signed HTTP）

```mermaid
flowchart TD
    Bounty["任务规格与 3–7 天悬赏<br/>mobile_vrm / pc_high / vtuber_demo"] --> Commit["矿工提交密封哈希并锁定 8 α"]
    Commit --> Reveal["提交截止后统一揭示"]
    Reveal --> Screen["L0–L1 CPU 预筛<br/>GLB 容器 / 包络 / 承诺 / 查重"]
    Screen -->|"失败"| Burn["销毁保证金"]
    Screen -->|"通过"| L2["L2 静态几何审计<br/>static_geometry_proxy<br/>（Phase 2：无头 Unity 4 段动作）"]
    L2 -->|"失败"| Burn
    L2 -->|"通过"| Elo["L3 八视角语义 + L4 双盲 Elo 与蜜罐"]
    Elo --> Weights["验证者归一化 UID 权重<br/>bt.SetWeights（drand timelock CR）"]
    Weights --> Yuma["Yuma Consensus 每个 Epoch 结算<br/>Tempo = 360 ≈ 72 min，滞后 1 Epoch 揭示"]
    Elo --> Delivery["买家取得角色包与审计报告"]
    subgraph Net["Bittensor v11 网络层"]
        Val["httpx Validator"] -->|"POST /audit + btauth/1 headers"| Miner["FastAPI Miner"]
        Miner -->|"signed JSON response"| Val
        Val -->|"metagraph axon discovery"| Meta["Subtensor metagraph"]
        Miner -->|"bt.ServeAxon ip:port"| Meta
        Val -->|"bt.SetWeights"| Meta
    end
    Screen -.-> Val
    Meta -.-> Val
```

## 矿工用几天做角色，链上如何按小时发奖？

1. **异步制作。** 矿工在 **3–7 天悬赏窗口**内提交带随机盐的密封哈希，逐件锁定 **8 α** 保证金。提交期结束后统一开放揭示。
2. **关窗审计。** 揭示截止后，验证者按冻结配置确定性复算技术指标，结合双盲投票记录计算分数，发布归一化的矿工 UID 权重向量上链。
3. **连续结算。** 验证者按链上规则刷新权重，Yuma Consensus 在每个 **Epoch（`Tempo = 360` 区块，约 72 分钟）**按最近有效权重分配发射，直至下一窗口的新权重生效。

- **任务规格** · 三档包络已固化在 `subnet/config.py`：`mobile_vrm`（1.45–1.85 m、≤35,000 tri、≤8 DrawCall、≤32 MB，55 骨 / 50 Humanoid / 11 表情）、`pc_high`（1.00–2.10 m、≤200,000 tri、≤32 DrawCall、≤64 MB，兼容 Eku / Chocolat / Nemesis）、`vtuber_demo`（1.00–2.10 m、≤65,000 tri、≤12 DrawCall、≤32 MB，10 骨 / 8 Humanoid / 4 表情）。
- **反 DoS** · L0 格式预检和 L1 承诺核验、指纹查重只用 CPU。无效提交在启动昂贵审计前即被拒收并销毁保证金。通过预筛后仍须满足 `ρ_clip ≤ 2.5%`、`θ_twist ≤ 15°`、`u_orphan ≤ 0.5%` 等要求。
- **制作方法不限** · 欢迎 AI 生成基模。进入 L2 的无绑定裸网格会因无法驱动而失败，损失 **8 α**。任何通过 L0–L4 审计的流程都按得分完整参与发射，无 AI 来源折扣。
- **如何排名** · 技术、语义、审美按 `45% / 25% / 30%` 加权。L4 计划用 `15%` 隐藏蜜罐校准双盲 Elo。每个近重复簇成员先按 `m^-1.5` 折分，再以 `β = 2.5` 做幂律归一化。[评分细则与实验假设](docs/WHITEPAPER.md#55-l4-双盲-elo-与蜜罐校准)

## Unity 样本与实测范围

| [Eku](pitch/previews/eku.png) | [Nemesis](pitch/previews/nemesis.png) | [Chocolat](pitch/previews/chocolat.png) |
|:---:|:---:|:---:|
| <img src="pitch/previews/eku-thumb.png" alt="Eku 角色预览" width="180"> | <img src="pitch/previews/nemesis-thumb.png" alt="Nemesis 角色预览" width="180"> | <img src="pitch/previews/chocolat-thumb.png" alt="Chocolat 角色预览" width="180"> |

| 角色 | 身高（m） | GLB 骨骼 | Humanoid 映射 | 三角面 | 命名形态键 | 预算档 |
|---|---:|---:|---:|---:|---:|---|
| Eku | 1.391 | 361 | 53 | 165,349 | 24 | `pc_high` |
| Nemesis | 1.135 | 374 | 51 | 101,320 | 0 | `pc_high` |
| Chocolat | 1.214 | 419 | 51 | 124,832 | 225 | `pc_high` |

[GLB 审计台账](showcase/models/avatar_audit.json)合计 **1,154 根骨骼**。三件样本的三角面数均超出 `mobile_vrm` 档，按 `pc_high` 包络审计。命名形态键采用 `blendshape_count`，例如 Eku 有 24 个命名形态，按网格累计有 48 个 morph target。骨骼总数、材质数和形态键数无法单独证明 Humanoid 覆盖率、运行时 DrawCall 或表情合规。

公开版提供渲染预览和台账，第三方商业 GLB 未随仓库发布。[控制台](demo/index.html)支持导入自有 `.glb` / `.vrm`，预设判例用于讲解机制。[Tau-HQ](assets/tau_hq_hero.png) 为 2D 概念参考。

## 20 轮确定性机制仿真

`seed = 42` · **27/27 机制仿真测试** · **30 项子网 E2E 测试**（1 项因平台跳过）· **29/29 不变量**。每个模拟 Epoch 假设发射 **1,000 α**，按 **41% / 41% / 18%** 分为矿工 410 α、验证者 410 α、所有者 180 α（拟用于金库）。实际发射由链上参数决定。

| 原型 | 累计净收益（α） | ROI | 结果 |
|---|---:|---:|---|
| `M1_EliteCraft` | **+1,884.79** | **+336.57%** | AI 辅助精英生产 |
| `M2_EliteUnity` | **+1,797.00** | **+320.89%** | Unity 技术美术 |
| `M5_ClippingLazy` | -280.00 | -233.33% | L2 穿模失败 |
| `M6_Plagiarist` | -1,440.00 | -1,800.00% | `s_pub > 0.85`，罚 30% 应用层质押并没收保证金 |
| `M7_SybilFarm`（5 UID） | -987.77 | -164.63% | 同质量簇的权重分子按 `m^-2.75` 收缩 |
| `M8_FrontRunner` | -260.00 | -260.00% | 承诺开封失败 |
| `V5_LazyRandom` | -688.84 | -156.55% | 蜜罐准确率 `< 0.90`，20 轮权重归零 |

ROI 为净收益除以记账运营成本。`M9 + V6` 的共谋相对诚实配对**少赚 1,096.65 α**（首轮差额外推 20 轮），两者累计净收益均为正。[女巫 k=1–10 扫描](docs/WHITEPAPER.md#65-可复现机制仿真)的单轮净收益由 `k=1` 的 **+35.56 α** 降至 `k=2` 的 **−20.45 α**、`k=5` 的 **−69.39 α** 和 `k=10` 的 **−139.91 α**。

[评分函数](sim/mechanism_sim.py) · [运行器](sim/run_simulation.py) · [单元测试](sim/test_mechanism.py) · [结果 JSON](sim/sim_results.json) · [生成报告](sim/SIMULATION_REPORT.md)

```bash
python -m unittest discover -s sim -p "test_*.py"
python sim/run_simulation.py
```

在仓库根目录运行。第二条命令重新生成结果 JSON 和报告。模拟轮次每轮重评分，生产方案在两个悬赏窗口之间沿用最近有效权重。

## 6 个月孵化路线图

| 时间 | 验收目标 |
|---|---|
| 第 0–1 月 | **已在窗口内完成**：v11 `btauth/1` 网络层、真实 Python GLB L0/L1/L2 静态审计、CC0 测试 rig、Linux 部署脚本、MIT 许可证；测试网 NetUID（`<PENDING_DEPLOYMENT>`）与矿工/验证者闭环。 |
| 第 1–2 月 | 无头 Unity 4 段动作 L2 动态物理 MVP、Tau-HQ 参考管线和 Unity Exporter CLI。 |
| 第 3–4 月 | 经 Federation 亚太社区招募 ≥30 名矿工参加测试网 Rig-Off，验证承诺开封、蜜罐 Elo、保证金和权重连续结算。 |
| 第 5–6 月 | 争取 ≥3 家独立游戏或 VTuber 工作室付费试点，达标后推进主网和持续审模 API。 |

> [!NOTE]
> **🎬 真实 Unity 3D 双机位实录视频 · 个人改模与版权合规声明**：
> - **① 3D 审计控制台实录（38s, 2.8 MB）**：[官网在线播放](https://xili-147.github.io/AnimaRig/#reel) ｜ [直链 MP4 (`assets/demo_3d_reel.mp4`)](https://xili-147.github.io/AnimaRig/assets/demo_3d_reel.mp4) — Eku / Chocolat / Nemesis 360° 实时旋转、X-Ray 骨骼透视、L0–L4 红绿审计切换。
> - **② 6 幕 3D 艺术展厅实录（36s, 4.1 MB）**：[官网在线播放](https://xili-147.github.io/AnimaRig/#reel) ｜ [直链 MP4 (`assets/showcase_3d_reel.mp4`)](https://xili-147.github.io/AnimaRig/assets/showcase_3d_reel.mp4) — Act 01–03b 怼脸表情特写、逐骨透视、轮盘切换角色、自由拖拽正背面全景。
> - **个人改模与版权说明**：上述三只角色（Eku 361 骨 / Chocolat 419 骨 / Nemesis 374 骨）均由**本人自购正版 BOOTH 商业素体与服饰素材，并在 Unity 内亲自完成二次改模、骨骼权重修整、物理防穿模与材质调优**。因 BOOTH 原素材商业授权条款严格禁止二次公开分发原始 `.glb` 文件，本公开仓库与网页版仅托管实测台账 `avatar_audit.json`、预览图及上述本机实录视频；评委亦可在[在线审计控制台](https://xili-147.github.io/AnimaRig/demo/index.html)拖入任意本地 `.glb / .vrm` 文件实时验模。
