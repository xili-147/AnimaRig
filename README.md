# AnimaRig（灵骨子网）

**Bittensor & Federation Ideathon 2026 · Track 1: Build a Subnet · Solo Builder**

AnimaRig 让游戏工作室和 VTuber 按可复算的标准采购**可驱动 3D 角色**。技术美术、MMD 改模师和 AI 3D 创作者按交付质量获得奖励。工作室可购买附审计报告的角色包，也可通过 **Continuous Rig Audit API** 验收已有资产。

[官网](https://xili-147.github.io/AnimaRig/) · [🎬 真 3D 实录视频（审计台 + 6 幕展厅）](https://xili-147.github.io/AnimaRig/#reel) · [交互路演](https://xili-147.github.io/AnimaRig/pitch/slides.html) · [10 页 PDF](pitch/AnimaRig_Pitch_Deck.pdf) · [审计控制台](https://xili-147.github.io/AnimaRig/demo/index.html) · [角色展厅](https://xili-147.github.io/AnimaRig/showcase/index.html) · [白皮书](docs/WHITEPAPER.md) · [双语提交摘要](docs/SUBMISSION_SUMMARY.md)

> [!NOTE]
> **🎬 真实 Unity 3D 双机位实录视频 · 个人改模与版权合规声明**：
> - **① 3D 审计控制台实录（38s, 2.8 MB）**：[官网在线播放](https://xili-147.github.io/AnimaRig/#reel) ｜ [直链 MP4 (`assets/demo_3d_reel.mp4`)](https://xili-147.github.io/AnimaRig/assets/demo_3d_reel.mp4) — Eku / Chocolat / Nemesis 360° 实时旋转、X-Ray 骨骼透视、L0–L4 红绿审计切换。
> - **② 6 幕 3D 艺术展厅实录（36s, 4.1 MB）**：[官网在线播放](https://xili-147.github.io/AnimaRig/#reel) ｜ [直链 MP4 (`assets/showcase_3d_reel.mp4`)](https://xili-147.github.io/AnimaRig/assets/showcase_3d_reel.mp4) — Act 01–03b 怼脸表情特写、逐骨透视、轮盘切换角色、自由拖拽正背面全景。
> - **个人改模与版权说明（绝非盗用模型）**：上述三只角色（Eku 361 骨 / Chocolat 419 骨 / Nemesis 374 骨）均由**本人自购正版 BOOTH 商业素体与服饰素材，并在 Unity 内亲自完成二次改模、骨骼权重修整、物理防穿模与材质调优**。因 BOOTH 原素材商业授权条款严格禁止二次公开分发原始 `.glb` 文件，本公开仓库与网页版仅托管实测台账 `avatar_audit.json`、预览图及上述本机实录视频；评委亦可在[在线审计控制台](https://xili-147.github.io/AnimaRig/demo/index.html)拖入任意本地 `.glb / .vrm` 文件实时验模。

## 官方提案模板 · 六模块速查

| 模块 | 评委速览 | 白皮书直达 |
|---|---|---|
| **1. 引言（痛点与商品）** | 工作室需要能进引擎的角色包和可复算的验收报告。 | [痛点](docs/WHITEPAPER.md#2-采购痛点) · [商品](docs/WHITEPAPER.md#3-产品定义) |
| **2. 激励与机制设计** | 按质量分配权重，用保证金和聚类惩罚抑制刷量。 | [计分与发射](docs/WHITEPAPER.md#56-复合矿工分与幂律发射) · [收益复算](docs/WHITEPAPER.md#65-可复现机制仿真) |
| **3. 贡献者（矿工）设计** | 技术美术与 AI 创作者用 CLI 或 Unity 插件提交作品。 | [矿工接入](docs/WHITEPAPER.md#42-组织力) · [提交协议](docs/WHITEPAPER.md#52-l1-承诺开封与查重) |
| **4. 评估者（验证者）设计** | CPU 预筛、无头物理压测、八视角语义、双盲 Elo 与蜜罐。 | [L0–L4 验证](docs/WHITEPAPER.md#5-验证漏斗) |
| **5. 业务逻辑与市场依据** | 销售角色包，按次或订阅审模，以付费试点检验复购。 | [采购比较](docs/WHITEPAPER.md#22-采购方式对比) · [收入](docs/WHITEPAPER.md#32-两类收入) |
| **6. 系统架构与工作流** | 3–7 天悬赏决定排名，链上按短 Epoch 持续结算。 | [架构](docs/WHITEPAPER.md#8-架构图) · [结算节拍](docs/WHITEPAPER.md#91-悬赏窗口与链上-epoch) · [路线图](docs/WHITEPAPER.md#10-孵化路线图) |

**已交付** · 三件 Unity 改模样本的只读台账、可导入自有模型的浏览器演示、可复算的 Python 机制仿真。**下一步** · 落地无头 Unity 审计与 Bittensor 测试网结算。

## 矿工用几天做角色，链上如何按小时发奖？

1. **异步制作。** 矿工在 **3–7 天悬赏窗口**内提交带随机盐的密封哈希，逐件锁定 **8 α** 保证金。提交期结束后统一开放揭示。
2. **关窗审计。** 揭示截止后，验证者按冻结配置确定性复算技术指标，结合双盲投票记录计算分数，发布归一化的矿工 UID 权重向量上链。
3. **连续结算。** 验证者按链上规则刷新权重，Yuma Consensus 在每个 **Epoch（默认 tempo 为 360 区块，约 72 分钟）**按最近有效权重分配发射，直至下一窗口的新权重生效。

```mermaid
flowchart TD
    Bounty["任务规格与 3–7 天悬赏"] --> Commit["矿工提交密封哈希并锁定 8 α"]
    Commit --> Reveal["提交截止后统一揭示"]
    Reveal --> Screen["L0–L1 无 GPU 预筛"]
    Screen -->|"失败"| Burn["销毁保证金"]
    Screen -->|"通过"| Audit["L2 无头 Unity 与 L3 八视角语义"]
    Audit -->|"失败"| Burn
    Audit -->|"通过"| Elo["L4 双盲 Elo 与蜜罐校准"]
    Elo --> Weights["验证者发布归一化 UID 权重"]
    Weights --> Yuma["Yuma Consensus 每个 Epoch 结算"]
    Elo --> Delivery["买家取得角色包与审计报告"]
```

- **任务规格** · L0 按任务单身高包络（默认单位米制，防异常缩放，支持多体型）校验。默认移动档为 **≤35,000 三角面、≤8 DrawCall、贴图 VRAM ≤32 MB**。PC / VTuber 任务可预设更高预算。
- **反 DoS** · L0 格式预检和 L1 承诺核验、指纹查重只用 CPU。无效提交在启动 L2 Unity 前即被拒收并销毁保证金。通过预筛后仍须满足 L2 穿模率 `≤2.5%`、关节扭转 `≤15°`、孤点率 `≤0.5%` 等要求。
- **制作方法不限** · 欢迎 AI 生成基模。进入 L2 的无绑定裸网格会因无法驱动而失败，损失 **8 α**。任何通过 L0–L4 审计的流程都按得分完整参与发射，无 AI 来源折扣。
- **如何排名** · 技术、语义、审美按 `45% / 25% / 30%` 加权。L4 计划用 `15%` 隐藏蜜罐校准双盲 Elo。每个近重复簇成员先按 `m^-1.5` 折分，再以 `β = 2.5` 做幂律归一化。[评分细则与实验假设](docs/WHITEPAPER.md#55-l4-双盲-elo-与蜜罐校准)

## Unity 样本与实测范围

| [Eku](pitch/previews/eku.png) | [Nemesis](pitch/previews/nemesis.png) | [Chocolat](pitch/previews/chocolat.png) |
|:---:|:---:|:---:|
| <img src="pitch/previews/eku-thumb.png" alt="Eku 角色预览" width="180"> | <img src="pitch/previews/nemesis-thumb.png" alt="Nemesis 角色预览" width="180"> | <img src="pitch/previews/chocolat-thumb.png" alt="Chocolat 角色预览" width="180"> |

| 角色 | 身高（m） | GLB 骨骼 | Humanoid 映射 | 三角面 | 命名形态键 | 预算档 |
|---|---:|---:|---:|---:|---:|---|
| Eku | 1.391 | 361 | 53 | 165,349 | 24 | PC HIGH |
| Nemesis | 1.135 | 374 | 51 | 101,320 | 0 | PC HIGH |
| Chocolat | 1.214 | 419 | 51 | 124,832 | 225 | PC HIGH |

[GLB 审计台账](showcase/models/avatar_audit.json)合计 **1,154 根骨骼**。三件样本的三角面数均超出默认移动档。命名形态键采用 `blendshape_count`，例如 Eku 有 24 个命名形态，按网格累计有 48 个 morph target。骨骼总数、材质数和形态键数无法单独证明 Humanoid 覆盖率、运行时 DrawCall 或表情合规。

公开版提供渲染预览和台账，第三方商业 GLB 未随仓库发布。[控制台](demo/index.html)支持导入自有 `.glb` / `.vrm`，预设判例用于讲解机制。[Tau-HQ](assets/tau_hq_hero.png) 为 2D 概念参考。

## 20 轮确定性机制仿真

`seed = 42` · **27/27 单元测试** · **29/29 不变量**。每个模拟 Epoch 假设发射 **1,000 α**，按 **41% / 41% / 18%** 分为矿工 410 α、验证者 410 α、所有者 180 α（拟用于金库）。实际发射由链上参数决定。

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
| 第 1–2 月 | 无头 Unity L0–L3 审计 MVP、Tau-HQ 参考管线和 Unity Exporter CLI。 |
| 第 3–4 月 | 经 Federation 亚太社区招募 ≥30 名矿工参加测试网 Rig-Off，验证承诺开封、蜜罐 Elo、保证金和权重连续结算。 |
| 第 5–6 月 | 争取 ≥3 家独立游戏或 VTuber 工作室付费试点，达标后推进主网和持续审模 API。 |
