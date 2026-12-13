# AnimaRig（灵骨子网）

**Decentralized Stylized 3D Character Production & Automated Physics Verification Subnet**  
> **Not images — Game-Ready Souls.**  
> *Bittensor & Federation Ideathon (HackQuest) · Solo Builder Design Proposal*

<p align="center">
  <img src="assets/tau_hq_hero.png" alt="Tau-HQ Concept Reference" width="320" />
</p>

---

## 核心交付入口 · Quick Links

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
