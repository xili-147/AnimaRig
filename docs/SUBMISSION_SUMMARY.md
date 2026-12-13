# AnimaRig（灵骨子网）· Ideathon Submission Summary

**Bittensor & Federation Ideathon 2026 · Track 1: Build a Subnet · Solo Builder**

[完整设计提案](WHITEPAPER.md) · [PDF 路演 Deck](../pitch/AnimaRig_Pitch_Deck.pdf) · [在线展示](https://xili-147.github.io/AnimaRig/) · [审计控制台](https://xili-147.github.io/AnimaRig/demo/index.html)

## Project Name

**AnimaRig（灵骨子网）**

Decentralized Stylized 3D Character Production & Automated Physics Verification Subnet

## Elevator Pitch

**Game-Ready Souls.** 把可驱动 3D 角色做成可验收、可持续采购的商品。

游戏工作室、VTuber 和品牌需要可直接进入引擎的角色包。绑骨、蒙皮、物理调参和性能优化既耗时又难验收。AnimaRig 拟通过任务单、Unity 插件和 CLI 接入技术美术、改模师与 AI 3D 创作者，让验证者按 L0–L4 审计。买家购买角色包并获得可复算的审计记录，或按次、按订阅购买 **B2B Continuous Rig Audit API**。传统外包 **3–6 周、¥8,000–¥30,000** 是提案的场景估算。AnimaRig 将 **3–7 天、¥1,500–¥5,000** 作为试点目标，以付费订单检验。

### English Abstract

AnimaRig proposes a Bittensor subnet for stylized, rigged 3D characters and continuous asset auditing. Artists and AI-assisted creators submit sealed hashes asynchronously in **3–7 day bounty windows**. Validators audit reveals at window close and publish normalized miner weights. Yuma Consensus uses active weights at each **tempo (about 72 minutes by default)** until the next bounty settles. CPU-only prefilters reject invalid or duplicate entries and burn the **8 α bond** before expensive headless Unity execution. AI base meshes are welcome. Unrigged assets fail the rigging and physics requirements. Every workflow that clears L0–L4 is eligible for its full score-based emission. The public demo includes audit records from real Unity exports and a reproducible Python simulation. The production verifier and on-chain integration are roadmap deliverables.

## Mechanism Highlights

| 评审维度 | 设计与证据 |
|---|---|
| **产品力** | 标准化 VRM 1.0 或 FBX 角色包。L0 按任务单身高包络（默认单位米制，防异常缩放，支持多体型）。默认移动档 `≤35,000` 三角面、`≤8` DrawCall、贴图 VRAM `≤32 MB`，PC / VTuber 可预设更高预算。 |
| **组织力** | CLI / Unity 插件拟统一承诺、提交与回报流程，通过 Federation 亚太社区招募 MMD 改模师、Unity TA 和 AI 3D 创作者。白名单基模带授权谱系，按净增量质量评分。 |
| **验证力** | L0–L1 在 CPU 上执行格式、承诺与查重预筛。L2 用无头 Unity 跑四段压力测试，检查 Humanoid 槽、表情绑定、穿模 `≤2.5%`、扭转 `≤15°` 与孤点 `≤0.5%`。L3 八视角满足 `S_360 ≥ 0.65` 且 `S_prompt ≥ 0.60`。L4 双盲 Elo 与 `15%` 蜜罐校准，`A_v < 0.90` 的验证者权重归零，并按 `0.25 × (1 − A_v) × Stake_v` 扣减应用层质押。 |
| **博弈力** | 幂律 `β = 2.5`。每次锁定 `8 α` 保证金，L0/L1 失败即销毁，不启动 L2。进入 L2 的裸 AI 网格因无绑定而失败，同样没收保证金。通过 L0–L4 的任何流程完整参与按分数发射。检出非白名单公开抄袭（`s_pub > 0.85`）另扣 `30%` 质押。可证明的晚到副本拒收，且不进入原始提交的簇。 |

**窗口与 Epoch 对齐。** 矿工在 **3–7 天悬赏窗口**内异步提交带盐的密封哈希。提交截止后统一揭示，揭示截止后按冻结的验收配置复算。验证者发布归一化的 UID 权重向量，并按链上规则刷新权重以保持活跃。**Yuma Consensus 每个 Epoch（默认 tempo 为 360 区块，约 72 分钟）**按最近有效的权重继续结算，直至下一期悬赏榜单上链生效。

## Verified Demo

**真实 Unity 导出记录。** [GLB 审计台账](../showcase/models/avatar_audit.json)记录 Eku **361 骨 / 165,349 tris / 24 命名形态**、Nemesis **374 骨 / 101,320 tris / 0 命名形态**、Chocolat **419 骨 / 124,832 tris / 225 命名形态**，合计 **1,154 骨**。三件均因三角面数超出默认移动档而标为 **PC HIGH**。公开版含台账、[渲染预览](../pitch/previews/)和可导入自有 `.glb` / `.vrm` 的浏览器演示。第三方商业 GLB 未随仓库发布，Tau-HQ 为[视觉概念](../assets/tau_hq_hero.png)。

**确定性仿真。** `seed = 42`，**20 个模拟 Epoch**，**27/27 单元测试**和 **29/29 不变量**通过。仿真假设每轮 **1,000 α**，以 **41% / 41% / 18%** 分配给矿工、验证者与所有者（拟用于金库）。实际发射由链上参数决定。[蜜罐抽样与链下裁剪假设](WHITEPAPER.md#55-l4-双盲-elo-与蜜罐校准)

| 参与者 | 累计净收益（α） | ROI |
|---|---:|---:|
| `M1_EliteCraft` | +1,884.79 | +336.57% |
| `M2_EliteUnity` | +1,797.00 | +320.89% |
| `M5_ClippingLazy` | -280.00 | -233.33% |
| `M6_Plagiarist` | -1,440.00 | -1,800.00% |
| `M7_SybilFarm`（5 UID） | -987.77 | -164.63% |
| `M8_FrontRunner` | -260.00 | -260.00% |
| `V5_LazyRandom` | -688.84 | -156.55% |

ROI 为净收益除以记账运营成本。女巫簇的同质量相对权重分子按 `m^-2.75` 收缩。[k=1–10 单轮扫描](WHITEPAPER.md#65-可复现机制仿真)从 **+35.56 α**（单 UID）降至 **−20.45 α**（2 UID）、**−69.39 α**（5 UID）和 **−139.91 α**（10 UID）。`M9 + V6` 的 **−1,096.65 α** 是首轮相对诚实配对差额的 20 轮外推。双方累计净收益均为正。[完整报告](../sim/SIMULATION_REPORT.md) · [结构化结果](../sim/sim_results.json)

## Incubation Ask

单人创始人的 Unity 改模和 TA 实操经验用于制定绑骨、物理与合批规则。请求 Bittensor 测试网接入与验证者工程指导、Federation 亚太社区招募支持和首批工作室共创基准资产。

| 时间 | 阶段与验收 |
|---|---|
| **第 1–2 月** | 无头 Unity L0–L3 审计 MVP、Tau-HQ 参考管线和 Unity Exporter CLI。 |
| **第 3–4 月** | ≥30 名矿工参与测试网 Rig-Off，验证承诺开封、蜜罐 Elo、保证金与权重连续结算。 |
| **第 5–6 月** | 争取 ≥3 家付费工作室试点，达标后推进主网和持续审模 API。 |
