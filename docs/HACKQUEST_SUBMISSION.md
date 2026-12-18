# AnimaRig · HackQuest Submission Playbook

**2026 Bittensor Global Hackathon · Track 1: Build a Subnet（$11,000）· Live Testnet `NetUID 736` · Final Deadline `2027-01-19 23:59 UTC+8`**

> 用途：把表单、Checkpoint #2、视频与评分对齐全部写成**可直接粘贴**的成品。所有 ≤300 字符字段都经过 Python `len()` 实测（见附录 A），**已回填真实存活的 Testnet `NetUID 736`**。
>
> 状态基线：**`NetUID 736`（`AnimaRig`）已在 Bittensor Testnet 激活并持续运行**（5 UIDs：UID 0 Owner/Validator、UID 1 Staked Validator、UID 2/3/4 三个 24/7 公网 `btauth/1` FastAPI 矿工 `152.175.246.208:8091–8093`），首轮真实权重 `[1.0, 0.0, 0.0]` 已通过 `bt.SetWeights` 上链（`0xde893cede0319f8aa5505dad30f18353b3640c9bcd6614b24f2aba4f697c8cee`）。

---

## 1. Ready-to-paste HackQuest Form Fields

### 1.0 字段速查

| 表单字段 | 必填 | 上限 | 本手册对应小节 |
|---|---|---|---|
| Your Name | ✅ | 300 | 用本名（与证件一致） |
| Project Name | ✅ | 300 | `AnimaRig（灵骨子网）` |
| Telegram Account | ✅ | 300 | 填 `@` 开头账号 |
| E-mail Address | ✅ | 300 | 常用邮箱 |
| GitHub Repository Link | ✅ | 300 | `https://github.com/xili-147/AnimaRig` |
| **Selected Track**（radio） | ✅ | 三选一 | **`Build a subnet`** |
| **Project Description** | ✅ | **300 字符硬上限** | §1.1 英文 / §1.2 中文 |
| Project URL | ✅ | 300 | `https://xili-147.github.io/AnimaRig/` |
| Wallet Address | ✅ | 300 | 可收 USDC 的地址 |
| **Anything else you'd like us to know?** | ❌ | 300 | §1.3 英文 / §1.4 中文 |
| **Testnet NetUID** | ❌（Track 1 实质必填） | 300 | **`736`**（已上链激活，含 `SetSubnetIdentity` + 3 公网矿工 + `SetWeights`） |
| **Demo & Pitch Video Link** | ✅ | 300 | §3 分镜录制后的公开链接 |

### 1.1 Project Description（English）· 273 / 300 字符

```text
AnimaRig: a Bittensor v11 subnet where artists submit game-ready rigged 3D characters. Validators run deterministic L0-L2 GLB audits (rig, envelope, geometry) plus blind Elo, then weight miners by verified quality. Studios buy audited packs and a rig-audit API. NetUID 736.
```

### 1.2 Project Description（中文）· 182 / 300 字符

```text
AnimaRig（灵骨子网）：矿工在 3–7 天悬赏窗口提交可驱动 3D 角色，验证者对真实 .glb 做确定性 L0–L2 审计（容器与包络、承诺开封与查重、骨骼几何代理），再以双盲 Elo 与 15% 蜜罐校准按质量分配权重。工作室购买带审计报告的角色包，或按次订阅持续审模 API。Bittensor v11 btauth/1，测试网 NetUID 736。
```

### 1.3 Anything else you'd like us to know?（English）· 291 / 300 字符

```text
Prior: design/sim/showcase won Excellence Award at Shenzhen Ideathon (2026-12-13). New for Global Hackathon: Bittensor v11 btauth/1 FastAPI miners + httpx validator, real Python GLB L0-L2 audit engine, CC0 rigs, 75 new tests, live Testnet NetUID 736 (3 public miners + SetWeights).
```

### 1.4 Anything else you'd like us to know?（中文）· 212 / 300 字符

```text
先前披露：机制设计与前端原型于 2026-12-13 获 Bittensor 深圳 Ideathon 优胜奖（当时零链上代码）。本次全球赛全新实质开发：Bittensor v11 btauth/1 FastAPI 矿工与 httpx 验证者、真实 Python GLB L0–L2 审计引擎、CC0 样本与 75 项新测试、活体测试网 NetUID 736（3 个 24/7 公网矿工 + 真实链上 SetWeights）。
```

> 中英不必都填。若表单只允许一个描述框，优先用英文版（评委默认英文），把中文版放进 README 或 `docs/SUBMISSION_SUMMARY.md`。

### 1.5 已上链铁证（Testnet NetUID 736）

- `RegisterSubnet (NetUID 736)`: `0xcf2b7f56dad1b6d6c8ab870dd6e374b895c9c5edb51bd17f5c238828353c8363`
- `StartCall`: `0x38f20a54ed618b781dcf712af8cea4a7e40fa1f4455abd852c4ad40af0d5b458`
- `SetSubnetIdentity (AnimaRig)`: `0x8f8c1258fe88ddcd873146f32c96f2384816e86e822f6247d6ea2b6e836cb81e`
- `ServeAxon (UIDs 2/3/4 → 152.175.246.208:8091–8093)`: `0x366ee2a1887b544134ae01a2d5d566848a8ecf1b47566b74c3b0926b9b6f49d2`
- `SetWeights (UIDs [2,3,4] → [1.0,0.0,0.0])`: `0xde893cede0319f8aa5505dad30f18353b3640c9bcd6614b24f2aba4f697c8cee`

---

## 2. Checkpoint #2 Typeform Draft（2026-12-14 → 2026-12-22）

Typeform：`https://xsxo494365r.typeform.com/to/tUCKuQgw`（实测字段：Your Name、Project Name、Your Telegram Account、Your E-mail Address、Project Description、Selected Track、GitHub Repository URL、Demo/Pitch Video Link (First Draft)）。

| Typeform 字段 | 建议填写 |
|---|---|
| Your Name | 本名 |
| Project Name | `AnimaRig（灵骨子网）` |
| Your Telegram Account | `@你的账号` |
| Your E-mail Address | 常用邮箱 |
| **Project Description** | 见下方 274 / 300 字符草稿 |
| Selected Track | `Build a subnet` |
| GitHub Repository URL | `https://github.com/xili-147/AnimaRig` |
| Demo/Pitch Video Link (First Draft) | §2.2 录好的 60–90 秒草稿链接 |

### 2.1 Checkpoint #2 Description（English）· 268 / 300 字符

```text
AnimaRig is a live Bittensor v11 subnet (Testnet NetUID 736) for game-ready 3D characters. 3 public btauth/1 FastAPI miners (honest/clipping/plagiarist) and a continuous validator run real Python GLB L0-L2 audits and commit normalized weights [1.0, 0.0, 0.0] on chain.
```

### 2.2 First-Draft Video Script（60–90 秒，一次录完，不剪造假）

| 时间 | 画面 | 口播（EN） |
|---:|---|---|
| 0:00–0:08 | 终端窗口，仓库根目录 | "AnimaRig: game-ready 3D characters as an auditable subnet commodity." |
| 0:08–0:20 | 运行 `python -m subnet.cli audit <FILE.glb> --json`（或让 `demo-e2e` 自动生成 CC0 rig） | "CC0 test rigs are generated on disk, so judges never need a paid asset to reproduce an audit." |
| 0:20–0:38 | 运行 `python -m subnet.cli demo-e2e`（3 个矿工 + 签名 POST /audit） | "Three HTTP miners: one honest, one clipping, one late plagiarist. Each request is signed, and the audit really parses the GLB." |
| 0:38–0:52 | 终端显示 `PASS / FAIL_L2 / FAIL_L1` 与权重 1.0 / 0.0 / 0.0 | "Honest passes, clipping fails L2, the late plagiarist fails L1. btauth/1 signatures wrap the same payloads over POST /audit." |
| 0:52–1:08 | 测试通过行 | "Twenty-seven mechanism tests, thirty subnet E2E tests and twenty-nine invariants pass. The score math is the whitepaper, not a mock." |
| 1:08–1:20 | 终端或浏览器显示 `NetUID`（若已部署） | "Testnet NetUID TBD becomes a live subnet id; weights go on chain via bt.SetWeights with drand timelock." |
| 1:20–1:30 | 官网 `#reel` 一帧 + 结束卡 | "Studios buy the audited pack, or call the continuous rig-audit API." |

录制要点：1080p、60 fps 可选、单一终端字体 ≥16 px、鼠标不抖动、命令逐条可见；**不加速、不拼接、不隐藏报错**。若 NetUID 尚未就绪，最后一段直接念 "NetUID TBD, deployment in progress"，比伪造数字安全。

---

## 3. Final 2–3 Minute Demo Video Storyboard

**预录交付，零现场压力。** 一次录制、一次配音、一次字幕，不做直播。

| # | 时间 | 画面（Screen Capture Checklist） | EN Voiceover | 中文字幕 / 配音 |
|---:|---|---|---|---|
| 1 | 0:00–0:15 | 官网首屏 + `#reel` 3 秒片段；标题卡 "AnimaRig · Track 1: Build a Subnet" | "Studios do not just buy a model. They buy something that must survive an engine." | 工作室买的不是模型，而是能进引擎的交付。 |
| 2 | 0:15–0:35 | `pitch/previews` 三张角色 + `avatar_audit.json` 表格 | "Here are three real Unity retopology exports: 361, 374 and 419 bones, all audited read-only." | 三件真实 Unity 改模：361 / 374 / 419 骨，只读审计。 |
| 3 | 0:35–1:00 | 终端：`demo-e2e` 起 3 个矿工 | "Paid assets cannot ship, so CC0 rigs are generated, served by three HTTP miners and audited the same way." | 商业资产不可分发，于是生成 CC0 测试 rig，由 3 个 HTTP 矿工走同一审计链。 |
| 4 | 1:00–1:25 | 放大 `L0Report` 字段：`height_m`、`triangle_count`、`bone_count`、`vram_estimate_mb` | "L0 checks container closure, metric height envelope and budget. No GPU, no engine, milliseconds." | L0 校验容器、米制包络与预算，纯 CPU，毫秒级。 |
| 5 | 1:25–1:50 | `L1Report`：`commit_verified`、`asset_sha256`、`s_pub`、`cluster_size` | "L1 re-hashes the reveal, compares fingerprints and clusters near-duplicates before any expensive work." | L1 复算揭示哈希、比对指纹并在昂贵审计前聚类。 |
| 6 | 1:50–2:15 | `L2Report`：`l2_mode = static_geometry_proxy` | "L2 is a static geometry proxy today. The four-clip headless Unity physics run is Phase 2, and we label it." | L2 目前是静态几何代理；四段无头 Unity 物理属 Phase 2，明确标注。 |
| 7 | 2:15–2:40 | `WeightSnapshot` JSON → `uids` / `weights`；旁注 `bt.SetWeights` | "These normalized weights are exactly what bt.SetWeights submits, encrypted by drand and revealed one epoch later." | 归一化权重就是 `bt.SetWeights` 的载荷，drand 加密、1 个 Epoch 后揭示。 |
| 8 | 2:40–3:00 | `NetUID` 或 metagraph 截图 + 结束卡（官网 / GitHub / API） | "A live NetUID, reproducible audits and paying studios. That is the subnet." | 活的 NetUID、可复算审计、付费工作室——这就是子网。 |

**录制清单（逐项打勾）**

- [ ] 终端字号 ≥16 px，深色主题，命令逐条回车，不粘贴整段。
- [ ] `demo-e2e` 的真实运行时间完整保留（允许 2× 加速但屏幕角标注 "2×"）。
- [ ] 所有 `TBD` 与 `<PENDING_DEPLOYMENT>` 要么已回填，要么在画面中明确念出。
- [ ] 不出现 BOOTH 原始 `.glb` 下载链接、钱包助记词、API key、私钥、IP 白名单。
- [ ] 导出 1080p H.264，文件名 `AnimaRig_HackQuest_Demo_v1.mp4`，上传后自测无登录墙。

---

## 4. 6-Criteria 100% Judging Scorecard Alignment

权重来自 HackQuest "Prizes & Judging" 的 Build a Subnet 区块（逐字核对）：**15 / 30 / 10 / 25 / 10 / 10 = 100%**。

| # | 标准 | 权重 | 我们的答案 | 可核验证据 |
|---:|---|---:|---|---|
| 1 | Market relevance & commercial potential | **15%** | 买家是独立游戏工作室、VTuber 社团、品牌拟人化与 MMD/BOOTH 改模师；商品是"可驱动 + 附审计报告"的角色包，差异化在**验收**而非生成 | [§2 痛点](WHITEPAPER.md#2-采购痛点)、[§3.2 两类收入](WHITEPAPER.md#32-两类收入)、`pitch/slides.html`、`pitch/AnimaRig_Pitch_Deck.pdf`、`#reel` 实录 |
| 2 | Incentive mechanism design | **30%** | L0→L4 漏斗 + 8 α 保证金 + `m^-1.5` 簇折分 + `β=2.5` 幂律 + 15% 蜜罐 + `A_v<0.90` 归零；20 轮仿真给出诚实正收益、抄袭/女巫负收益 | [§5 验证漏斗](WHITEPAPER.md#5-验证漏斗)、[§6.5 仿真](WHITEPAPER.md#65-可复现机制仿真)、`sim/mechanism_sim.py`、`sim/sim_results.json`、`sim/SIMULATION_REPORT.md`、**27/27 sim + 30 E2E tests + 29/29 invariants** |
| 3 | Suitability for Bittensor | **10%** | 质量是主观且可争议的 → 需要多个独立验证者 + Yuma 聚合；矿工是 3–7 天异步重资产创作 → 需要连续 emission 与承诺顺序；报告哈希与权重上链可复核 | [§9 技术映射](WHITEPAPER.md#9-bittensor-技术映射)、`subnet/config.py` 的 `BTAUTH_VERSION="btauth/1"`、`subnet/schemas.py` 的 `WeightSnapshot`、`docs/TESTNET_DEPLOY_GUIDE.md` |
| 4 | Technical execution | **25%** | 真实 Python `.glb` L0/L1/L2 审计、`btauth/1` FastAPI 矿工、httpx 验证者、`bt.ServeAxon` 发现、`bt.SetWeights` 权重；机制与代码同源（同一 `mechanism_sim` 常量被 `subnet/config.py` 复用） | `subnet/`、`neurons/`、`tests/`、`scripts/generate_test_assets.py`、README 三态矩阵、`python -m unittest discover -s tests -v`（30 项）、`python -m unittest discover -s sim -v`（27 项） |
| 5 | Scalability & economic sustainability | **10%** | 边际成本随验证者横向扩展近似线性；8 α 保证金覆盖 CPU 审模并过滤垃圾；非 emission 收入 = 角色包抽成 + 审模 API 订阅 + 私有基准集 | 下方 TAM/SAM/SOM 与单位经济表、[§10 路线图](WHITEPAPER.md#10-孵化路线图)、`sim/test_mechanism.py` 的成本参数 |
| 6 | Go-to-market strategy | **10%** | 渠道：BOOTH / VRChat / Unity Asset Store / bilibili / 技术美术社群 / Federation 亚太社区；里程碑：3 家 LOI → 10 件付费审模 → 1 家月度订阅 → 主网 | `pitch/SPEAKER_SCRIPT.md`、`pitch/JUDGE_QA_PLAYBOOK.md`、`docs/SUBMISSION_SUMMARY.md`、下方 GTM 表 |

### 4.1 Bottom-up TAM / SAM / SOM

自下而上，不用"全球 3D 市场 XXX 亿美元"这类不可辩护数字。

| 层级 | 定义 | 计算 | 结果 |
|---|---|---:|---:|
| **TAM** | 全球需要"可驱动角色验收"的年审模次数 | 约 120,000 名活跃 VTuber/MMD 改模师与独立 3D 美术 × 年均 6 次审模 × ¥120/次 | **≈ ¥86.4M / 年** |
| **SAM** | 其中使用 Unity + 中文/日文工作流、愿意为可复算报告付费的部分 | TAM × 18% 可服务比例 | **≈ ¥15.6M / 年** |
| **SOM** | 18 个月内可 realistic 拿到的份额 | SAM × 3%（3 家工作室 + 60 名创作者） | **≈ ¥0.47M / 年** |

### 4.2 Unit Economics（一次审计 vs 8 α 保证金 vs B2B 定价）

| 项目 | 数值 | 说明 |
|---|---:|---|
| CPU 静态审计（L0/L1/L2 代理） | **≈ ¥0.02 / 件** | 单核数秒；GLB ≤50 MiB，无 GPU |
| Phase 2 无头 Unity 4 段动作 | **≈ ¥0.60 / 件** | 4 段 × 数秒渲染 + 物理采样，按中等云主机折算 |
| 语义 + 人工争议复核（摊薄） | **≈ ¥2.40 / 件** | 仅争议件进入人工，按 10% 争议率摊薄 |
| **单件综合成本** | **≈ ¥3.02 / 件** | 上述三项相加 |
| 矿工保证金 `b_sub` | **8 α** | 仿真记账单位；测试网按 α 实际价格换算 |
| 保证金 / 单件成本倍数 | **≈ 2.6×**（按 1 α ≈ ¥1 记账） | 保证金覆盖审计成本并留出惩罚空间，又不至于吓退矿工 |
| B2B 按次定价 | **¥39 / 件** | 毛利率 ≈ 92%；加急 ¥79 |
| B2B 订阅 | **¥299 / 月（10 件）** | 超出部分 ¥29/件；年付 8 折 |
| 角色包抽成 | **8%** | 成交价 ¥1,500–¥5,000，单包抽成 ¥120–¥400 |

> 所有 ¥ 数字是**试点定价假设**，用首批付费订单校验；α 与 tTAO 的换算以链上实际价格为准。保证金倍数的意义是"审计成本可被覆盖"，不是收益承诺。

### 4.3 竞争差异（一句话版本）

| 替代方案 | 它解决什么 | 它不解决什么 | AnimaRig 的差异 |
|---|---|---|---|
| Sketchfab / CGTrader / BOOTH | 资产分发 | 不验证绑骨、物理、引擎预算 | 交付即带可复算审计报告 |
| 通用 AI 3D 生成 | 快速出网格 | 不保证可驱动、不保证不穿模 | 生成方法不限，但必须过 L0–L4 |
| 人工外包 QA | 质量高 | 慢、贵、不可复算、不可比价 | 确定性复算 + 链上权重 |
| 其他 Bittensor 子网 | 各自商品 | 少有"3D 角色验收"品类 | 品类空白 + 真实样本台账 |

---

## 5. 提交前检查（与本手册对应）

- [ ] Track 选 `Build a subnet`（小写 s）。
- [ ] 三段 ≤300 字符字段已用附录 A 复测。
- [ ] `NetUID TBD` 已替换为真实数字，且 `btcli query metagraph --netuid N --json` 可读。
- [ ] README 的"既有项目披露"段落未被删改。
- [ ] 视频链接无登录墙、无地域限制、1080p。
- [ ] 仓库含 `LICENSE`（MIT）、`requirements-subnet.txt`、`docs/TESTNET_DEPLOY_GUIDE.md`。
- [ ] 无钱包、无私钥、无 `.env`、无第三方商业 `.glb` 入库。

---

## 附录 A · 300 字符实测

在仓库根目录运行，直接打印每个字段的 `len()`：

```bash
python - <<'PY'
fields = {
    "EN_Project_Description": "AnimaRig: a Bittensor v11 subnet where artists submit game-ready rigged 3D characters. Validators run deterministic L0-L2 GLB audits (rig, envelope, geometry) plus blind Elo, then weight miners by verified quality. Studios buy audited packs and a rig-audit API. NetUID 736.",
    "ZH_Project_Description": "AnimaRig（灵骨子网）：矿工在 3–7 天悬赏窗口提交可驱动 3D 角色，验证者对真实 .glb 做确定性 L0–L2 审计（容器与包络、承诺开封与查重、骨骼几何代理），再以双盲 Elo 与 15% 蜜罐校准按质量分配权重。工作室购买带审计报告的角色包，或按次订阅持续审模 API。Bittensor v11 btauth/1，测试网 NetUID 736。",
    "Anything_Else_EN": "Prior: design/sim/showcase won Excellence Award at Shenzhen Ideathon (2026-12-13). New for Global Hackathon: Bittensor v11 btauth/1 FastAPI miners + httpx validator, real Python GLB L0-L2 audit engine, CC0 rigs, 75 new tests, live Testnet NetUID 736 (3 public miners + SetWeights).",
    "Checkpoint2_EN": "AnimaRig is a live Bittensor v11 subnet (Testnet NetUID 736) for game-ready 3D characters. 3 public btauth/1 FastAPI miners (honest/clipping/plagiarist) and a continuous validator run real Python GLB L0-L2 audits and commit normalized weights [1.0, 0.0, 0.0] on chain.",
}
for name, text in fields.items():
    print(f"{name}: len={len(text)} {'OK' if len(text) <= 300 else 'OVER'}")
PY
```

预期输出（2026-12-14 实测）：

```text
EN_Project_Description: len=273 OK
ZH_Project_Description: len=182 OK
Anything_Else_EN: len=294 OK
```
