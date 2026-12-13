# AnimaRig（灵骨子网）机制白皮书

> **Decentralized Stylized 3D Character Production & Automated Physics Verification Subnet**
> 面向二次元游戏、VTuber 与品牌拟人化的去中心化游戏级 3D 角色生产与自动化物理验证子网。
>
> Bittensor & Federation Ideathon（HackQuest）参赛白皮书 · AnimaRig（灵骨子网） · Bittensor & Federation Ideathon 2026

---

## 目录

1. [Executive Summary](#1-executive-summary)
2. [为什么静态 AI 美术无法进入游戏管线](#2-为什么静态-ai-美术无法进入游戏管线)
3. [产品定义](#3-产品定义)
4. [四力机制拆解](#4-四力机制拆解)
5. [L0–L4 五层自动化验证漏斗](#5-l0l4-五层自动化验证漏斗)
6. [数值推演：诚实精英矿工 vs 穿模作弊者 vs 女巫克隆者](#6-数值推演诚实精英矿工-vs-穿模作弊者-vs-女巫克隆者)
    - [6.5 经验验证：确定性 20-Epoch 模拟](#65-经验验证确定性-20-epoch-模拟deterministic-simulator-seed--42)
7. [六向量对抗攻防矩阵](#7-六向量对抗攻防矩阵)
8. [架构图](#8-架构图)
9. [Bittensor 技术映射](#9-bittensor-技术映射)
10. [孵化路线图（6 个月执行计划）](#10-孵化路线图6-个月执行计划)
11. [附录：符号表](#11-附录符号表)

---

## 1. Executive Summary

AI 图像生成已经把「画一张二次元立绘」的成本压到接近零，但游戏工业真正付费的商品从来不是立绘，而是**能直接拖进 Unity 场景、带动画、头发和裙子不穿模、在手机上跑 60 FPS 的 Game-Ready 3D 角色包**。这条管线上的活——拓扑重做、55 骨 Humanoid 绑定、权重刷到无孤点、SpringBone / MagicaCloth 调参、11 个必选 BlendShape、LOD 与 DrawCall 预算——是 Unity 技术美术（TA）的稀缺手艺，既贵又慢，且高度依赖个体经验。

**AnimaRig（灵骨子网）** 把这门手艺商品化并协议化：

- **产品**：以 `.vrm` 1.0 / `.fbx` 交付的 Game-Ready 二次元 3D 角色包，附 Unity Humanoid 55 骨绑定、调优后的 SpringBone / MagicaCloth 物理、VRM / ARKit BlendShape、移动端 LOD / DrawCall 合规；以及面向 B2B 的 **Mascotification & Continuous Rig Audit API**。
- **供给**：用零摩擦 CLI / Unity Plugin Miner SDK，把全球 Unity 技术美术、MMD 改模师、Blender 绑定师接入 Bittensor，让 TA 手艺直接变成可结算的供给。
- **验证**：L0 引擎加载闸门 → L1 Commit-Reveal 反抄袭拓扑闸门 → L2 无头 Unity 物理压力测试 → L3 八视角语义一致性 → L4 双盲 Elo + 蜜罐校准，全部自动化、可复算。
- **博弈**：复合分 `S_i`、幂律发射（`β = 2.5`）、反 DoS 保证金 `b_sub = 8.0 α`、抄袭罚没 `λ_plag = 0.30`、女巫拥挤惩罚 `Φ_sybil(m) = m^(-1.5)`，使「搬运、前抢、糊弄、互投」的期望净收益全部为负。
- **生态**：以 **Tau-HQ（塔奥·灵骨姬）** 作为 Bittensor × HackQuest 赛博拟人化 3D 看板娘破圈；原生兼容 **zipzippipe 开源 AI 娘** 与 VRM 1.0 开源创作者生态；用 **动态程序化 Prompt 缝合**（每轮验证者从链上随机熵合成长尾组合题）从源头废掉「现成模型库搬运」。

一句话：**AnimaRig 不卖图，卖的是能跑、能打、能上手机、经得起逐帧审计的 3D 角色；并用自动化物理审计把「像不像」变成可计算、可罚没的信号。**

---

## 2. 为什么静态 AI 美术无法进入游戏管线

### 2.1 断层在哪

| 流水线环节 | 静态 AI 图像 | 游戏引擎真实需求 | 修复成本 |
|---|---|---|---|
| 形态表示 | 2D 像素 / 图像 | 顶点网格 + 材质 + 骨骼 | 需重建拓扑 |
| 多视角一致性 | 单视角，背面不可见 | 360° 可环绕，背面必须成立 | 需多视角重出或补模 |
| 骨骼绑定 | 无 | Unity Humanoid 55 骨 | 外包 3–8 人日 |
| 蒙皮权重 | 无 | 无孤点、无关节扭转爆形 | 外包 1–3 人日 |
| 动态物理 | 无 | SpringBone / MagicaCloth 发裙物理 | 外包 2–5 人日 |
| 表情驱动 | 无 | 11 个必选 BlendShape（VRM） | 外包 1–2 人日 |
| 性能预算 | 无 | ≤35k 三角面 / ≤8 DrawCall / ≤32 MB | 重拓扑 + 合批 |
| 授权链 | 来源不明 | 可商用授权 + 谱系 | 法律不确定 |

结论：AI 出图产出的是**素材**，AnimaRig 产出的是**商品**。中间那段「素材 → 商品」的加工工序，正是 Unity TA 的手艺壁垒，也是 Bittensor 目前完全缺乏的**可验证供给品类**。

### 2.2 三种采购方式对比（以「为新兴 VTuber / 小体量抽卡项目产出 1 个可上线 3D 角色」为口径）

| 维度 | 传统外包（Traditional Outsourcing） | 裸 AI 3D（Raw AI 3D） | **AnimaRig** |
|---|---|---|---|
| 单角色周期 | 3–6 周 | 数小时 | 3–7 天（并行矿工 + 自动验证） |
| 单角色价格 | 约 ¥8,000–¥30,000 | 订阅费 + 修模人力（无质量保证） | 目标清算区间 ¥1,500–¥5,000（上保护价，早期成交可高于此） |
| 绑定质量 | 依赖接单者水平，参差 | 无绑定 / 拓扑混乱 | 55 骨硬闸门 + 扭转/孤点量化 |
| 物理质量 | 看人 | 无 | `ρ_clip ≤ 2.5%` 硬闸门 |
| 多视角一致性 | 人工保证 | 常见正面精修、背面塌陷 | `S_360` 硬闸门 ≥ 0.65 |
| 可验证性 | 主观评审 | 无 | L0–L4 全自动、可复算 |
| 授权透明 | 看合同 | 来源不明 | 白名单 + 谱系声明 + 抄袭罚没 |
| 持续迭代 | 每次改动重新报价 | 重做 | **Continuous Rig Audit API** 按次审计 |

关键差异不在「更便宜」，而在**把质量从人的承诺变成可计算的闸门**：买家拿到的不是一段口碑，而是一份 L0–L4 审计报告（含 `Q_tech`、`Q_sem`、`Q_aes` 与罚没记录）。

---

## 3. 产品定义

### 3.1 数字商品（Digital Commodity）

一个通过 `G_all = 1` 的提交，就是一件标准数字商品：

- **模型容器**：`.vrm` 1.0（含 VRM meta / 许可字段）或 `.fbx` + 引擎内组装脚本；`.glb` 用于中间校验。
- **绑定**：Unity Humanoid 55 骨必需映射（`B_rig = 1.0`），关节扭转 `θ_twist ≤ 15°`，孤点率 `u_orphan ≤ 0.5%`。
- **物理**：调优后的 SpringBone / MagicaCloth 发丝与裙摆参数，穿模体积率 `ρ_clip ≤ 2.5%`，精英水准 `< 0.2%`。
- **表情**：VRM 必选 11 个 BlendShape（Blink L/R、Visemes A/I/U/E/O、Joy/Angry/Sorrow/Surprised），ARKit 52 为加分项（`B_ARKit52`）。
- **移动端合规**：三角面 `T ≤ 35,000`、DrawCall `D ≤ 8`、贴图 VRAM `≤ 32 MB`、LOD 分级。
- **授权谱系**：原创，或对 CC0 / zipzippipe 等白名单基模的声明式衍生（只按净增量质量计分）。

### 3.2 两类收入

1. **资产销售**：游戏工作室、独立抽卡项目、VTuber、Web3 品牌直接购买成品角色包。
2. **B2B Mascotification & Continuous Rig Audit API**：品牌拟人化代生成 + 对客户自有资产做持续绑定/物理审计（品牌换装、版本回归、外包验收），按次或订阅计费。

### 3.3 旗舰生态案例

- **Tau-HQ（塔奥·灵骨姬）**：Bittensor（$\tau$）× HackQuest 赛博二次元拟人化 3D 看板娘，定位于破圈概念与视觉演示；其绑定 / 物理指标在 **WebGL Rig & Clipping Verification Console** 中用可导入的真实改模资产演示，完整的 `.vrm` 成品将由生产管线与矿工按 L0–L4 产出。
- **zipzippipe / VRM 1.0 开源生态**：开源 AI 娘与社区 Unity 改模资产通过**授权白名单 + 谱系声明**接入审计流水线；衍生作品按**净增量质量**计分，并参与衍生激励分成。
- **动态程序化 Prompt 缝合**：每轮由链上随机熵合成「透明翡翠洞洞鞋 × 量子魔导书 × 机能猫娘」这类长尾组合，使现成模型库无法预先覆盖。

---

## 4. 四力机制拆解

### 4.1 产品力（Product Demand & Digital Commodity）

- **需求真实**：游戏侧缺的是可落地资产而非灵感；B2B 审计 API 击中「外包验收难、改版回归难」痛点。
- **商品标准化**：L0 定义「什么算合法交付物」，L2 定义「什么算能跑」，买家按规格采购而非按人情采购。
- **可复购**：每次换装、版本迭代、新品牌人格都是一次新的审计工单——商品是持续的，不是一次性的。

### 4.2 组织力（Contributor Organization & Supply Engine）

- **零摩擦接入**：CLI / Unity Plugin Miner SDK。矿工只需交出 `.vrm` + 授权声明；签名、质押、Commit-Reveal、上传与回报由 SDK 托管。
- **技能分层供给**：MMD 改模师（拓扑与服饰）、Unity TA（绑定 / 物理 / 性能）、AI 3D 工作流构建者（生成基模）在不同环节各自贡献并各自得分。
- **开源生态互补**：zipzippipe 等领域社区作为「基模供给池」通过白名单与分成参与，而不是被当作抄袭对象；开源作者从「被搬运」变为「被结算」。
- **Federation 人才管道**：本地化开发者/学生 hub（尤其 China/Asia 的独立游戏与二次元技术美术富集区）为子网持续输送矿工与策展人。

### 4.3 验证力（Automated Code-Level Auditing & Verification）

- **全部可自动计算**：L0 结构解析、L1 指纹比对、L2 无头引擎逐帧物理采样、L3 八视角渲染评分、L4 双盲 Elo，没有「人工评审决定生死」的环节。
- **确定性**：L2 使用固定时间步长的确定性动画片段，任何验证者可复现并挑战。
- **硬闸门 + 连续分双轨**：闸门负责「不合格 = 0」，连续分负责「合格内排序」，避免阈值附近的人为博弈。

### 4.4 博弈力（Game-Theoretic Incentive & Anti-Cheat Closure）

- **抄袭成本 > 搬运收益**：`λ_plag = 0.30` 质押罚没 + bond 销毁，配合程序化缝合 Prompt 让「有货可搬」本身不成立。
- **前抢失效**：Commit 阶段只上链 `H(asset_bundle ∥ nonce ∥ miner_hotkey)`，资产密文不可读；严格晚到的副本被直接拒收，最早提交者保持 `m = 1` 不被稀释。
- **糊弄无回报**：正面精修 / 无绑定 / 穿模在 L1–L3 被硬闸门清零并没收 `b_sub`。
- **女巫摊薄**：同窗口批量扰动变体按簇计罚，簇的总发射份额随规模按 `m^(1 - γβ) = m^(-2.75)` 收缩，规模越大越亏。
- **验证者校准**：15% 蜜罐对局，准确率 `< 0.90` 即权重归零并罚没，叠加 Yuma Consensus 对离群共谋的裁剪。

---
## 5. L0–L4 五层自动化验证漏斗

所有验证者（Validator）对同一 Epoch 的提交执行同一套**确定性、可复算**的漏斗。任一层硬闸门失败即 `G_k = 0`，并终止后续评分（同时触发 `b_sub` 没收，见 §5.7）。整体通过条件：

$$G_{\text{all}} = G_{\text{schema}} \cdot G_{\text{novel}} \cdot G_{\text{phys}} \cdot G_{\text{sem}} \in \{0, 1\}$$

### 5.1 L0 — Schema & Engine Load Gate（$G_{\text{schema}} \in \{0, 1\}$）

**目标**：拒绝「不是资产」或「引擎装不进去」的东西，产生合法的「商品定义」。

| 检查项 | 判定标准 |
|---|---|
| 容器结构 | 合法 VRM 1.0 / GLB / FBX 结构，扩展与版本头一致 |
| 资源完整性 | 0 个破损 shader、0 个缺失贴图（依赖图闭包校验） |
| 人体尺度 | 身高 $h \in [1.45\text{ m}, 1.85\text{ m}]$ |
| 静止姿态 | 合法 T-pose / A-pose rest state（骨骼朝向与关节零点一致） |

全部通过则 $G_{\text{schema}} = 1$；任一失败则 $G_{\text{schema}} = 0$，并没收该笔 `b_sub`。

### 5.2 L1 — Commit-Reveal & Anti-Plagiarism Topology Gate（$G_{\text{novel}} \in \{0, 1\}$）

**两步协议（Commit-Reveal）**：

1. **Commit**：矿工仅上链 `commit = H(asset_bundle ∥ nonce ∥ miner_hotkey)` 与质押，不暴露资产。
2. **Reveal**：在 reveal 窗口内公开 `asset_bundle`、`nonce`。链上重算哈希必须与 commit 一致，否则视为无效提交。

这一步切断内存池偷看与**前抢（front-running）**：在 commit 阶段，攻击者看不到任何可用于抄袭或抢先提交的内容。

**多模态指纹（Multi-modal Fingerprint）**：

$$\text{FP} = \big(\text{MeshSpectralHash},\ \text{SkeletonStructureHash},\ \text{MultiViewPHash}\big)$$

- **Mesh Spectral/Topology Hash**：Laplacian 谱（特征值分布）+ 拓扑（顶点/边/面邻接签名）编码。
- **Skeleton Structure Hash**：55 骨层级、长度比、关节链签名。
- **Multi-View pHash**：固定 8 视角渲染图的感知哈希。

**规则 A：对非白名单公开语料库（商业 rip / 素材库）**

$$s_{\text{pub}} > \tau_{\text{pub}} = 0.85 \ \Rightarrow\ G_{\text{novel}} = 0$$

并触发 **Plagiarism Stake Slash**：$\lambda_{\text{plag}} = 0.30$（扣除矿工质押的 30%）+ **bond burn**（`b_sub` 直接销毁）。白名单基模（CC0 / zipzippipe 衍生）必须声明谱系，且**只按净增量质量计分**（baseline 相似部分不计分）。
**规则 B：对同 Epoch 同伴提交（区分「晚到副本」与「同窗口女巫簇」）**

规则 B 只处理**同一 commit 窗口内**互相高度相似的提交。判定顺序固定：先按 commit 时间戳排序，再聚类，再定罚。

1. **严格晚到副本（Late Copy）：直接拒收，原版不受罚。** 若提交 $j$ 与更早提交 $i$ 满足 $s_{\text{peer}} > 0.88$ 且 $t_{\text{commit},j} > t_{\text{commit},i}$，则 $j$ 判为副本：$G_{\text{novel},j} = 0$，没收 $b_{\text{sub}} = 8.0\ \alpha$；原版 $i$ 保持单体簇 $m_i = 1$，$\Phi_{\text{sybil}}(1) = 1$，**不被稀释**。
2. **同窗口女巫簇（Simultaneous Sybil Cluster）：按簇计罚。** 仅当 $s_{\text{peer}} > 0.88$ 的提交之间**不存在可区分的先后顺序**（同一区块 / 同一时间戳桶内并发提交，无法指向一个更早的干净原始版），才聚成簇 $C_i$，规模 $m_i = |C_i|$，簇内每个成员施加：

   $$\Phi_{\text{sybil}}(m_i) = m_i^{-\gamma}, \quad \gamma = 1.5, \quad \Phi_{\text{sybil}}(1) = 1 \ (\text{单体不罚})$$

   线性叠加下 $\sum_{k \in C_i} S_k^\beta = m\,(m^{-\gamma}S_{\text{raw}})^\beta = m^{1-\gamma\beta} S_{\text{raw}}^\beta$ 且 $\gamma\beta = 3.75$，故簇的总发射份额按 $m^{-2.75}$ 收缩（见 §6.3、§7 向量 4）。
3. **抗栽赃保证**：复制已公开资产无法把罚则推给诚实者——更早者保持 $m = 1$，复制者自己在 L1 被拒并损失 `b_sub`；这是协议规则，不依赖审查者判断动机。

通过则 $G_{\text{novel}} = 1$。

### 5.3 L2 — Headless Unity/Engine Kinematic & Physics Stress-Test（$G_{\text{phys}} \in \{0, 1\}$, $Q_{\text{tech}} \in [0, 1]$）

在**无头引擎沙箱（headless engine sandbox）**中以固定时间步长跑 **4 个标准化确定性动画片段**：

| 片段 | 压力点 |
|---|---|
| Idle | 基线蒙皮、轻微发丝摆动 |
| Sprint & Jump | 大位移与落地冲击下的裙摆 / 发丝过冲 |
| 360° High-Velocity Spin | 高速旋转下的物理爆炸与穿模 |
| Stylized Dance / Sword-Swing | 多关节联动、武器与服饰互穿 |

**硬闸门红线（Hard-Gate Redlines）**——任一失败即 $G_{\text{phys}} = 0$ 并没收 `b_sub`：

- Humanoid 55 根必需骨全部映射：$B_{\text{rig}} = 1.0$；最大关节扭转异常 $\theta_{\text{twist}} \le 15^\circ$；孤立 / 无权重顶点比例 $u_{\text{orphan}} \le 0.5\%$。
- 动态 SpringBone / MagicaCloth 穿模体积比：$\rho_{\text{clip}} \le \rho_{\max} = 0.025$（2.5% 硬切；精英工艺 $< 0.2\%$）；零 NaN / 物理爆炸帧。
- 必选 BlendShape（Blink L/R、Visemes A/I/U/E/O、Joy/Angry/Sorrow/Surprised 共 11 键）：$B_{\text{expr}} = 1.0$。
- 移动端性能预算：三角面 $T \le 35{,}000$、DrawCall $D \le 8$、贴图 VRAM $\le 32\text{ MB}$。

**连续技术质量分**（仅当 $G_{\text{phys}} = 1$ 时计算）：

$$Q_{\text{tech}} = \text{clip}_{[0,1]}\!\left(0.40 \cdot e^{-\rho_{\text{clip}} / 0.005} + 0.25 \cdot \left(1 - \frac{\max(0, T - 15000)}{20000}\right) + 0.20 \cdot B_{\text{ARKit52}} + 0.15 \cdot \left(1 - \frac{\max(0, D - 2)}{6}\right)\right)$$

读法：物理穿模 `ρ_clip` 权重最高（0.40，以 `0.005` 为尺度指数衰减），网格预算（0.25）、ARKit 52 表情完备度（0.20）、DrawCall 合批（0.15）依次。

### 5.4 L3 — 360° Multi-View Semantic & Stylized Consistency（$G_{\text{sem}} \in \{0, 1\}$, $Q_{\text{sem}} \in [0, 1]$）

渲染 **8 个标准视角**（前 / 后 / 左 / 右 + 4 个仰俯视角 + 面部特写），评估：

- **Prompt Adherence** $S_{\text{prompt}}$：程序化缝合题的各要素命中度（部件级检测：服饰、配饰、武器、发型、色板）。
- **360° Back-to-Front Consistency** $S_{\text{360}}$：背面与正面在纹理 / 几何上的连续度（击杀「只做正面」的懒人 facade）。
- **Stylized Cel/Anime Aesthetic Consistency** $S_{\text{style}}$：赛璐璐 / 二次元审美一致性（线宽、色阶、比例风格）。

$$Q_{\text{sem}} = 0.45 S_{\text{prompt}} + 0.35 S_{\text{360}} + 0.20 S_{\text{style}}$$

硬切：$S_{\text{360}} < 0.65$ 或 $S_{\text{prompt}} < 0.60 \Rightarrow G_{\text{sem}} = 0$。

### 5.5 L4 — Double-Blind Aesthetic Elo + Honeypot Calibrated Consensus（$Q_{\text{aes}} \in [0, 1]$）

仅 $G_{\text{all}} = 1$ 的资产进入 L4：在质押验证者 / 策展人（Validators / Curators）之间进行**双盲成对 Elo 对局**（双方身份与作者隐藏）。

**蜜罐陷阱（Honeypot Traps，$\eta = 15\%$ 对局）**：已知优质资产 vs 故意损坏的陷阱资产（3 眼 / 缺肢 / 破洞网格）。

验证者蜜罐准确率 $A_v \in [0, 1]$：

$$A_v < 0.90 \ \Rightarrow\ w_v = 0, \qquad \Delta \text{Stake}_v = -\lambda_{\text{hp}}(1 - A_v)\,\text{Stake}_v, \quad \lambda_{\text{hp}} = 0.25$$

并与 Bittensor **Yuma Consensus** 的离群裁剪叠加，压制共谋验证者的极端票。

加权 Elo 评分 $R_i$ 经 sigmoid 映射到 $[0,1]$：

$$Q_{\text{aes}, i} = \frac{1}{1 + e^{-(R_i - 1500)/200}}$$

### 5.6 复合矿工分与幂律发射

$$S_i = G_{\text{all}, i} \cdot \Phi_{\text{sybil}}(m_i) \cdot \left(0.45 Q_{\text{tech}, i} + 0.25 Q_{\text{sem}, i} + 0.30 Q_{\text{aes}, i}\right)$$

**Epoch 发射分配**：$E_{\text{total}} = 1000.0\ \alpha$ / epoch

| 流向 | 比例 | 金额 |
|---|---|---|
| Miners | 41% | $E_{\text{miner}} = 410.0\ \alpha$ |
| Validators | 41% | $E_{\text{val}} = 410.0\ \alpha$ |
| Subnet Owner / Ecosystem Treasury | 18% | $E_{\text{owner}} = 180.0\ \alpha$ |

**反 DoS 保证金**：每次提交 $b_{\text{sub}} = 8.0\ \alpha$（$G_{\text{all}} = 1$ 全额退还；任一硬闸门 L0/L1/L2/L3 失败则没收，抑制算力耗竭式刷单）。

**幂律锐化**（$\beta = 2.5$ 凸性赢家放大）：

$$\text{Reward}_i = \frac{S_i^{\beta}}{\sum_j S_j^{\beta}} \cdot E_{\text{miner}}, \qquad \text{NetProfit}_i = \text{Reward}_i - \text{BondForfeit}_i - \text{Slash}_i - \text{ComputeCost}_i$$

**女巫簇的幂律塌缩**：同一簇内每个成员先各自乘 $\Phi_{\text{sybil}}(m)$，再各自做 $\beta$ 次幂，故整簇分子为 $m\,(m^{-\gamma}S_{\text{raw}})^{\beta} = m^{1-\gamma\beta} S_{\text{raw}}^{\beta}$；取 $\gamma = 1.5$、$\beta = 2.5$ 得 $1 - \gamma\beta = -2.75$，即簇的总发射份额相对单个诚实质押体按 $m^{-2.75}$ 收缩（§6.3 数值示例）。

$\beta > 1$ 意味着质量领先者的份额被非线性放大：分数差 10% → 奖励差约 $1.10^{2.5} \approx 1.27$ 倍。这迫使矿工诚实竞争「工艺质量」，而非在低维度上刷数量。

### 5.7 通过 / 失败的资金流汇总

| 结果 | `b_sub` | Slash | 是否能拿奖励 |
|---|---|---|---|
| $G_{\text{all}} = 1$ | 退还 | 无 | 按 $S_i$ 参与幂律分配 |
| L0 / L2 / L3 硬闸门失败 | **没收（bond burn）** | 无 | 否 |
| L1 抄袭（$s_{\text{pub}} > 0.85$） | **没收** | $-\lambda_{\text{plag}} \cdot \text{Stake} = -0.30 \cdot \text{Stake}$ | 否 |
| L1 女巫簇 | 退还（提交合法） | 无 | 是，但被 $\Phi_{\text{sybil}}$ 摊薄 |

---

## 6. 数值推演：诚实精英矿工 vs 穿模作弊者 vs 女巫克隆者

固定一个 Epoch 场景：共 100 个有效提交（均为 $G_{\text{all}}=1$），另加 1 名作弊者与 3 人克隆簇。`E_miner = 410.0 α`，`β = 2.5`，`b_sub = 8.0 α`。

### 6.1 Miner H — 诚实精英（Honest Elite）

- 特征：`ρ_clip = 0.001`（0.1% 穿模）、`T = 15,000`、`B_ARKit52 = 1.0`、`D = 2`、`S_prompt = 0.95`、`S_360 = 0.95`、`S_style = 0.92`、`R = 1650`、单体簇（`m = 1`）。

计算：

$$Q_{\text{tech}} = 0.40 e^{-0.2} + 0.25 \cdot 1 + 0.20 \cdot 1.0 + 0.15 \cdot 1 \approx 0.40 \times 0.8187 + 0.60 \approx 0.9275$$

$$Q_{\text{sem}} = 0.45(0.95) + 0.35(0.95) + 0.20(0.92) = 0.4275 + 0.3325 + 0.1840 = 0.9440$$

$$Q_{\text{aes}} = \frac{1}{1 + e^{-(1650-1500)/200}} = \frac{1}{1 + e^{-0.75}} \approx 0.6792$$

$$S_H = 1 \cdot 1 \cdot (0.45 \times 0.9275 + 0.25 \times 0.9440 + 0.30 \times 0.6792) = 0.4174 + 0.2360 + 0.2038 \approx 0.8572$$

### 6.2 Miner C — 穿模作弊者（Clipping Cheater）

- 特征：正面好看，裙摆物理没调，`ρ_clip = 0.061`（6.1%）。
- 在 $\rho_{\text{clip}} = 0.061 > \rho_{\max} = 0.025$ 时触发 L2 硬闸门：$G_{\text{phys}} = 0 \Rightarrow G_{\text{all}} = 0 \Rightarrow S_C = 0$。
- 经济：`Reward_C = 0`，`b_sub = 8.0 α` 没收，`ComputeCost_C > 0`。

$$\text{NetProfit}_C = 0 - 8.0 - 0 - c_C < 0$$

### 6.3 Miners S1–S3 — 女巫克隆者（Sybil Cloner）

- 特征：$m = 3$ 个扰动变体在**同一 commit 窗口并发**提交，无法指向更早的干净原版（若能指向，按 §5.2 规则 B 第 1 条，晚到者直接拒收、原版不受罚）。质量与 H 同级，$S_{\text{raw}} = 0.857125$。
- 女巫惩罚：$\Phi_{\text{sybil}}(3) = 3^{-1.5} \approx 0.19245$；每个克隆 $S_{S_k} = 0.857125 \times 0.19245 \approx 0.164954$。
- 各自的 $S$ 直接相加：$3 \times 0.164954 = 0.494862 < S_H = 0.857125$，线性求和时已低于单只诚实矿工。
- 真正决定收益的是**发射份额**，幂律 $\beta = 2.5$ 逐提交作用后再求和：

  $$\sum_{k=1}^{m} S_k^{\beta} = m \cdot \left(m^{-\gamma} S_{\text{raw}}\right)^{\beta} = m^{1 - \gamma\beta} S_{\text{raw}}^{\beta} = m^{1 - 3.75} S_{\text{raw}}^{2.5} = m^{-2.75} S_{\text{raw}}^{2.5}$$

  于是簇的幂和相对单个诚实原版的**塌缩因子**为 $\text{Collapse}(m) = m^{-2.75}$，且在 §6.4 的池子里乘以该提交的归一化份额后仍是同一个比值：

  $$\frac{\sum_{k=1}^{m} S_k^{\beta} / Z}{S_H^{\beta} / Z} = m^{-2.75}: \qquad \text{Collapse}(3) = 3^{-2.75} \approx 0.048744$$

- 与 §6.4 实测一致：$3 \times 0.011051 / 0.680156 = 0.033152 / 0.680156 = 0.04874$，与 $3^{-2.75} = 0.048744$ 的差仅来自 $S^{2.5}$ 四位小数的舍入。
- 结论：女巫簇发射份额按 $m^{-2.75}$ 塌缩，而成本按 $m$ 线性增长，$m$ 越大越亏。

### 6.4 归一化后的奖励（100 个普通提交 $S = 0.50$、1 个 H、3 个同簇 S）

先算幂（$\beta = 2.5$）：

| 提交 | 数量 | $S$ | $S^{2.5}$ |
|---|---|---|---|
| 普通 | 100 | 0.500000 | 0.176777 |
| H | 1 | 0.857125 | 0.680156 |
| 每个 S | 3 | 0.164954 | 0.011051 |

总和：$100 \times 0.176777 + 0.680156 + 3 \times 0.011051 = 17.6777 + 0.6802 + 0.0332 = 18.3910$

克隆簇的幂和占比：$3 \times 0.011051 = 0.033152$，精确值 $3^{-2.75} \times S_H^{2.5} = 0.033129$；比值 $0.033152 / 0.680156 = 0.04874$，即全精度下的 $3^{-2.75} = 0.048744$。

| 角色 | 份额 | Reward（α） | 净收益（α） |
|---|---|---|---|
| H | $0.680156 / 18.3910 = 3.698\%$ | $\approx 15.163$ | $15.163 - c_H$（8.0 全额退还） |
| 每个 S | $0.011051 / 18.3910 = 0.0601\%$ | $\approx 0.246$ | $\approx 0.246 - c_S$ |
| 簇合计（3 个） | $0.033152 / 18.3910 = 0.180\%$ | $\approx 0.739$ | $\approx 0.739 - 3c_S$ |
| 普通（单个） | $0.176777 / 18.3910 = 0.961\%$ | $\approx 3.941$ | $\approx 3.941 - c_{\text{norm}}$ |
| C | — | $0$ | $-8.0 - c_C < 0$ |

**结论**：诚实精英 H 的单次收益约为单个克隆体的 **62 倍**（$15.163 / 0.246 \approx 61.6$）、约为一个普通提交的 **3.8 倍**；整簇 3 个克隆合计仅约 $0.74\ \alpha$，覆盖不了 3 次提交成本，且随 $m$ 按 $m^{-2.75}$ 继续恶化；穿模作弊者净收益严格为负。

#### 6.5 经验验证：确定性 20-Epoch 模拟（Deterministic Simulator, seed = 42）

白皮书的每个闸门、罚则与发射公式都由独立 Python 模拟器（`sim/mechanism_sim.py`、`sim/run_simulation.py`，与本文公式 1:1 实现）确定性跑 **20 个 Epoch**：同一 cohort（4 名诚实矿工、5 种攻击者、6 名验证者）、`seed = 42`、无随机重采样。**27/27 单元测试通过、29/29 不变量通过**；`sim/SIMULATION_REPORT.md` 与 `sim/sim_results.json` 可复算。

**矿工侧（20 Epoch 累计净收益，α）**：

| 角色 | 类型 | 通过率 | 净收益（α） | ROI | 判定 |
|---|---|---|---|---|---|
| M1_EliteCraft | 诚实 | 100% | **+1884.79** | +336.57% | 正收益 |
| M2_EliteUnity | 诚实 | 100% | **+1797.00** | +320.89% | 正收益 |
| M5_ClippingLazy | 穿模 | 0% | **-280.00** | -233.33% | 每 Epoch 没收 bond |
| M6_Plagiarist | 抄袭 | 0% | **-1440.00** | -1800.00% | 30% 质押罚没 + bond |
| M7_SybilFarm（5 UID） | 女巫 | 100% | **-987.77** | -164.63% | 注册费 + 成本 + `m^-1.5` 塌缩 |
| M8_FrontRunner | 前抢 | 0% | **-260.00** | -260.00% | Commit-Reveal 拒收 + bond |
| M9+V6 联合共谋 | 共谋 | — | **-1096.65**（对比诚实配对） | — | Yuma 裁剪，联合剩余为负 |

**验证者侧（20 Epoch 累计净收益，α）**：

| 角色 | 蜜罐准确率 $A_v$ | 净收益（α） | 判定 |
|---|---|---|---|
| V1–V4 诚实验证者 | 0.950 | +1200.00（V3 为 +1181.06） | 全额分红 |
| V5_LazyRandom | 0.502 | **-688.84** | 20/20 Epoch 权重归零，罚没 248.84 |
| V6_Colluder | 0.948 | +972.84 | 比诚实同伴低 18.61%，Yuma 罚没 |

**女巫簇活体回放（Live Sybil Sweep，单位 α）**：$k = 1$ 为单个诚实提交，$k \ge 2$ 为已注册农场（每 UID 付注册费）；奖励按 $k^{-2.75}$ 塌缩、成本按 $k$ 线性上升：

| $k$ | 1 | 2 | 5 | 10 |
|---|---|---|---|---|
| 农场净收益（α） | **+35.56** | **-20.45** | **-69.39** | **-139.91** |

从 $k = 2$ 起每个农场严格为负并随 $k$ 单调恶化，与 §6.3 的 $m^{-2.75}$ 推导一致。另有 clipping 扫描（`ρ_clip` 由 0 到 0.025 时 `Q_tech` 从 0.93750 平滑降到 0.54019，超过 0.025 立即归零）与蜜罐扫描（`A_v < 0.90` 权重必为 0），作为闸门边界的经验证据。

---

## 7. 六向量对抗攻防矩阵

记攻击者单次提交成本 `c_att`（含 `b_sub = 8.0 α`、算力与时间），成功收益为 `R_win`（上界取 §6.4 中 H 的奖励 $\approx 15.16\ \alpha$）。

### 向量 1：素材抓取 / 抄袭（Asset Scraping / Plagiarism）

- **攻击**：抓取商业模型、素材库或热门 VTuber 模型，改色 / 缩面后提交。
- **防守**：L1 多模态指纹 vs 非白名单公开语料库；`s_pub > 0.85` 触发 `G_novel = 0` + `λ_plag = 0.30` 质押罚没 + bond 销毁。程序化缝合 Prompt 使「有货可搬」的概率极低。
- **经济证明**：被检出时
  $$\mathbb{E}[\text{NetProfit}] = p_{\text{pass}} R_{\text{win}} - (1 - p_{\text{pass}})(b_{\text{sub}} + \lambda_{\text{plag}}\text{Stake}) - c_{\text{att}}$$
  即使 $p_{\text{pass}}$ 明显偏高（例如对商业库抓取可达 0.2），$0.2 \times 15 - 0.8 \times (8 + 0.3 \cdot \text{Stake})$ 在 $\text{Stake} \ge 20$ 时已为负；对热门资产 $p_{\text{pass}} \to 0$ 时必然为负。
- **结论**：$\mathbb{E}[\text{NetProfit}] < 0$。

### 向量 2：前抢 / 抄后提交（Front-Running / Copycatting）

- **攻击**：(a) 从内存池里窥见他人资产后抢先提交；(b) 抄一份已泄露的草稿 / 上一轮资产，踩点提交企图**稀释**原创者。
- **防守（协议级，不依赖人判断）**：
  1. Commit 窗口内只上链 $H(\text{asset\_bundle} \parallel \text{nonce} \parallel \text{miner\_hotkey})$，资产是**密文**；在 reveal 前既无法抄袭，也无法判断内容，真正的内存池前抢**在计算上不可行**（需对哈希做原像攻击）。
  2. 对**严格更晚** commit 的重复提交：$s_{\text{peer}} > 0.88$ 且 $t_{\text{commit},j} > t_{\text{commit},i}$ 时直接 $G_{\text{novel},j} = 0$ 并没收 $b_{\text{sub}} = 8.0\ \alpha$；**更早的诚实提交保持 $m_i = 1$、$\Phi_{\text{sybil}}(1) = 1$，零稀释**。
  3. $\Phi_{\text{sybil}}(m)$ **只**作用于同一窗口、无先后次序的并发近重复簇（见 §5.2 规则 B 第 2 条），因此「抄一个人」产生不了一簇，也触发不了罚则扩散。
- **经济证明**：晚到副本的收益恒为 $0$，成本全额沉没：
  $$\mathbb{E}[\text{NetProfit}_{\text{copy}}] = 0 \cdot R_{\text{win}} - b_{\text{sub}} - c_{\text{att}} = -8.0 - c_{\text{att}} < 0$$
  并发女巫簇的情形归入向量 4（份额按 $m^{-2.75}$ 塌缩）。
- **结论**：$\mathbb{E}[\text{NetProfit}] < 0$；且诚实矿工的期望收益不因被复制而下降。
### 向量 3：正面贴图 / 无绑定穿模 facade & DoS 刷单（Front-Only/Unrigged Clipping Facade & DoS Spam）

- **攻击**：(a) 只做正面，背面糊弄，或者不做骨骼，直接送静态网格；(b) 用大量低质提交打爆验证者算力（compute-exhaustion spam）。
- **防守**：L3 的 `S_360 < 0.65` 硬切杀死 facade；L2 的 55 骨映射、`ρ_clip`、NaN 帧硬切杀死无绑定与穿模；每次提交 `b_sub = 8.0 α` 且失败没收 —— DoS 刷单者每多打一枪就烧掉 8 α。
- **经济证明**：$N$ 次刷单失败的情形
  $$\mathbb{E}[\text{NetProfit}] = -N b_{\text{sub}} - N c_{\text{att}} < 0$$
  攻击者只有一个选择：做出合格资产 —— 那就变成了诚实矿工。
- **结论**：$\mathbb{E}[\text{NetProfit}] < 0$。

### 向量 4：网格扰动女巫刷量（Mesh Perturbation Sybil Farming）

- **攻击**：对手艺同一资产做顶点抖动 / 局部缩放，在同一 commit 窗口生成 $m$ 个高相似变体，以为能拿 $m$ 份奖励。
- **防守**：L1 在同一 commit 窗口内计算 `s_peer`，`> 0.88` 且无先后次序者聚为簇 $C_i$（$m_i = |C_i|$），对簇内每个成员施加 $\Phi_{\text{sybil}}(m_i) = m_i^{-\gamma}$，$\gamma = 1.5$。
- **正确代数（按提交逐项做幂律，再求和）**：每个克隆得 $S_k = m^{-\gamma} S_{\text{raw}}$，于是

  $$\sum_{k=1}^{m} S_k^{\beta} = \sum_{k=1}^{m} \left(m^{-\gamma} S_{\text{raw}}\right)^{\beta} = m \cdot m^{-\gamma\beta} S_{\text{raw}}^{\beta} = m^{1-\gamma\beta} S_{\text{raw}}^{\beta} = m^{1 - 1.5 \times 2.5} S_{\text{raw}}^{2.5} = m^{-2.75} S_{\text{raw}}^{2.5}$$

  簇的发射份额分母中的份额总和与单个诚实原版的比值为 $m^{-2.75}$，严格递减：$\text{Collapse}(2) = 0.1487$、$\text{Collapse}(3) = 0.0488$、$\text{Collapse}(10) \approx 1.78 \times 10^{-3}$。
- **经济证明**：簇的发射份额以 $m^{-2.75}$ 收缩，成本却以 $m$ 线性增长，令整族提交的期望净收益为

  $$\mathbb{E}[\text{NetProfit}_m] = \frac{m^{-2.75} S_{\text{raw}}^{\beta}}{\sum_j S_j^{\beta} + m^{-2.75} S_{\text{raw}}^{\beta}} \, E_{\text{miner}} - m\,(c_{\text{att}} + \text{reg\_fee}) < 0$$

  以 §6.4 池子为例（$Z_{\text{rest}} \approx 18.3578$）：$m = 3$ 时分子 $0.03313$，份额 $0.180\%$，收益 $\approx 0.739\ \alpha$；族成员通过硬闸门，`b_sub` 全部退还，成本按模拟器的单 UID $c_{\text{att}} + \text{reg\_fee} = 10\ \alpha$ 计为 $30\ \alpha$，净收益 $\approx -29.26\ \alpha$。当 $m = 1$（诚实原创）时塌缩项为 $1$，拿到全量份额且只付一次成本——这正是模拟中 M1_EliteCraft（20 Epoch **+1884.79 α**）的路径。
- **结论**：对任意 $m \ge 2$，$\mathbb{E}[\text{NetProfit}] < 0$ 且随 $m$ 加速恶化；唯一免罚的方式是做出 $m = 1$ 的原创。

### 向量 5：随机点票的懒验证者（Lazy Random-Clicking Validators）

- **攻击**：验证者不认真看，随机点 A/B，或认为「反正只看大数」。
- **防守**：15% 蜜罐对局。随机猜测的期望准确率约 0.5，远低于 `A_v < 0.90` 的红线：`w_v = 0` 且 `ΔStake_v = -0.25 (1 - A_v) Stake_v`；叠加 Yuma Consensus 对离群裁切。
- **经济证明**：随机验证者在长跑中几乎必然落入 $A_v < 0.9$：
  $$\mathbb{E}[\Delta \text{Stake}_v] \approx -0.25 \times (1 - 0.5) \times \text{Stake}_v = -0.125 \text{Stake}_v < 0$$
- **结论**：$\mathbb{E}[\text{NetProfit}] < 0$。

### 向量 6：矿工–验证者共谋（Miner-Validator Collusion）

- **攻击**：验证者由矿工自持，对内部资产全投 A、对竞品全投 B。
- **防守**：L4 双盲（身份与作者遮蔽）+ 权重按蜜罐准确率裁剪 + Yuma Consensus 离群裁切 + 质押罚没。要维持高权重，验证者必须先通过蜜罐，而蜜罐资产是已知优质与【故意损坏】的对照，共谋方要么能分辨（那就没有共谋的动机），要么被切权重。
- **经济证明**：共谋需要让 $A_v \ge 0.9$ 才不归零；若强行抬高内部资产，同时被 Yuma 裁切到阴影份额外，则共谋收益
  $$\mathbb{E}[\text{NetProfit}_{\text{collude}}] = p_{\text{yuma}} R_{\text{collude}} - (1 - p_{\text{yuma}})(\text{Stake}_{\text{slash}}) - c_{\text{collude}} < 0$$
- **结论**：$\mathbb{E}[\text{NetProfit}] < 0$。

### 攻防矩阵总览

| # | 攻击向量 | 主要防线 | 等式/系数 | 期望收益 |
|---|---|---|---|---|
| 1 | 素材抓取 / 抄袭 | L1 公开语料指纹 + 白名单谱系 | `τ_pub = 0.85`，`λ_plag = 0.30`，bond burn | < 0 |
| 2 | 前抢 / 抄后提交 | L1 Commit-Reveal（密文不可读）+ 晚到副本直接拒收并没收 `b_sub`，原版保持 `m = 1` | 两阶段哈希承诺 | < 0 |
| 3 | 正面 facade / 无绑定穿模 / DoS 刷单 | L2 硬闸门 + L3 `S_360` + `b_sub` | `ρ_max = 0.025`，`S_360 ≥ 0.65` | < 0 |
| 4 | 网格扰动女巫刷量 | L1 同窗口聚簇 + `Φ_sybil` | `s_peer = 0.88`，`Φ = m^-1.5`，簇幂和按 `m^-2.75` 收缩 | < 0 |
| 5 | 懒验证者随机点票 | L4 蜜罐 + 权重惩罚 + Yuma | `η = 15%`，`A_v < 0.90`，`λ_hp = 0.25` | < 0 |
| 6 | 矿工–验证者共谋 | L4 双盲 + 离群裁切 + 质押罚没 | Yuma 裁切 ≥ 中位数 | < 0 |

---

## 8. 架构图

### 8.1 端到端子网架构（End-to-End Subnet Architecture）

```mermaid
flowchart LR
    subgraph Clients["需求侧 Clients (Client Demand)"]
        Studio["Game Studios / Indie Gacha"]
        Vtuber["VTubers / Web3 Brands"]
        ApiClient["B2B Rig Audit API"]
    end

    subgraph MineSide["矿工侧 Miners (Supply)"]
        MmdModder["MMD Modders"]
        UnityTA["Unity Technical Artists"]
        AI3D["AI 3D Workflow Builders"]
        Sdk["CLI + Unity Plugin Miner SDK (Zero Friction)"]
    end

    subgraph Chain["Bittensor Subnet"]
        Synapse["Synapse: RigSubmission (Miner to Validator)"]
        CR["L1 Commit-Reveal"]
        ValSyn["Synapse: RigScore (Validator to Chain)"]
        AlphaPool["dTAO Alpha Pool"]
    end

    subgraph Verify["验证管线 Validators (L0 to L4)"]
        L0["L0 Schema Gate (Load)"]
        L1["L1 Novelty Gate (Commit Reveal)"]
        L2["L2 Headless Physics Test (Unity Sandbox)"]
        L3["L3 Multi-View Semantics (8 Views)"]
        L4["L4 Double-Blind Elo + Honeypot (15%)"]
        Score["Composite Score + Power-Law Emission (beta 2.5)"]
    end

    subgraph Eco["生态 Ecosystem (Partners)"]
        TauHQ["Tau-HQ Mascot"]
        ZipPipe["zipzippipe + VRM 1.0 Whitelist (Open Source)"]
        Federation["Bittensor Federation Hubs"]
    end

    Studio --> ApiClient
    Vtuber --> ApiClient
    MmdModder --> Sdk
    UnityTA --> Sdk
    AI3D --> Sdk
    Sdk --> Synapse
    Synapse --> CR
    CR --> L0
    L0 --> L1
    L1 --> L2
    L2 --> L3
    L3 --> L4
    L4 --> Score
    Score --> ValSyn
    ValSyn --> AlphaPool
    ApiClient --> AlphaPool
    Eco --> CR
    Federation --> Sdk
```

### 8.2 Epoch 提交与验证时序（Commit-Reveal & L0–L4 Verification Sequence）

```mermaid
sequenceDiagram
    autonumber
    participant M as Miner
    participant S as Subnet Synapse
    participant V as Validator
    participant G as Headless Engine Sandbox
    participant C as Curators
    participant T as Treasury

    M->>S: commit hash of asset + nonce + hotkey, plus b_sub 8.0 alpha
    Note over M,S: Commit phase: asset hidden from mempool
    M->>S: reveal asset bundle with nonce
    S->>S: verify hash equals commit
    S->>V: dispatch revealed bundle
    V->>V: L0 Schema Gate
    alt L0 fail
        V-->>M: G_schema = 0, forfeit b_sub
    else L0 pass
        V->>V: L1 Fingerprint vs public corpus and peers
        alt plagiarism or whitelist violation
            V-->>M: G_novel = 0, slash 0.30 stake, burn bond
        else novel
            V->>G: run Idle, SprintJump, Spin360, Dance clips
            G-->>V: rho_clip, bone map, blendShapes, tris, drawCalls
            alt L2 hard gate fail
                V-->>M: G_phys = 0, forfeit b_sub
            else L2 pass
                V->>V: compute Q_tech
                V->>V: L3 render 8 views, S_prompt, S_360, S_style
                alt L3 cutoff fail
                    V-->>M: G_sem = 0, forfeit b_sub
                else L3 pass
                    V->>V: compute Q_sem
                    V->>C: L4 double-blind Elo pairs plus 15 percent honeypots
                    C-->>V: weighted Elo R_i
                    V->>V: compute Q_aes and composite score S_i
                    V->>S: set weights for Yuma Consensus
                    S->>T: split 410 miners, 410 validators, 180 owner
                end
            end
        end
    end
```

### 8.3 Bittensor dTAO 与 Federation 经济飞轮（Economic Flywheel）

```mermaid
flowchart TD
    Pay["Paying Customers: studios, VTubers, Web3 brands (Demand)"]
    Rev["B2B Revenue + Asset Sales (Cash)"]
    Buy["Buy back and deepen AnimaRig Alpha pool (dTAO)"]
    Emit["Higher Emission and Demand for alpha (Reward)"]
    Talent["Top MMD modders, Unity TAs, AI 3D builders (Supply)"]
    Quality["Higher rig quality and lower cost (Craft)"]
    More["More paying customers"]
    Hubs["Federation Hubs: China and Asia builder communities (Talent)"]
    Onboard["Zero-friction CLI and Unity Plugin onboarding (SDK)"]

    Pay --> Rev
    Rev --> Buy
    Buy --> Emit
    Emit --> Talent
    Talent --> Quality
    Quality --> More
    More --> Pay
    Hubs --> Onboard
    Onboard --> Talent
    TauHQ["Tau-HQ public showcase (Showcase)"] --> Pay
    ZipPipe["zipzippipe and VRM 1.0 open source whitelist (Base Models)"] --> Talent
```

> Mermaid 约定：所有含括号 / 方括号 / 特殊字符的标签均已加双引号包裹，标签内无 HTML 标签。

---

## 9. Bittensor 技术映射

| Bittensor 原语 | AnimaRig 的具体用法 |
|---|---|
| **Synapse** | `RigSubmission`（矿工→验证者：commit / reveal 元数据与资产引用）；`RigScore`（验证者→链：`G_k` 闸门结果、`Q_tech/Q_sem/Q_aes`、权重）|
| **Miner** | 提交 `.vrm` / `.fbx` + 授权谱系的 TA / 改模师；由 CLI 或 Unity Plugin 驱动 |
| **Validator** | 运行 L0–L4 的审计节点（无头 Unity 沙箱 + 指纹库 + 渲染评分器）；同时兼 Curator 角色参与双盲 Elo |
| **Yuma Consensus** | 对各验证者的 `Q_aes` 与 `G_k` 取共识，裁剪离群值，防止少数共谋节点操盘 |
| **dTAO Alpha Pool** | B2B 收入回购 / 加深 α 池；`E_total = 1000 α` 拆分 41/41/18；`E_miner` 按幂律分给矿工 |
| **Federation** | 本地化开发者 / 学生 hub 招募与培训，作为矿工与策展人的常驻入口 |

### 9.1 合约与链上数据

- **质押**：矿工 `τ` / `α` 质押，与 `λ_plag = 0.30` 挂钩的罚没额度上限。
- **提交记录**：`commit_hash`、`reveal_block`、`earliest_valid_ts`、`G_k`、`S_i`、`Reward_i`、`NetProfit_i`。
- **验证者记录**：`A_v`（蜜罐准确率）、`w_v`、`ΔStake_v`。
- **审计报告**：每个 `G_all = 1` 的资产附带 L0–L4 报告（JSON），可被买家与外部复算。

---

## 10. 孵化路线图（6 个月执行计划）

三阶段、六个月，每个阶段都有可验收的交付物与判据；资金与人力按阶段解锁，不等全部完成再验收。

| 阶段 | 时间 | 交付物 | 验收标准 |
|---|---|---|---|
| **Phase 1 — Audit Engine MVP** | 第 1–2 月 | 无头 L0–L3 审计引擎 MVP；Tau-HQ 参考管线；Unity Exporter CLI | 对真实改模资产输出完整 L0–L3 报告（`ρ_clip`、`θ_twist`、`u_orphan`、`T`、`D`、`S_360`）；Tau-HQ 走通参考管线；CLI 一键导出 `.vrm` / `.glb` 审计包 |
| **Phase 2 — Testnet Rig-Off** | 第 3–4 月 | Bittensor 测试网激励性 Rig-Off；Commit-Reveal + L4 蜜罐 Elo 上线；Federation China/Asia hub 招募 | ≥30 名 MMD / Unity 矿工完成真实提交；Commit-Reveal 与 L4 蜜罐在测试网真实运行；罚没与 `b_sub` 真实执行并留痕 |
| **Phase 3 — Mainnet Launch** | 第 5–6 月 | Mainnet dTAO 子网上线（41/41/18 发射）；B2B Continuous Rig Audit API 试点 | 41/41/18 发射在链上生效；与 ≥3 家独立游戏 / VTuber 工作室签署 API 试点并产生首笔审计收入 |

每个里程碑都以**线上真实执行证据**为准：真实质押、真实罚没、真实验证者权重变化、真实客户审计订单；WebGL 控制台与 Python 模拟器只负责在 Phase 1 之前证明机制逻辑，不替代线上验收。

---

## 11. 附录：符号表

| 符号 | 含义 | 取值 / 公式 |
|---|---|---|
| $G_{\text{schema}}$ | L0 结构闸门 | $\{0,1\}$ |
| $G_{\text{novel}}$ | L1 新颖性闸门 | $\{0,1\}$ |
| $G_{\text{phys}}$ | L2 物理闸门 | $\{0,1\}$ |
| $G_{\text{sem}}$ | L3 语义闸门 | $\{0,1\}$ |
| $G_{\text{all}}$ | 复合闸门 | $G_{\text{schema}} \cdot G_{\text{novel}} \cdot G_{\text{phys}} \cdot G_{\text{sem}}$ |
| $s_{\text{pub}}$ | 与公开语料相似度 | 阈值 $\tau_{\text{pub}} = 0.85$ |
| $s_{\text{peer}}$ | 与同伴相似度 | 阈值 $0.88$ |
| $m_i$ | 簇规模 | $|C_i|$ |
| $\Phi_{\text{sybil}}$ | 女巫拥挤惩罚 | $m_i^{-\gamma}$，$\gamma = 1.5$ |
| $\lambda_{\text{plag}}$ | 抄袭罚没系数 | $0.30$ |
| $\lambda_{\text{hp}}$ | 蜜罐罚没系数 | $0.25$ |
| $\eta$ | 蜜罐对局比例 | $15\%$ |
| $B_{\text{rig}}$ | 必需骨映射率 | 必须 $= 1.0$ |
| $\theta_{\text{twist}}$ | 最大关节扭转异常 | $\le 15^\circ$ |
| $u_{\text{orphan}}$ | 孤点率 | $\le 0.5\%$ |
| $\rho_{\text{clip}}$ | 穿模体积率 | 硬切 $\rho_{\max} = 0.025$ |
| $B_{\text{expr}}$ | 必选表情完备度 | $= 1.0$（11 键）|
| $B_{\text{ARKit52}}$ | ARKit 52 完备度 | 加分项 |
| $T$ | 三角面数 | $\le 35{,}000$ |
| $D$ | DrawCall | $\le 8$ |
| $Q_{\text{tech}}$ / $Q_{\text{sem}}$ / $Q_{\text{aes}}$ | 连续分 | §5.3 / §5.4 / §5.5 |
| $S_i$ | 复合矿工分 | §5.6 |
| $\beta$ | 幂律锐化 | $2.5$ |
| $b_{\text{sub}}$ | 反 DoS 保证金 | $8.0\ \alpha$ |
| $E_{\text{total}}$ | Epoch 总发射 | $1000.0\ \alpha$ |
| $E_{\text{miner}}/E_{\text{val}}/E_{\text{owner}}$ | 发射拆分 | $410.0 / 410.0 / 180.0\ \alpha$ |

---

*AnimaRig（灵骨子网） · Bittensor & Federation Ideathon 2026 · Whitepaper v1.1*
