# AnimaRig（灵骨子网）

**2026 Bittensor Global Hackathon · HackQuest · Track 1: Build a Subnet（$11,000）· Solo Builder**

AnimaRig 让游戏工作室和 VTuber 按可复算的标准采购**可驱动 3D 角色**。技术美术、MMD 改模师和 AI 3D 创作者按交付质量获得奖励。工作室可购买附审计报告的角色包，也可通过 **Continuous Rig Audit API** 验收已有资产。

[官网](https://xili-147.github.io/AnimaRig/) · [🎬 真 3D 实录视频（审计台 + 6 幕展厅）](https://xili-147.github.io/AnimaRig/#reel) · [交互路演](https://xili-147.github.io/AnimaRig/pitch/slides.html) · [10 页 PDF](pitch/AnimaRig_Pitch_Deck.pdf) · [审计控制台](https://xili-147.github.io/AnimaRig/demo/index.html) · [角色展厅](https://xili-147.github.io/AnimaRig/showcase/index.html) · [白皮书](docs/WHITEPAPER.md) · [HackQuest 提交手册](docs/HACKQUEST_SUBMISSION.md) · [双语提交摘要](docs/SUBMISSION_SUMMARY.md)

## 三态诚实矩阵 · 3-State Honesty Matrix

评委看代码，不看形容词。下表把每一项能力归入三态之一，**测试网状态以实际部署为准**，不把仿真或路线图写成“已上线”。

| 能力 | ① Implemented & Tested Today（本机实测） | ② Testnet Deployment Target（Bittensor v11） | ③ Phase 2 Roadmap |
|---|---|---|---|
| **静态 GLB 审计** | ✅ 真实 Python 解析器对**真实 `.glb`** 跑 L0/L1/L2 静态审计：GLB 2.0 容器与 buffer 闭合、身高包络、三角面 / 顶点 / 材质 / 骨骼 / 形态键统计、VRAM 估算、L2 几何代理（`static_geometry_proxy`）。三件 Unity 改模样本（Eku 361 骨 / 165,349 tri、Nemesis 374 骨 / 101,320 tri、Chocolat 419 骨 / 124,832 tri）全部跑通并写入[只读台账](showcase/models/avatar_audit.json)；`python -m subnet.cli demo-e2e` 三矿工本地闭环实测 `PASS / FAIL_L2 / FAIL_L1`。 | 同一解析器以 `AuditChallenge` / `MinerAssetResponse` 信封经 `btauth/1` 传输，在 Linux 验证者节点复算；`MAX_ASSET_BYTES = 50 MiB` 上限已在 `subnet/config.py` 固化。 | 无头 Unity 4 段动作（Idle / Sprint & Jump / 360° Spin / Stylized Dance）的真实穿模体积率 `ρ_clip`、关节扭转 `θ_twist`、孤点率 `u_orphan` 实测，替换静态代理。 |
| **Bittensor v11 网络层** | ✅ `btauth/1` 签名/验签请求-响应信封、FastAPI 矿工 `POST /audit`、httpx 验证者 fan-out、三档任务包络（`mobile_vrm` / `pc_high` / `vtuber_demo`）、归一化权重向量与 `WeightSnapshot` 全部实现；本地 E2E 可跑通“生成 CC0 测试资产 → 审计 → 打分 → 权重”。 | ⏳ 以 `bittensor==11.3.11` 在 Linux 上：`burned-register` 注册矿工/验证者 UID，`bt.ServeAxon` 公布 `ip:port`，`bt.SetWeights` 提交权重（v11 自动 drand timelock commit-reveal）。**NetUID: `<PENDING_DEPLOYMENT>`**。 | 多验证者异构评分聚合、跨窗口权重刷新、主网抗女巫质押门槛校准。 |
| **链上经济机制** | ✅ 20 个模拟 Epoch、`seed = 42`，**27/27 机制仿真测试**、**29/29 不变量**、**30 项子网 E2E 测试**；8 α 保证金、`m^-1.5` 簇折分、`β = 2.5` 幂律、15% 蜜罐、`A_v < 0.90` 权重归零均已用仿真复算（[报告](sim/SIMULATION_REPORT.md)）。 | ⏳ `Tempo = 360`、`RevealPeriodEpochs = 1`、`ImmunityPeriod = 5,000` 区块的时序在测试网核验；权重上链后由 Yuma Consensus 聚合，**天然滞后 1 个 Epoch（≈72 分钟）**。 | 真实矿工 / 验证者对抗演练（Rig-Off ≥30 人）、付费试点与主网迁移。 |
| **动态物理与语义评分** | ⚠️ 仅静态代理与预设语义输入；`L2Report.l2_mode` 明确标注 `static_geometry_proxy`，不冒充无头 Unity 结果。 | ⏳ 验证者 CPU 侧复算静态部分；语义与物理结果需与链下评审记录绑定。 | 无头 Unity 执行、八视角语义模型、双盲 Elo 与蜜罐真实投票。 |
| **资产可复现性** | ✅ CC0 / 程序化生成的测试 rig（`scripts/generate_test_assets.py`）可随仓库分发；BOOTH 商业 `.glb` 不随仓库发布，仅保留台账与预览。 | ⏳ 测试网矿工提交 CC0 资产，评委可一键复现同一审计路径。 | 白名单基模库、授权谱系与净增量评分。 |

> 一句话：**今天能跑的是“真实 `.glb` + 真实 Python 审计 + 真实签名信封 + 真实权重数学”；测试网 NetUID 与链上权重是部署目标，不是既有事实。**

## 既有项目披露 · Pre-Existing Project Disclosure

按 HackQuest 规则（Pre-Existing Projects 必须清晰披露），AnimaRig 的**设计材料**曾提交至 **2026-12-13 Bittensor & Federation Shenzhen Ideathon**：白皮书、20 轮确定性机制仿真、WebGL 3D 展厅与 10 页路演 deck。该 Ideathon 提交发生在本次 Global Hackathon 窗口（2026-11-27 起）之内，但本项目仍按“既有项目”标准主动披露。

**Global Hackathon 窗口内新增的实质开发**（评委只评估这部分）：

| 新增项 | 位置 | 可核验方式 |
|---|---|---|
| Bittensor v11 `btauth/1` 子网网络层：FastAPI 矿工 `POST /audit` + httpx 验证者 fan-out + Pydantic v2 信封 | `subnet/`、`neurons/` | `python -m subnet.cli demo-e2e`；`subnet/schemas.py` 的 `AuditChallenge` / `MinerAssetResponse` / `L0Report` / `L1Report` / `L2Report` / `WeightSnapshot` |
| 真实 Python `.glb` L0/L1/L2 静态审计引擎（容器、包络、骨骼、几何代理） | `subnet/` 审计模块、`tests/` | `python -m unittest discover -s tests -v` |
| 可再分发的 CC0 程序化测试 rig | `scripts/generate_test_assets.py` | 生成后直接喂给审计器，不依赖 BOOTH 资产 |
| Linux Testnet 部署脚本与 MIT 许可证 | `docs/TESTNET_DEPLOY_GUIDE.md`、`LICENSE` | 按指南在 Ubuntu + Python 3.12 上复现 |
| 即将上线的 Testnet NetUID 与链上权重证据 | HackQuest 表单的 `Testnet NetUID` 字段 | 部署后回填，**当前为 `<PENDING_DEPLOYMENT>`** |

## 快速开始 · Quick Start（≤10 条命令）

**A. 5 秒本地 E2E（Windows / macOS / Linux，仅需 Python 3.10+）**

```bash
python -m subnet.cli demo-e2e                    # 1. 3 个 HTTP 矿工 → 签名 POST /audit → 审计 → 归一化权重
python -m subnet.cli audit <FILE.glb> --json     # 2. 对任意本地 .glb 跑 L0/L1/L2 并打印完整报告
python -m unittest discover -s sim -v            # 3. 27 项机制仿真测试（seed = 42）
python -m unittest discover -s tests -v          # 4. 30 项子网 / 审计 / 信封 E2E 测试
```

实测（2026-12-14，本机 Python 3.15）：诚实矿工 `PASS / weight 1.0`、穿模矿工 `FAIL_L2`、晚到抄袭者 `FAIL_L1`，权重和 = `1.00000000`。

**B. Linux Ubuntu · Bittensor v11 Testnet 部署（Python 3.12，`bittensor==11.3.11`）**

```bash
sudo apt update && sudo apt install -y python3.12 python3.12-venv git curl ufw   # 5. 系统依赖
git clone https://github.com/xili-147/AnimaRig.git && cd AnimaRig              # 6. 获取仓库
./scripts/deploy_testnet.sh setup                                               # 7. venv + bittensor==11.3.11 + CC0 rig + smoke
./scripts/deploy_testnet.sh wallets                                             # 8. owner / validator / miner 三套钱包
btcli subnets create-cost -n test --json                                        # 9. 报价（预期 1 tTAO）
btcli subnets create --wallet owner -n test                                     # 10. 建网，记下 NetUID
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
