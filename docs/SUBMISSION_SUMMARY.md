# AnimaRig（灵骨子网）· Ideathon Submission Summary

> Bittensor & Federation Ideathon（HackQuest）· 可直接粘贴提交表单的成品包
> 白皮书全文见 `docs/WHITEPAPER.md`

---

## Project Name

**AnimaRig（灵骨子网）**
*Decentralized Stylized 3D Character Production & Automated Physics Verification Subnet*

## Tagline

**Not images — game-ready souls.** 不卖图，卖能跑、能打、能上手机的 3D 角色。

## 1-Minute Elevator Pitch

AI 已经把二次元立绘变成白菜价，但游戏工作室真正付钱的是**能拖进 Unity、带动画、头发和裙子不穿模、在手机上跑 60 FPS 的 3D 角色**。这中间是 Unity 技术美术（TA）最贵、最慢、最难验收的手艺：55 骨绑定、无穿模的 SpringBone/MagicaCloth 物理、11 个 VRM BlendShape、移动端 LOD/DrawCall 预算。

AnimaRig 把这段手艺变成可结算的供给：MMD 改模师、Unity TA、AI 3D 工作流构建者通过 Unity Plugin 提交 `.vrm`；链上用 Commit-Reveal 防前抢，L0 引擎加载闸门、L1 多模态指纹反抄袭、L2 无头 Unity 逐帧物理压力测试（穿模率 `ρ_clip ≤ 2.5%`）、L3 八视角一致性、L4 双盲 Elo + 15% 蜜罐校准自动给分；幂律分配（`β = 2.5`）让诚实精英拿下大份额，抄袭被罚 `0.30` 质押、糊弄被没收 `8 α` 保证金、女巫克隆的发射份额按 `m^-2.75` 塌缩。

需求侧买单的是游戏工作室和 Web3 品牌，收入回购并加深 dTAO α 池；开源 zipzippipe 生态被纳入白名单并分成；Tau-HQ（塔奥·灵骨姬）作为 Bittensor × HackQuest 的 3D 看板娘破圈。这不是又一个 AI 画图工具，而是 **Bittensor 上第一个「可自动审计的游戏级 3D 角色」市场**。

### English Abstract

AI image generators made 2D anime art cheap, but game studios pay for something else: a Game-Ready 3D character that loads into Unity, deforms without clipping, and runs at 60 FPS on mobile. That work — 55-bone Humanoid rigging, tuned SpringBone/MagicaCloth physics, the 11 mandatory VRM BlendShapes, LOD and DrawCall budgets — is the scarce craft of Unity technical artists. **AnimaRig** turns that craft into a verifiable commodity on Bittensor: MMD modders and Unity TAs submit `.vrm` assets through a zero-friction Unity Plugin; Validators run a deterministic L0–L4 funnel (schema gate, commit-reveal + multi-modal fingerprint anti-plagiarism, headless Unity physics stress test with `ρ_clip ≤ 2.5%`, 8-view semantic consistency, and double-blind Elo with 15% honeypot calibration). A power-law emission (`β = 2.5`) rewards elite craftsmanship while plagiarism slashes 30% of stake, lazy submissions forfeit an 8 α anti-DoS bond, late copies are rejected outright with the honest original unpenalized, and Sybil clones are diluted so that the whole cluster's emission share collapses as `m^-2.75`. B2B revenue from studios and brands deepens the dTAO alpha pool, pulling in top global talent through Federation hubs and the zipzippipe open-source whitelist. The **Tau-HQ** mascot concept proves the vision end to end.

---

## Problem Statement

- **静态 AI 美术进不了管线**：2D 图像没有拓扑、骨骼、物理、表情、性能预算与授权链，落地成本反而由 TA 承担。
- **TA 手艺不可验证、不可结算**：如今质量靠口碑，验收靠人情；品牌换装和版本迭代没有自动化回归。
- **现有 AI 3D 服务刷量、搬运**：没有链上验证时，「搬运 / 糊弄 / 互投」比「认真做」更划算。
- **开源 AI 娘生态被搬运而非被回报**：zipzippipe 等社区创作者得不到分成与署名。

## Mechanism Highlights across the 4 Judging Dimensions

### 产品力（Product Demand & Digital Commodity）

- 卖的是 **Game-Ready Stylized 3D Character Package**：`.vrm` 1.0 / `.fbx` + 55 骨绑定 + 调优物理 + 11 BlendShape（可选 ARKit 52）+ LOD/DrawCall 合规。
- 双重收入：游戏工作室 / VTuber / Web3 品牌购买成品，加上 **B2B Mascotification & Continuous Rig Audit API**（按次 / 订阅审计客户自有资产）。
- 对比：传统外包 3–6 周、¥8k–¥30k；AnimaRig 目标清算区间 3–7 天、约 ¥1.5k–¥5k，且带**可复算审计报告**。

### 组织力（Contributor Organization & Supply Engine）

- **零摩擦 Unity Plugin / CLI Miner SDK**：不懂链也能交资产；承诺、质押、Commit-Reveal、回报全靠 SDK 托管。
- **技能分层**：MMD 改模师、Unity TA、AI 3D 构建者各司其职、各自得分。
- **Federation 人才管道**：China/Asia 二次元 TA 与独立游戏学生 hub 持续供血。

### 验证力（Automated Code-Level Auditing & Verification）

- **L0** Schema / 引擎加载闸门（VRM 1.0 / GLB / FBX、身高 1.45–1.85m、T/A-pose）。
- **L1** Commit-Reveal + 多模态指纹（网格谱哈希 + 骨架哈希 + 多视角 pHash），`τ_pub = 0.85`；严格晚到副本直接拒收，原版保持 `m = 1` 不受罚。
- **L2** 无头 Unity 4 片段压力测试：`ρ_clip ≤ 2.5%`、`θ_twist ≤ 15°`、`u_orphan ≤ 0.5%`、`T ≤ 35k`、`D ≤ 8`、VRAM ≤ 32 MB，零 NaN；连续分 `Q_tech`。
- **L3** 八视角 `Q_sem = 0.45 S_prompt + 0.35 S_360 + 0.20 S_style`，`S_360 < 0.65` 硬切。
- **L4** 双盲 Elo + 15% 蜜罐，`A_v < 0.90` 即权重归零 + `λ_hp = 0.25` 罚没，叠加 Yuma 离群裁剪。

### 博弈力（Game-Theoretic Incentive & Anti-Cheat Closure）

- 复合分：`S_i = G_all · Φ_sybil(m_i) · (0.45 Q_tech + 0.25 Q_sem + 0.30 Q_aes)`，幂律 `β = 2.5`。
- 六向量攻防、全部 `E[NetProfit] < 0`（已由 20-Epoch 模拟器实证）：抄袭（`λ_plag = 0.30`，M6 累计 **-1440.00 α**）、前抢（晚到副本拒收 + bond，M8 **-260.00 α**）、facade/DoS（M5 **-280.00 α**）、女巫（簇份额按 `m^-2.75` 塌缩，M7 农场 **-987.77 α**）、懒验证者（V5 **-688.84 α**）、共谋（M9+V6 联合 **-1096.65 α**）。
- 发射：`1000 α / epoch` → 41% 矿工 / 41% 验证者 / 18% 金库。

## Why Solo Unity Technical-Art Background Gives an Unfair Advantage

- **我懂判分的每一毫米**：55 骨哪根容易错、裙摆为什么在 360° 旋转时炸、DrawCall 在什么材质组合下超 8 —— 这些是**验证器的参数来源**，不是查文档能写的。
- **我会做，所以能定义「合格」**：创始人具备真实的 Unity 改模与 TA 实操经验（Humanoid 骨骼映射、SpringBone / MagicaCloth 物理调参、BlendShape、移动端 LOD / DrawCall 优化），L2 的每一条阈值都来自实际踩过的生产故障。
- **我就在生态里**：MMD / Blender / Unity 改模社区的作品与痛点是我日常处理的对象，零摩擦 SDK 与审计阈值都从这批真实资产反推而来。
- **单人 = 机制站得住才敢单人**：白皮书、模拟器与攻击矩阵统一口径，四个维度的逻辑不会自相矛盾。

## Demo Highlights

本次 Ideathon 交付的是**完整机制演示**，并不声称已交付成品生产资产：

- **Tau-HQ（塔奥·灵骨姬）概念与视频演示**（`assets/` 已完成的离线 ZipZipPipe 风格视觉资产）：主视觉 `tau_hq_hero.png`（1408×1760）、八向转面 `tau_hq_turnaround.png`（1920×1280）、Prompt 缝合示例 `prompt_fusion_catgirl.png`（1600×1600）、蜜罐对照 `honeypot_good.png` / `honeypot_trap.png`（1600×1600），以及 20 秒剪辑 `tau_hq_showcase.mp4`；原生兼容开源 `zipzippipe` / VRM 1.0 生态，完整可交互 `.vrm` 由 Phase 1 生产管线输出。
- **WebGL Rig & Clipping Verification Console**：交互式离线 3D 审计控制台，支持一键拖拽导入真实 Unity 改模录屏素材 / `.glb` / `.vrm`，现场演示 `ρ_clip`、55 骨映射、DrawCall 与 `S_360` 的判定。
- **确定性 20 Epoch Python 机制模拟器**（`sim/run_simulation.py`，seed = 42，27/27 测试、29/29 不变量通过）：同一 cohort 跑 20 个 Epoch，现场复算 M1_EliteCraft **+1884.79 α**（ROI +336.57%）与 M2_EliteUnity **+1797.00 α** 对比 M5_ClippingLazy **-280.00 α**、M6_Plagiarist **-1440.00 α**、M7_SybilFarm（5 UID）**-987.77 α**、M8_FrontRunner **-260.00 α**、M9+V6 联合共谋 **-1096.65 α**、V5_LazyRandom **-688.84 α**，以及女巫活体扫描 `k=1: +35.56 α → k=2: -20.45 α → k=5: -69.39 α → k=10: -139.91 α`。
- **动态程序化 Prompt 缝合**：「透明翡翠洞洞鞋 × 量子魔导书 × 机能猫娘」等长尾组合，现场展示现成模型库为何失效。

## Incubation Ask

- **资源**：Bittensor 官方 Synapse 接入与测试网矿工 / 验证者额度；HackQuest × Federation 的 TA 与 MMD 社区招募名额。
- **共创**：与 1–2 家独立游戏工作室共建 B2B Rig Audit API 的基准与回归库。
- **6 个月执行路线**：
- **已节省的验证成本**：确定性模拟器把「每个攻击原型是否划算」从数周人类推演压缩到秒级复算，是孵化期最低成本的机制风险审计。

  | 阶段 | 时间 | 交付物 |
  |---|---|---|
  | Phase 1 | 第 1–2 月 | 无头 L0–L3 审计引擎 MVP + Tau-HQ 参考管线 + Unity Exporter CLI |
  | Phase 2 | 第 3–4 月 | Bittensor Testnet 激励性 Rig-Off：≥30 名 MMD / Unity 矿工（经 Federation China/Asia hub 招募），Commit-Reveal + L4 蜜罐 Elo 上线 |
  | Phase 3 | 第 5–6 月 | Mainnet dTAO 子网上线（41/41/18 发射）+ B2B Continuous Rig Audit API 试点，≥3 家独立游戏 / VTuber 工作室 |

---

## Short Form Cheat Sheet

| 字段 | 内容 |
|---|---|
| 项目名 | AnimaRig（灵骨子网）|
| 品类 | Bittensor 子网 / AI 3D 游戏资产市场 |
| 商品 | Game-Ready 二次元 3D 角色包 + B2B Rig Audit API |
| 核心差异 | 自动物理审计（不是画图，是能跑） |
| 旗舰资产 | Tau-HQ 3D 看板娘 |
| 关键数字 | `β = 2.5`、`ρ_clip ≤ 2.5%`、`b_sub = 8 α`、`λ_plag = 0.30`、簇塌缩 `m^-2.75`、`41/41/18` |
| 创始人 | 单人 · Unity 改模与 TA 实操背景 |

*AnimaRig（灵骨子网） · Bittensor & Federation Ideathon 2026 · Submission Summary v1.1*
