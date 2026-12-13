# AnimaRig（灵骨子网）

**Decentralized Stylized 3D Character Production & Automated Physics Verification Subnet**  
> **Not images — Game-Ready Souls.**  
> *Bittensor & Federation Ideathon (HackQuest) · Solo Builder Design Proposal*

<p align="center">
  <img src="assets/tau_hq_hero.png" alt="Tau-HQ Concept Reference" width="320" />
</p>

---

## 核心交付入口 · Quick Links

- 🌐 **在线官网门户（GitHub Pages）**：[`https://xili-147.github.io/AnimaRig/`](https://xili-147.github.io/AnimaRig/)
- 🎞️ **在线交互路演 Deck**：[`https://xili-147.github.io/AnimaRig/pitch/slides.html`](https://xili-147.github.io/AnimaRig/pitch/slides.html)
- 🔬 **在线审计控制台（支持拖入本地 `.glb/.vrm`）**：[`https://xili-147.github.io/AnimaRig/demo/index.html`](https://xili-147.github.io/AnimaRig/demo/index.html)

| 交付物 | 文件链接 | 说明 |
|---|---|---|
| **完整设计提案（白皮书 v1.1）** | [`docs/WHITEPAPER.md`](docs/WHITEPAPER.md) | 44 KB 全文：市场分析、L0–L4 确定性验证漏斗、六向量博弈证明、dTAO 经济飞轮、6 个月路线图 |
| **提交摘要（1 分钟速览）** | [`docs/SUBMISSION_SUMMARY.md`](docs/SUBMISSION_SUMMARY.md) | 中英双语 Elevator Pitch、四维评审要点、孵化 Ask |
| **10 页路演 Deck（PDF）** | [`pitch/AnimaRig_Pitch_Deck.pdf`](pitch/AnimaRig_Pitch_Deck.pdf) | 16:9 高清导出 PDF（在线直接预览） |
| **交互式网页版路演 Deck** | [`pitch/slides.html`](pitch/slides.html) | 10 页路演源码 + 实时数据联动 |
| **20-Epoch 博弈仿真报告** | [`sim/SIMULATION_REPORT.md`](sim/SIMULATION_REPORT.md) | `seed=42`，**27/27 单元测试、29/29 博弈不变量全部通过** |
| **仿真器源码 & 单测** | [`sim/mechanism_sim.py`](sim/mechanism_sim.py) · [`sim/test_mechanism.py`](sim/test_mechanism.py) | 确定性可复现 Python 实现 |
| **3D 审计控制台 & 艺术展厅** | [`demo/index.html`](demo/index.html) · [`showcase/index.html`](showcase/index.html) | 实时交互式 L0–L4 审计演示与 6 幕 3D 展厅 |

---

## 一句话概述 · Executive Summary

AI 图像模型已将 2D 二次元立绘打至白菜价，但游戏工作室、VTuber 与 Web3 品牌真正付费的仍是**能直接拖进 Unity、带动画不穿模、移动端稳定 60 FPS 的 Game-Ready 3D 角色包**。

**AnimaRig（灵骨子网）** 将 Unity 技术美术（TA）最昂贵、最难验收的改模与绑骨手艺标准化为可自动审计的数字商品：
- **产品力（Product）**：交付标准化 `.vrm` 1.0 / `.fbx` 角色包（Unity Humanoid **55 骨**、SpringBone/MagicaCloth 调优物理、**11 个必选 BlendShape**、移动端 `≤35k` 面 / `≤8` DrawCall 预算）+ **B2B Continuous Rig Audit API**。
- **组织力（Supply）**：通过零摩擦 Unity Plugin / CLI 接入全球 **MMD 改模师、Unity TA、AI 3D 工作流构建者**（不懂链也能提交），借 **Federation 亚太社区**持续导入人才。
- **验证力（Verification）**：**L0 → L4 五级确定性审计漏斗**——核心 **L2 无头 Unity 4 片段物理压力测试**直接读取运行态骨骼四元数与穿模体积率（硬红线 `ρ_clip ≤ 2.5%`、关节扭转 `≤ 15°`、孤点率 `≤ 0.5%`），L3 八视角语义一致性，L4 双盲 Elo + **15% 蜜罐**校准。
- **博弈力（Game Theory）**：幂律发射（`β = 2.5`，领先 10% 奖励多约 **1.27×**）、抄袭罚 **30% 质押**、Commit-Reveal 严格防抢跑且不连累原创、垃圾提交没收 **8 α 保证金**、女巫抱团簇份额按 **`m^-2.75`** 塌缩、懒裁判与共谋经蜜罐与 Yuma 裁剪全面负收益。

---

## 系统架构与工作流闭环 · System Architecture & Workflow

```mermaid
flowchart LR
    B2B["需求侧 & B2B 客户<br/>游戏工作室 / VTuber / 品牌<br/>资产购买 + Rig Audit API"] -->|真实收入回购加深 α 池| POOL["dTAO α 激励池<br/>1000 α / epoch<br/>41% 矿工 · 41% 验证者 · 18% 金库"]
    TASK["任务出题引擎<br/>Prompt 缝合 / 定制需求<br/>标准化 VRM 1.0 规格"] --> MINER["贡献者 / 矿工 Miners<br/>MMD 改模师 · Unity TA · AI 3D<br/>零摩擦 Unity Plugin / CLI"]
    MINER -->|"1. 密封提交 Commit + 8 α 押金"| L01["L0–L1 闸门与防抄袭<br/>格式加载 · 三模态指纹查重<br/>晚到副本拒收 / 原创零连累"]
    L01 -->|"2. 开封 Reveal"| L2["L2 无头 Unity 物理压测<br/>4 片段四元数轨迹复算<br/>55 骨 · 扭转 ≤15° · 穿模 ≤2.5%"]
    L2 --> L3["L3 八视角语义一致<br/>Prompt + 360° 完整性 + 风格<br/>S_360 ≥ 0.65"]
    L3 --> L4["L4 双盲 Elo + 15% 蜜罐<br/>匿名对比审美排序<br/>A_v < 0.90 归零罚没"]
    L4 --> SCORE["博弈结算与 Yuma 共识<br/>幂律 β=2.5 · 女巫簇 m^-2.75 塌缩<br/>20-Epoch 仿真 29/29 不变量通过"]
    SCORE --> POOL
    POOL -->|按贡献分配| MINER
    POOL -->|按校准精度分配| L4
    L4 -->|交付成品包 + 可复算审计证书| B2B
```

---

## 对照官方《项目方案模版》6 大模块索引

| 官方模板模块 | 本项目对应核心设计 | 详尽文档位置 |
|---|---|---|
| **1. 引言（痛点与商品）** | AI 立绘白菜价 vs 引擎级 3D 角色贵/慢/难验收；商品 = 标准化 Game-Ready 3D 角色包 + B2B Rig Audit API | [`docs/WHITEPAPER.md` §1–§2](docs/WHITEPAPER.md) · [`SUBMISSION_SUMMARY.md`](docs/SUBMISSION_SUMMARY.md) |
| **2. 激励与机制设计** | `β=2.5` 幂律分配 + 抄袭罚 30% + 8 α 押金 + Commit-Reveal 抗栽赃 + 女巫 `m^-2.75` 塌缩 + 41/41/18 排放 | [`docs/WHITEPAPER.md` §5.6–§7](docs/WHITEPAPER.md) · [`sim/SIMULATION_REPORT.md`](sim/SIMULATION_REPORT.md) |
| **3. 贡献者（矿工）设计** | 零摩擦 Unity Plugin / CLI，标准 `.vrm 1.0` / `.fbx` I/O，55 骨 + 11 BlendShape + 35k 面 / 8 DrawCall 硬约束 | [`docs/WHITEPAPER.md` §3 & §5.1–§5.3](docs/WHITEPAPER.md) |
| **4. 评估者（验证者）设计** | 链上随机熵长尾出题 + L0–L4 确定性漏斗（无头 Unity 物理四元数轨迹）+ 15% 蜜罐 + 双盲 Elo + Yuma 裁剪 | [`docs/WHITEPAPER.md` §5.2–§5.5](docs/WHITEPAPER.md) · [`sim/mechanism_sim.py`](sim/mechanism_sim.py) |
| **5. 业务逻辑与市场依据** | 对比传统外包（3–6 周 / ¥8k–30k）与裸 AI 3D（无绑骨穿模）；工作室买成品 + 订阅审模 API 回购 dTAO α 池 | [`docs/WHITEPAPER.md` §2 & §8](docs/WHITEPAPER.md) |
| **6. 系统架构与工作流** | 上方全链路闭环图 + Bittensor 原语映射（Synapse / Yuma / dTAO / Federation Hub）+ 6 个月三阶段路线图 | [`docs/WHITEPAPER.md` §9–§10](docs/WHITEPAPER.md) |

---

## 20-Epoch 确定性仿真铁证（`seed = 42`）

| 参与者原型 | 策略 | 20-Epoch 净收益（α） | 结论 |
|---|---|---:|---|
| `M1_EliteCraft` | 诚实顶级 TA 手艺 | **+1,884.79 α**（ROI **+336.57%**） | 诚实精英赢麻 |
| `M2_EliteUnity` | 诚实 Unity 专业绑骨 | **+1,797.00 α** | 稳定高正收益 |
| `M5_ClippingLazy` | 糊弄穿模 / DoS 刷单 | **-280.00 α** | L2 硬闸门没收 8 α 保证金 |
| `M8_FrontRunner` | 偷抄抢跑晚交 | **-260.00 α** | 晚到副本拒收，原创零连累 |
| `M6_Plagiarist` | 公开库抄袭搬运 | **-1,440.00 α** | `s_pub > 0.85` 罚 30% 质押 |
| `M7_SybilFarm` (5 UID) | 女巫微调小号洗稿 | **-987.77 α** | 整簇按 `m^-2.75` 塌缩（`k=1: +35.56 → k=2: -20.45 → k=10: -139.91`） |
| `V5_LazyRandom` | 懒验证者随机乱投 | **-688.84 α** | 15% 蜜罐准确率 `< 0.90` 归零并罚没 |
| `M9 + V6` | 矿工-验证者联合共谋 | **比诚实少赚 1,096.65 α** | 双盲 + Yuma 离群裁剪 |

### 本地 3 秒复现仿真与全部单测

```bash
# 运行 27 个单元测试（验证全部 29 条博弈不变量）
python -m unittest discover -s sim -p "test_*.py"

# 重新运行 20-Epoch 确定性仿真并输出结果
python sim/run_simulation.py
```

---

## 真实 Unity 改模验证预览 · Real Unity Avatars

下面三只角色（**Eku / Nemesis / Chocolat**）均来自真实 Unity 改模管线，用于现场 Live Demo 演示实时骨骼、材质、BlendShape 与双轨审计（*注：出于第三方商业素材版权合规考虑，公开仓库仅包含渲染预览与审计台账 [`showcase/models/avatar_audit.json`](showcase/models/avatar_audit.json)，不含原始 `.glb` 二进制模型；完整 3D 实时交互在现场 Demo 演示*）。

| Eku | Nemesis | Chocolat |
|:---:|:---:|:---:|
| <img src="pitch/previews/eku.png" width="220" /> | <img src="pitch/previews/nemesis.png" width="220" /> | <img src="pitch/previews/chocolat.png" width="220" /> |

---

## 仓库目录结构 · Repository Layout

```text
AnimaRig/
├── README.md                     # 项目总览与快速入口
├── index.html                    # 本地展示总门户
├── START_SHOWCASE.bat            # Windows 一键启动本地展示服务
├── docs/
│   ├── WHITEPAPER.md             # 完整子网机制设计白皮书 (v1.1)
│   └── SUBMISSION_SUMMARY.md     # 提交摘要与四维速查
├── sim/
│   ├── mechanism_sim.py          # L0–L4 + 幂律 + 女巫 + 蜜罐 + Yuma 仿真核心
│   ├── run_simulation.py         # 20-Epoch 确定性仿真入口
│   ├── test_mechanism.py         # 27 个单元测试 / 29 条不变量校验
│   ├── SIMULATION_REPORT.md      # 仿真结果报告
│   └── sim_results.json          # 结构化仿真输出
├── pitch/
│   ├── AnimaRig_Pitch_Deck.pdf   # 10 页路演演示 Deck (16:9 PDF)
│   ├── slides.html / .css / .js  # 网页版交互路演 Deck
│   ├── SPEAKER_SCRIPT.md         # 5 分钟路演逐字稿
│   ├── JUDGE_QA_PLAYBOOK.md      # 评委 17 问防弹手册
│   └── previews/                 # 真实角色渲染预览图
├── demo/                         # 离线 3D 审计控制台 (Three.js)
├── showcase/                     # 6 幕滚动 3D 艺术展厅与审计台账
└── assets/                       # Tau-HQ 概念设计图、蜜罐对照图与演示视频
```

---

## 6 个月执行路线图 · Roadmap

- **Phase 1（第 1–2 月）**：无头 Unity L0–L3 自动审计引擎 MVP + Tau-HQ 参考管线 + Unity Exporter CLI。
- **Phase 2（第 3–4 月）**：Bittensor Testnet 激励性 Rig-Off（经 Federation 亚太 hub 招募 **≥ 30 名** MMD / Unity 矿工），上线 Commit-Reveal 与 L4 蜜罐 Elo。
- **Phase 3（第 5–6 月）**：Mainnet dTAO 子网上线（**41% 矿工 / 41% 验证者 / 18% 金库**）+ **≥ 3 家**独立游戏 / VTuber 工作室 B2B Rig Audit API 试点。
