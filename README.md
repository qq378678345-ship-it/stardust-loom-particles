# 星尘织机 Stardust Loom · 60,000 粒子的 Three.js 四形态粒子艺术

> 一道「Visual Coding 3D 场景 · 粒子艺术 · 专家」级题目的完整交付：**固定种子合成 60,000 粒子四形态点云（星云 / 螺旋星系 / 蝶翼 / 涟漪）→ 独立金值（5,760,000 B 二进制点云 + 61,762 B 摘要 + 12 个形变用例 + 4 个力场用例）→ GPU 顶点着色器驱动的连续形变与鼠标力场（CPU 参考实现与 GLSL 同源、逐式对数）→ 轨道相机与 18 s 自动巡演 → 泛光后处理 → 帧率预算三档自适应 → 种子输入与 URL 深链 → reduced-motion 降级、键盘与无障碍全表**；浏览器里的每一颗粒子都由同一份 `LOOM_COMMON` 着色器算出，并与不共享任何源码的独立工具 47 项逐项对账。
>
> 运行时唯一依赖 three 0.170.0（MIT）｜Apache-2.0（代码）+ CC BY 4.0（文档、图形、金值、rubric）｜全部点云、金值、线框、风格稿、文案均为原创合成，不含任何第三方图片、贴图、字体、模型或远程数据。

![首屏 1280×900：星云形态 · 60,000 粒子 · 高档次 · 深空天文台主题](reference/evidence/screens/initial-nebula.png)

- 仓库地址：<https://github.com/qq378678345-ship-it/stardust-loom-particles>
- 在线演示：无托管地址，本地 `cd reference && npm ci && npm run build && npm run preview` 后打开 <http://127.0.0.1:4178/>（`reference/dist/` 已随仓提交，也可用任意静态服务器直接托管）
- 选题唯一标识：`StardustLoom-Particles3D-v1`（见 `reference/index.html` 的 `<meta name="topic-id">`）
- 更多截图：`reference/evidence/screens/`（星云首屏、星系→蝶翼 50% 中景、鼠标力场悬停、泛光关闭、reduced-motion 静态、移动端 390×844）

## 1. 交付物总览（四件套在一个仓库）

```
brief/            原始需求三轮演进：v1 静态星云（确定性流 / 星云生成 / 金值 / 单 Points 着色器不泛白）
                  → v2 四形态 GPU 连续形变 + 鼠标力场 + 轨道相机 + 时间线巡演 + 泛光（含变更单 CH-201..208）
                  → v3 帧率预算三档 / 种子输入与 URL 深链 / reduced-motion / 键盘与无障碍 / __loom 接口 / 独立金值工具 / 24 条 rubric（CH-301..310）
inputs/           输入素材：design-tokens.json（Loom Nocturne 18 色 + 25 组对比度全部实算通过 + 粒子色带）、
                  particle-targets.bin（四形态 × pos+col × 60,000 × float32 = 5,760,000 B，sha256 e0797867…3195）、
                  particle-golden.json（meta / 四形态 stats / probe 32 / morph 12 例 / field 4 例）、
                  rules.md（数值 / 渲染 / 交互 / 无障碍 / 验收接口完整契约，§6 差异声明）、
                  wireframe.svg（1280×1492 分镜 + 桌面线框 + 验收批注）、style-panel.svg（952×1120 色板 / 形态色带 / 粒子光点 / 控件三态 / 排版）
reference/        参考成品：Vite 6 + TypeScript 5.6 + Three.js 0.170 工程（src/、tests/、e2e/、tools/、scripts/、dist/、evidence/）
rubric/           rubric.yaml（唯一事实源）+ rubric.md（程序化生成）：视觉 6 + 功能 10 + 定量 8 = 24 条是 / 否判定，每条附检查命令与证据文件
README.md / SOURCES.md / NOTICE /.gitignore / LICENSE（Apache-2.0 全文）
```

### 参考成品内部结构

```
reference/src/core/
  rng.ts          mulberry32(seed)（32 位状态、输出 [0,1) 定点）；hashSeed(text) FNV-1a → uint32；gaussian(rng) Box–Muller 恰耗 2 个均匀数；clamp / lerp / seedHex
  shapes.ts       DEFAULT_SEED=0x57a2d057；SHAPE_SALT=[0x1b873593,0x2f9e44a1,0x6a09e667,0x3c6ef372]；ATOM_SALT=0x9e3779b9；
                  buildNebula / buildGalaxy / buildButterfly / buildRipple（逐形态独立流）；generateSeeds(count,seed) → Float32Array(count×4)；
                  generateTargets(count,seed) → { pos[4], col[4], seeds, count }
  palette.ts      hexToRgb / rgbToHex / mixRgb；rampColor(stops,t) 多段线性色带；SHAPES 元数据；PALETTES = { nebula, galaxy, butterflyFore, butterflyHind, ripple }
  morph.ts        MORPH_SPREAD=0.45 / MORPH_ARC=1.6 / MORPH_ROT=1.3 / MORPH_LIFT=0.9；localProgress / ease / morphParticle（与 GLSL loomMorph 逐式同构）
  field.ts        FIELD_SIGMA=2.4 / FIELD_PUSH=1.6 / FIELD_LIFT=0.9 / FIELD_SWIRL=2.2 / FIELD_HOVER=0.6；fieldGain / applyField / approachStrength（k=1−e^(−7dt)）
  orbit.ts        ORBIT_DEFAULTS{0.55,0.26,14.5}；夹取 dist[7,36] pitch[−1.25,1.35]；速率 0.0055 rad/px、指数缩放 0.0012、自动 0.12 rad/s、阻尼 8/s；OrbitCamera{drag,zoom,update,autoRotate,reset,set,snap,eye,getState}
  timeline.ts     SHAPE_SLOTS=4 / TOUR_HOLD=2.6 / TOUR_MORPH=1.9 / TOUR_CYCLE=18.0；Timeline{advance,setShape,setAuto,setPaused,freeze,release,seekAuto,state}
  quality.ts      TIERS[low 16000/1.25 · mid 32000/1.5 · high 60000/2]；FRAME_BUDGET_MS=22 / RECOVER_MS=14 / SLOW_FRAMES=45 / FAST_FRAMES=300 / COOLDOWN 2000·4000 / EMA_ALPHA=0.08；initialTierIndex / parseCountParam / FrameGovernor{step,setTier}
reference/src/render/
  stage.ts        LOOM_COMMON（形变 + 力场 GLSL，常数由 TS 常量模板注入，只写一次）；MAIN_VERT / MAIN_FRAG（Additive 光点 + 呼吸抖动 + 点径 clamp(uSize·size·dpr/…,1,26·dpr)）；PROBE_VERT / PROBE_FRAG（同源 GLSL 的 GPU 探针，不含 uTime/uIdle，输出 RGBA32F 供回读）；Stage 类：WebGLRenderer + EffectComposer(RenderPass → UnrealBloomPass(0.42/0.42/0.55) → OutputPass)、OrbitCamera 透视 42°、update / render / gpuProbe / info / resize
reference/src/
  main.ts         编排：URL 参数（?seed / ?tier / ?n / ?bloom / ?shape）→ rebuild(seed,count) → Stage → 指针（mouse 力场 / 拖拽轨道 / 滚轮缩放 / 双击复位）→ rAF 循环 + FrameGovernor 自动改档 → syncUi（160 ms 节拍 + 动作后即时）→ 键盘全表 → announce() 写 #sr-status → window.__loom
  styles.css      Loom Nocturne 18 令牌落地；.btn 三态 + 胶囊 aria-pressed、.skip-link、输入 / 下拉 44px、1080 / 700 断点、prefers-reduced-motion 过渡归零
reference/index.html  lang=zh-CN、meta topic-id、skip-link → #loom-canvas、h1、6 格 HUD、canvas#loom-canvas[role=img][tabindex=0]、4 形态胶囊、三组控件、#fatal[role=alert]、#sr-status[role=status][aria-live=polite]、内联 SVG favicon
reference/scripts/    build-golden.ts + run-build-golden.mjs（esbuild 打包后以固定种子生成金值与 targets.bin）；size-budget.mjs（JS gzip ≤ 307,200 B、CSS ≤ 16,384 B）；startup-probe.mjs（3 次冷载：computeMs / bootMs / firstFrameMs / readyAt / 零报错）
reference/tools/      golden.mjs 独立金值工具（仅 node:crypto / fs / path / url，不 import src、不依赖 three）：--verify 逐项对账 47 项
reference/tests/      Vitest 10 个文件 140 条（node 环境）：rng 13 · palette 11 · shapes 12 · morph 13 · field 12 · orbit 13 · timeline 16 · quality 13 · golden 10 · contract 27
reference/e2e/        stardust.spec.ts Playwright 12 条（msedge headless，1280×900 + reduced-motion 上下文 + 移动端 390×844）
reference/evidence/   unit.txt / e2e.txt / size.txt / startup.txt / golden-verify.txt / screens/*.png（6 张）/ SHA256SUMS（20 行）
```

## 2. 快速开始（Node 22）

```bash
cd reference
npm ci                # 按 package-lock.json 安装（three + 开发依赖）
npm run build         # tsc --noEmit && vite build → dist/
npm test              # Vitest：10 文件 140 条（约 5.7 s）
npm run test:e2e      # Playwright：12 条（自动起或复用 vite preview 127.0.0.1:4178，约 52 s）
npm run size          # gzip 体积预算：JS ≤ 307,200 B、CSS ≤ 16,384 B
npm run preview       # 另开终端常驻 127.0.0.1:4178；随后：
npm run startup       # 3 次冷载：computeMs / bootMs / 首帧 / 零报错
npm run golden:verify # 独立金值工具重算并逐项对账 → SUMMARY 47/47 MATCH（等价于 node tools/golden.mjs --verify）
npm run golden:build  # 维护用：重新生成 inputs/particle-golden.json 与 particle-targets.bin（幂等）
```

干净环境复现：删除 `reference/node_modules` 后重新 `npm ci && npm run build && npm test` 即为等价验证（lockfile 锁定 three 0.170.0 / vite 6 / typescript 5.6 / vitest 2.1.9 / playwright 1.49）。本机未安装 Docker，未做容器内实测；Playwright 使用系统 Edge（`channel: 'msedge'`），无需下载浏览器，Linux 容器内跑 e2e 请把 `playwright.config.ts` 的 channel 改为 `'chromium'` 并 `npx playwright install chromium`（无 GPU 的 CI 会得到 `data-ready="nogpu"`，见 `inputs/rules.md §6` 差异 8）。

不装任何依赖也能核对金值（在仓库根目录执行）：

```bash
node reference/tools/golden.mjs --verify      # 47/47 MATCH，退出码 0，约 0.1 s（102 ms）
sha256sum -c reference/evidence/SHA256SUMS    # 20 行全部 OK（Git Bash / WSL / Linux）
```

## 3. 这道题目在考什么（场景与题型自检表）

| 维度 | 本交付的做法 |
| --- | --- |
| 题型 | Visual Coding · 3D 场景 · 粒子艺术 · 专家；唯一标识 `topic-id = StardustLoom-Particles3D-v1`（`reference/index.html` 的 `<meta>`） |
| 给定条件 | 参考图（`inputs/wireframe.svg` 分镜 + 线框 + `inputs/style-panel.svg` 风格稿）+ 自然语言需求（`brief/v1→v2→v3` + `inputs/rules.md`）+ 金值数据（`inputs/particle-golden.json`、`inputs/particle-targets.bin`，固定种子合成） |
| 可运行 · 可交互 · 可渲染 | `npm run preview` 即开：自动巡演 / 点胶囊或按 1–4 切形态 / 拖拽旋转 / 滚轮缩放 / 双击或 R 复位 / 鼠标悬停扰动 / 泛光开关 / 三档或 `?n=` / 种子输入、随机、URL 分享 / 键盘全表 / 触屏点按与单指旋转 / reduced-motion 静态定格；纯静态站点，无后端、无账号、无环境变量 |
| 真实复杂度来源 | ① **确定性**：四形态各用独立 mulberry32 流，60,000 粒子点云 5.76 MB 二进制与金值逐字节一致，同一 (seed,count) 在任何机器上逐位复现；② **GPU 编程**：形变（逐粒子延迟出发 + smoothstep + 旋转上浮弧）与力场（高斯推离 / 上浮 / 涡旋）写在 GLSL 里，主材质与探针材质共用同一份 `LOOM_COMMON`，常数由 TS 注入防止两处手写；③ **数值必须真**：同一套公式另有 CPU 参考与不共享源码的独立工具，CPU 误差 < 1e-9、GPU 回读 < 1e-4 / < 1e-3 三档阈值；④ **60,000 粒子不泛白**：Additive 光点核心 / 光晕 / 泛光阈值 0.55 调校，开 / 关泛光亮度差实测 > 0.15 且不过曝；⑤ **时间与状态机**：停留 2.6 s + 形变 1.9 s 的 18 s 巡演、手动切形态、暂停 / 冻结 / 释放、`index` 过半切换、HUD 相位与 aria-label 同步；⑥ **自适应性能**：EMA 迟滞升降档（慢 45 帧且冷却 2 s / 快 300 帧且冷却 4 s），窄屏 `mid` 起步仍会被自动升到 `high`；⑦ **可用性**：种子编辑不被 160 ms 节拍覆盖、reduced-motion 不启 rAF 仍可操作、skip-link / 焦点环 / aria-live / 三态按钮 / 390 px 两列不溢出 |
| 省什么 | 不做后端、上传、云存储、账号、录屏导出；不引入任何 UI 框架、后处理库（三件套来自 three/examples）、字体文件或图片；不做触屏力场、WebGPU、多语言 |
| 为什么难 | 「确定性点云 → 同源 GLSL → CPU 参考 → 独立金值 → 浏览器探针 → 交互与无障碍 → 帧率预算」七层同时自洽：一个常量的两处不一致、`syncUi` 节拍早 160 ms、`aSeed` 精度丢一位、泛光阈值偏 0.1、窄屏自动升档后 HUD 没跟上，任一都会在单测 / e2e / 证词里露出来 |

## 4. 需求 ↔ 实现 ↔ 断言 对照表

### 4.1 v1 静态星云（确定性 · 金值 · 单 Points 着色器不泛白）

| 需求 | 实现（文件 / 函数） | 断言 |
| --- | --- | --- |
| REQ-101 mulberry32 / FNV-1a / Box–Muller 恰耗 2 均匀数 | `src/core/rng.ts`：`mulberry32`、`hashSeed`、`gaussian`（`u1=max(rng(),1e-12)` 无缓存） | unit `rng.test.ts` 13 条：对独立参考实现 64 位逐位；种子 0x57a2d057 前三输出锁定 0.4178000525571406 / 0.820752345956862 / 0.14771396783180535；[0,1) 范围；0 与 2³² 等价；`hashSeed('hello')=0x4f9f2cab`、`''→0x811c9dc5`、`'星尘'→0x20190102`；gaussian 恰消耗 2 个 rng、u1=0 钳制、40000 样本均值 ±0.03 方差 0.94–1.06；clamp / lerp / seedHex |
| REQ-102 默认种子、四形态独立盐流、`aSeed` 独立流 | `src/core/shapes.ts`：`DEFAULT_SEED`、`SHAPE_SALT`、`ATOM_SALT`、`generateSeeds`（delay / swirl=2r−1 / size=0.55+0.9r / phase=2πr，Float32Array） | unit `shapes.test.ts`：常量锁定；`generateSeeds` 值域 / 确定性 / 对 `probe.atoms` < 1e-6 / 与 `Math.fround(rng())` 逐位；unit `rng.test.ts` seedHex |
| REQ-103 星云生成器（四各向异性高斯团 + 压扁 + 白热核） | `src/core/shapes.ts buildNebula`；`src/core/palette.ts rampColor / mixRgb / PALETTES.nebula` | unit `shapes.test.ts`：60,000 星云 stats 五项对金值 < 1e-6；探针 32 pos/col < 1e-6；6σ 包络与 hotCount（g > 0.55）；4096 两次逐位 |
| REQ-104 数据契约与金值（`generateTargets` 四形态布局） | `src/core/shapes.ts generateTargets`；`scripts/build-golden.ts` 生成；`inputs/particle-golden.json`、`particle-targets.bin` | unit `golden.test.ts` 10 条：meta 字段与常量相等、bin 字节 5,760,000 与 sha256、47 = 2+20+8+1+12+4、探针结构、bin 前 32 粒子对 probe < 1e-6、统计自洽；`golden:verify` 47/47 |
| REQ-105 Three.js 单 Points 着色器 · 60,000 粒子不泛白 | `src/render/stage.ts`：`LOOM_COMMON`、`MAIN_VERT`（`gl_PointSize=clamp(uSize·size·dpr/max(1,−mv.z),1,26·dpr)`、色 `mix(C_A,C_B,s)·(0.82+0.32·size)`）、`MAIN_FRAG`（`d2>0.25 discard`、核心 `smoothstep(0.035,0,d2)`、光晕 `smoothstep(0.25,0,d2)`）、`POINT_SIZE=38`、`CLEAR_COLOR=0x05060f`、`AdditiveBlending`、`depthTest/Write false` | unit `contract.test.ts`（GLSL 文本与 TS 常量同源、uniform 声明、MAIN_FRAG 含 discard 与 alpha 式、渲染器选项）；e2e 01（真实出图：lit ∈ (0.02, 0.75)、bg 近 #05060f、mean > 6、glVersion 含 WebGL 2.0、maxPointSize ≥ 26）；目检 `initial-nebula.png`（四团清晰、团心白热核、不糊白） |
| REQ-106 Loom Nocturne 令牌 · 线框骨架 · HUD | `src/styles.css`（18 令牌 CLI 字面量）、`index.html`（顶栏 + 6 格 HUD + 16:9 舞台 + 胶囊 + 三组控件 + 页脚）、`design-tokens.json`（18 色 / 25 组对比度） | unit `palette.test.ts` 11 条（hex 往返、mixRgb、rampColor 锚点与退化段、PALETTES 与令牌一致）；unit `contract.test.ts`（18 色互异、CSS 字面量、25 组对比度重算、断点字面串、必需 id 唯一、aria-pressed 初值）；e2e 01（HUD 六格、title、topic-id）；目检 `wireframe.svg` / `style-panel.svg` |
| REQ-107 可运行 · 无报错 · 无外链 | `package.json`（deps 仅 three）、`vite.config.ts`、内联 favicon、无外部字体 / 图片 | e2e 01 `expectClean`（全程 external 请求 0、console / pageerror / requestfailed 0）；unit `contract.test.ts`（零外链、依赖白名单、three 版本与 MIT LICENSE）；`evidence/size.txt`、`startup.txt` |
| REQ-108 单元测试覆盖 RNG / 生成 / 金值对账 | `tests/rng.test.ts`、`shapes.test.ts`、`golden.test.ts`、`palette.test.ts` | `evidence/unit.txt` 10 文件 140 passed；`golden-verify.txt` 47/47 MATCH |

### 4.2 v2 四形态连续形变 · 鼠标力场 · 轨道相机 · 泛光（CH-201..CH-208）

| 需求 | 实现 | 断言 |
| --- | --- | --- |
| CH-201 / REQ-201 另外三形态：螺旋星系（金核球 30% + 三对数旋臂薄盘）、蝶翼（右半生成后逐位镜像；躯干 / 触角 / 前翅 / 后翅分段）、涟漪（径向波纹 + 包络衰减） | `shapes.ts buildGalaxy / buildButterfly / buildRipple`；色带 `PALETTES.galaxy / butterflyFore / butterflyHind / ripple` | unit `shapes.test.ts`：四形态 60,000 stats 五项与探针 < 1e-6；蝶翼镜像逐位、奇数 count 末粒子 `(0, ≈0.04, 0)` 色 `(1, ≈0.95, ≈0.8)`；星系核球半径 ≤ 2.4·max\|gauss\|、旋臂 r ∈ [0.65, 6.0]、臂 maxY < 1.2；涟漪 \|y\| ≤ amp + 0.025·6·(1−r/7)；`golden:verify` 20 项 stats + 8 项 probe + 1 项 atoms |
| CH-202 / REQ-202 `aSeed` 在线使用（点径 / 亮度 / 延迟出发 / 涡旋方向 / 呼吸相位） | `stage.ts` `MAIN_VERT`：`vFade`、色 ×(0.82+0.32·size)、`p.x += sin(uTime·0.7+phase)·0.035·uIdle`、`p.y += cos(uTime·0.53+phase·1.7)·0.035·uIdle`；`morph.ts localProgress(p, aSeed.x)` | unit `contract.test.ts`（主顶点含 uTime / uIdle / gl_PointSize，探针不含）；e2e 03（fps ≥ 30 且 frames 增长）、05（冻结时 progress 不变但 frames 仍增） |
| CH-203 / REQ-203 形变内核 CPU + GLSL 同构（`LOOM_COMMON` 只写一次） | `morph.ts morphParticle`；`stage.ts LOOM_COMMON` 的 `loomMorph`（`SPREAD/ARC/ROT/LIFT` 模板注入） | unit `morph.test.ts` 13 条（常数、localProgress 边界、ease 对称、p=0 恒等 A 逐位、p=1 到 B、swirl=0 线性、s=0.5 公式、弧高对称 \|mid.y\| ∈ (0.7, 1.45)、12 金值 < 1e-6）；unit `contract.test.ts`（动态 import stage 取实际 GLSL 核对 8 个注入常数与模板占位）；e2e 02（CPU cpu_morph < 1e-9） |
| CH-204 / REQ-204 力场内核（高斯推离 + 上浮 + 绕竖轴涡旋），仅在形变之后叠加 | `field.ts applyField / fieldGain / approachStrength`；`LOOM_COMMON loomField`；`main.ts` 指针 → 过原点垂直视线平面求 F、悬停 target 0.6、低通 7/s | unit `field.test.ts` 12 条（常数、gain 中心 1 / r=σ 为 e^(−0.5)、S ≤ 0 恒等、S > 1 钳制、对独立 refField 200 组 closeTo 12 位、中心粒子 y=LIFT、0.01 偏移推离公式、上浮 ∝ g、4 金值 < 1e-6、approachStrength k=1−e^(−7dt) / 单调 / 0.6→0 0.6–1.0 s 内 < 0.002）；e2e 07（真实悬停：120 ms 时 strength ∈ (0.1, 0.6)、800 ms 后 ∈ (0.57, 0.6]、指针世界坐标 \|xyz\| < 0.25、移出后 < 0.02 且 active false、期间 fps ≥ 30）；e2e 02（CPU cpu_field < 1e-9） |
| CH-205 / REQ-205 轨道相机 + 时间线 + 复位 | `orbit.ts OrbitCamera`；`timeline.ts Timeline`；`main.ts` 拖拽 / 滚轮 / 双击 / `#btn-reset` / R 键 | unit `orbit.test.ts` 13 条（默认值、drag 方向与夹取、zoom 乘性与夹取、阻尼公式与收敛、autoRotate 7.2 rad/60 s、reset / set / snap、eye 模长 = dist）；unit `timeline.test.ts` 16 条（hold→morph、index 半程、18 s 周期、setShape 从当前 index、setAuto 幂等、pause、freeze / release、seekAuto）；e2e 06（拖拽 / 滚轮 / 夹取 / 按钮 / R / 双击复位与播报）；e2e 03 / 04 / 05（巡演、胶囊、键盘、冻结） |
| CH-206 / REQ-206 泛光后处理（可关，旁路不重建管线） | `stage.ts`：`EffectComposer → RenderPass → UnrealBloomPass(0.42/0.42/0.55) → OutputPass`；`main.ts setBloom`；`B` 键 / `#btn-bloom` / `?bloom=0` | e2e 09（开 / 关像素采样：off.mean < on.mean 且差 > 0.15；按钮文案 / aria-pressed / data-bloom / info.bloom 同步；B 键回开）；e2e 01（开启态 lit ∈ (0.02, 0.75)）；unit `contract.test.ts`（后处理链与 BLOOM 常量） |
| CH-207 / REQ-207 `window.__loom` 验收接口（v2 起） | `main.ts` 末尾挂载 `api`（`Object.freeze` 不需要；24 键由 contract test 锁定） | unit `contract.test.ts`（24 键逐一在 main.ts 出现、赋值语句、topicId、defaultSeed）；e2e 01（version / topicId / defaultSeed / shapes / probeCount） |
| CH-208 / REQ-208 材质统一 `LOOM_COMMON + MAIN_VERT/FRAG`，主材质按 `uFrom/uTo` 取四组属性 | `stage.ts`：Geometry 携带 `aPos0..3 / aCol0..3 / aSeed / aIndex`；probe 材质 `PROBE_VERT/FRAG` 用 `aIndex` 把前 32 粒子写到 32×1 浮点目标 | unit `contract.test.ts`（主 / 探针顶点共用 loomMorph / loomField / loomEase，`PROBE_K=32`、`readRenderTargetPixels`、`FloatType`）；e2e 02（四形态 + 形变 + 力场 GPU 回读误差） |

### 4.3 v3 帧率预算 · 种子深链 · reduced-motion · 无障碍 · 接口与独立验算（CH-301..CH-310）

| 需求 | 实现 | 断言 |
| --- | --- | --- |
| CH-301 / REQ-301 三档画质与 `FrameGovernor` 迟滞升降档 | `quality.ts TIERS / FrameGovernor / initialTierIndex / parseCountParam`；`main.ts` 主循环 `step(dtMs)` → `applyTier(governor.tier,'auto',act)`；dpr 取 `min(devicePixelRatio, tiers[tier].dprCap)` | unit `quality.test.ts` 13 条（TIERS、initialTierIndex 759→1 / 760→2、parseCountParam 合法与非法集合、构造夹取与 setTier 复位、40 ms 下 45–53 帧首次降档且间隔 50–52 帧、8 ms 下 300–310 帧首次升档且间隔 500–503 帧、18 ms 迟滞带 3000 帧不动、慢帧中断清零、frameMs 钳 [0,250]、冷却期不升档）；e2e 09（三档切换：count / tier / tierName / targetsBytes / select / HUD / sr-status / aria-label）；e2e 12（窄屏初始 mid → 自动升 high） |
| CH-302 / REQ-302 自动改档播报区分方向；手动档清 `?n=` 覆盖 | `main.ts applyTier(idx, reason, dir)`：自动升「帧率余量充足，画质已自动升为X档（N 粒子）」/ 自动降「帧率低于预算，画质已自动降为X档（N 粒子）」/ 手动「画质已切换为X档，N 粒子」 | e2e 09（手动 low / mid / high 文案）；e2e 12（自动升档文案「帧率余量充足，画质已自动升为高档（60,000 粒子）」与 HUD「高 · 60,000」、select high、fps ≥ 30）；rules §4.3 |
| CH-303 / REQ-303 种子输入三件套与 URL 深链 | `main.ts applySeedFromInput / setSeed / randomizeSeed`：`^[0-9a-fA-F]{1,8}$` → 十六进制，其余文本 → `hashSeed`，空白不改；未变不重建；变了 `rebuild` + `history.replaceState` 写 `?seed=XXXXXXXX`；`?seed=` 启动读取 | e2e 08（默认指纹 8 位 HEX；`?seed=57a2d057` 同指纹；DEADBEEF 应用 / 重建 / 播报 / URL / hud / 指纹变；新会话 `?seed=DEADBEEF` 一致；重复应用「种子未变…」；文本 `stardust loom` → 1665286570 = 634241AA；空白「种子为空，未更改」；`setSeed('hello')` = 0x4f9f2cab；随机种子）；unit `rng.test.ts`（hashSeed / seedHex） |
| CH-304 / REQ-304 编辑守护（缺陷修复）：`syncUi` 仅在输入框未聚焦时回写 | `main.ts syncUi()`：`if (document.activeElement !== seedInput) seedInput.value = seedHex(seed);` | e2e 08（fill `stardust loom` 后等 300 ms 断言 input 仍为该文本，再 Enter 生效）；rules §5.8；`BACKshturl` 经验记录 |
| CH-305 / REQ-305 reduced-motion 降级与微任务单帧 | `main.ts`：`matchMedia('(prefers-reduced-motion: reduce)')` → 不启 rAF、`timeline.auto=false`、`uIdle=uTime=0`、`btn-tour` 禁用；`kick()` → `invalidate()` 微任务合并出一帧；`MediaQueryList.change` 双向切换；`styles.css` 过渡 0 s | e2e 10（state 全字段、data-reduced-motion=1、按钮禁用文案与 opacity 0.42 / cursor not-allowed、hud-fps「静态渲染」、sr-status、transitionDuration 0s、600 ms 内 frames 不变、切蝶翼 / 按 4 直达终态 frames 仅 +1–2、泛光 +1 帧）；unit `contract.test.ts`（reduced-motion 媒体查询与 `:focus` 字面串） |
| CH-306 / REQ-306 键盘全表 `1–4 / Space / R / B / Enter`，输入控件内不误触，组合键不拦截 | `main.ts` `keydown` 分支；`Space` 在 BUTTON 上交给原生 click | e2e 04（胶囊点击、按 4、输入框内 End+2 不切形态、Space 开合巡演与文案 / aria-pressed / 播报）；e2e 06（R）；e2e 09（B）；e2e 08（Enter） |
| CH-307 / REQ-307 无障碍：skip-link、焦点环、三态、aria-label、sr-status、fatal、对比度 | `index.html`；`styles.css`；`main.ts syncUi / announce` | unit `contract.test.ts` 27 条（18 色、CSS 变量字面量、25 组对比度重算与摘要、三态与焦点样式、44 px、断点字面串、skip-link、reduced-motion、id 唯一、零外链等）；e2e 11（Tab → skip-link top ∈ [10,14]、Enter 跳画布 outline 3px solid rgb(159, 176, 255) offset −3px、再 Tab 胶囊 offset 2px、hover 色、按下色、aria-label 正则随形态更新、sr-status / fatal / h1 / 控件可读名）；目检 `style-panel.svg` |
| CH-308 / REQ-308 `window.__loom` 冻结（新增 `setSeed / fingerprint / stats.targetsBytes / info.bloom`） | `main.ts` `api`：`state / setShape / setAutoTour / setPaused / freeze / release / setField / clearField / setBloom / setTier / setSeed / orbit / probeMorph / probeField / gpuProbe / target / color / fingerprint / stats / info`；`gpuProbe` 前先 `pushUniforms()`，探针 GLSL 去 uTime / uIdle | unit `contract.test.ts`（24 键、state 与 DOM 镜像字段、main.ts 关键词）；e2e 02（gpuProbe 回读）；e2e 05（freeze / release）；e2e 07（setField / clearField 与状态读数）；e2e 08（setSeed / fingerprint）；e2e 09（setTier / setBloom / info） |
| CH-309 / REQ-309 独立金值工具 `tools/golden.mjs`（47 项）与 `golden:verify` | `tools/golden.mjs`（仅 node 内建，独立实现 mulberry32 / 四形态 / 形变 / 力场 / 统计，读 inputs 对账）；`package.json scripts.golden:verify` | unit `golden.test.ts`（工具 imports 排序等于 4 个内建、无 `../src/`、无 three；spawnSync `--verify` 退出 0、`/SUMMARY 47\/47 MATCH/`、无 `\bDIFF\b`、47 行 MATCH、12 行 morph、4 行 field、targetsSha256 前 16 位；无参非零退出且输出含 verify）；`evidence/golden-verify.txt` |
| CH-310 / REQ-310 证据链、rubric 与文档定稿 | `reference/evidence/` 5 日志 + 6 截图 + `SHA256SUMS`（20 行）；`rubric/rubric.yaml → rubric.md`；`README.md / SOURCES.md / NOTICE / LICENSE / .gitignore` | `sha256sum -c reference/evidence/SHA256SUMS` 20/20 OK；`rubric.yaml` 经 PyYAML 校验 24 条（6/10/8）；`rubric.md` 程序化生成；`evidence/unit.txt` 140 passed、`e2e.txt` 12 passed (52.4s) |

### 4.4 标书验收点落点与差异声明

| 标书验收点 | 落点 | 自动化证据 |
| --- | --- | --- |
| 60,000 粒子（三档 16k / 32k / 60k） | `TIERS`、`?n=`、`?tier=` | e2e 01 / 09 / 12；unit quality |
| GPU 顶点着色器驱动，四形态「星云→螺旋星系→蝶翼→涟漪」连续形变 | `LOOM_COMMON` + `MAIN_VERT`，`Timeline` | e2e 02（GPU 探针）/ 03（巡演推进）/ 05（形变中景） |
| 鼠标扰动 | 指针投射平面 + 高斯「推离 / 上浮 / 涡旋」力场 | e2e 02（金值）/ 07（真实悬停） |
| 轨道相机 | 拖拽 yaw / pitch、滚轮指数缩放、阻尼、自动旋转、复位 | e2e 06；unit orbit |
| 固定种子可复现 | `DEFAULT_SEED`、`?seed=`、`fingerprint()` | e2e 08；unit shapes / rng；`golden:verify` |
| 泛光后处理 | `UnrealBloomPass`（0.42 / 0.42 / 0.55）可开关 | e2e 09；unit contract |
| 帧率预算 | 三档 + `FrameGovernor` 迟滞调速 + 自动改档播报 | e2e 03 / 07 / 09 / 12；unit quality；启动探针 |
| 三轮委托 | `brief/v1.md` → `v2.md` → `v3.md`（含 CH-201..208、CH-301..310） | `rubric/` 24 条 |
| 输入素材 | `design-tokens.json`、`rules.md`、`particle-targets.bin`、`particle-golden.json`、`wireframe.svg`、`style-panel.svg` | unit golden（字节数 / sha256 / 结构）；`SHA256SUMS` |
| `npm ci && npm run build && npm test` | `package.json` scripts | `evidence/unit.txt`、`size.txt`、`startup.txt` |
| Playwright 截图 / DOM / 帧率断言 | `e2e/stardust.spec.ts`（12 条）+ `evidence/screens/*.png` | `evidence/e2e.txt` |
| rubric 24 条附检查命令 | `rubric/rubric.yaml` + `rubric.md` | 每条 `check` 可直接执行 |
| 全部原创，代码 Apache-2.0、文档图形 CC BY 4.0，允许训练改写 | `LICENSE`、`NOTICE`、`SOURCES.md` | 仓库根文件 |

**差异声明**（与标书措辞的出入，全部以 `inputs/rules.md §6` 为准，此处摘要）：

1. 「6 万粒子」指默认高档次；`low` / `mid` 是帧率预算降级档，`?n=` 可指定 16,000–60,000 的偶数。
2. 「固定种子可复现」覆盖 CPU 点云、`aSeed` 与 GPU 形变 / 力场结果；帧率、巡演墙钟相位、指针世界坐标依赖环境与交互，不在逐位复现范围。GPU 与 CPU 参考容差：纯形态 < 1e-4、形变中景 < 1e-4、叠加力场 < 1e-3；`golden.mjs` 对 CPU 为 1e-6（`probe.atoms` 因 Float32 存储取 1e-6）。
3. 「帧率预算」是自适应目标而非硬保证：最小档仍有 16,000 粒子，软件光栅环境可能停在 `low`；e2e 帧率断言只要求参考机 ≥ 30 fps（实测约 120 fps）。
4. 鼠标力场只响应 `pointerType === "mouse"` 的悬停 / 移动；触屏为单指拖拽旋转轨道。
5. 泛光开关用旁路 `UnrealBloomPass` 实现，不重建材质与管线。
6. rubric 共 24 条（视觉 6 · 功能 10 · 定量 8），是 / 否二值判定；`check` 在 `reference/` 下执行，Playwright 标题匹配用字符类或单标题避免转义歧义。
7. 计数口径：Vitest 按用例（`unit.txt` 的 `Tests 140 passed`）与文件（`Test Files 10 passed`）；Playwright 按用例（`12 passed`）；`golden:verify` 按检查项（47/47）。
8. 参考机无头 Edge（Windows 11 / ANGLE D3D11 / Intel Iris Xe）可用 WebGL2；无 GPU 的 CI 会得到 `data-ready="nogpu"`，属环境限制，可换带 GPU 的 runner 或用 `--use-angle=swiftshader`（仅功能验证，帧率极低）。

## 5. 规格速查

**常量**（`inputs/rules.md` 为完整契约；下列与源码、GLSL、金值、contract test 四处一致）

| 组 | 值 |
| --- | --- |
| 种子 / 流 | `DEFAULT_SEED=0x57a2d057`（1470287959，`57A2D057`）；`SHAPE_SALT=[0x1b873593,0x2f9e44a1,0x6a09e667,0x3c6ef372]`；`ATOM_SALT=0x9e3779b9` |
| 形态 | 0 星云 nebula · 1 螺旋星系 galaxy · 2 蝶翼 butterfly · 3 涟漪 ripple（`SHAPES` / `data-shape` / `?shape=`） |
| 形变 | `SPREAD 0.45 · ARC 1.6 · ROT 1.3 · LIFT 0.9` |
| 力场 | `σ 2.4 · PUSH 1.6 · LIFT 0.9 · SWIRL 2.2 · HOVER 0.6`；低通速率 7/s；`active = strength > 0.01` |
| 相机 | 默认 `yaw 0.55 / pitch 0.26 / dist 14.5`；dist [7,36]；pitch [−1.25,1.35]；0.0055 rad/px；缩放 e^(Δy·0.0012)；自动 0.12 rad/s；阻尼 8/s；fov 42° |
| 时间线 | `TOUR_HOLD 2.6 s · TOUR_MORPH 1.9 s · TOUR_CYCLE 18.0 s` |
| 画质 | `low 16,000 / 1.25 · mid 32,000 / 1.5 · high 60,000 / 2`；`22 / 14 / 45 / 300 / 2000 / 4000 / 0.08`；`initialTierIndex(w)=w<760?1:2` |
| 渲染 | `POINT_SIZE 38`、点径上限 `26·dpr`、`CLEAR_COLOR 0x05060f`、`BLOOM 0.42 / 0.42 / 0.55`、`PROBE_K 32`、探针目标 32×1 `RGBA32F` |

**URL 参数**（只读一次）：`?seed=<hex1–8 或文本>`、`?tier=low|mid|high`、`?n=<16000–60000 偶数>`（置 `countOverride`，调速器不再自动改档）、`?bloom=0`、`?shape=nebula|galaxy|butterfly|ripple|0|1|2|3`（直接定格并停巡演）。运行期改种子以 `history.replaceState` 写回 `?seed=XXXXXXXX`，保留其它参数。

**键盘**：`1–4` 切形态 · `Space` 开合自动巡演 · `R` 复位视角 · `B` 泛光 · 种子框内 `Enter` 应用 · `Tab` 顺序为 skip-link → 画布 → 胶囊 → 控件；输入控件内数字 / 空格不误触；`Ctrl/Meta/Alt` 组合不拦截。

**`window.__loom`**：`version "1.0"`、`topicId`、`defaultSeed 1470287959`、`shapes`、`probeCount 32`；`state()`（ready / webgl / gpu / seed / seedHex / count / tier / tierName / shape / shapeIndex / from / to / progress / phase / autoTour / paused / reducedMotion / bloom / orbit{…} / field{…} / fps / frameMs / frames / rafActive / dpr / width / height / canvasWidth / canvasHeight / stats{computeMs,bootMs,firstFrameMs,buildMs}）；`setShape · setAutoTour · setPaused · freeze · release · setField · clearField · setBloom · setTier · setSeed · orbit.{get,set,reset} · probeMorph · probeField · gpuProbe · target · color · fingerprint · stats · info`（`stats().targetsBytes = count·96`）。完整字段表见 `inputs/rules.md §5.6–§5.8`。

## 6. 实测结果（参考机：Windows 11 · Node v22.23.4 · 无头 Edge（msedge）· ANGLE Intel Iris Xe Direct3D11）

| 项目 | 命令 | 实测 | 阈值 / 结论 | 证据 |
| --- | --- | --- | --- | --- |
| 单元测试 | `npm test` | **10 文件 140 passed**（5.72 s）：rng 13 · palette 11 · shapes 12 · morph 13 · field 12 · orbit 13 · timeline 16 · quality 13 · golden 10 · contract 27 | 全过 | `evidence/unit.txt` |
| 端到端 | `npm run test:e2e` | **12 passed (52.4 s)**，1 worker，msedge headless 1280×900（+ reduced-motion 与 390×844 自建上下文） | 全过，全程零外链零报错 | `evidence/e2e.txt` |
| 独立金值 | `node tools/golden.mjs --verify` | **47/47 MATCH · 102 ms**；`targetsSha256=e079786710cada4f…`；最大误差量级 1e-8 及以下 | 47 项，容差 1e-6（字节 / 哈希精确） | `evidence/golden-verify.txt` |
| GPU 探针 | e2e 02 | 断言阈值：纯形态 / 形变中景 < 1e-4、叠加力场 < 1e-3（实测余量充足：纯形态 1e-10 量级、形变约 3e-6、力场约 5e-5） | 全过且严格 > 0（非平凡） | `evidence/e2e.txt` |
| CPU 参考 | e2e 02 / unit | 浏览器内 12 形变 + 4 力场最大误差 < 1e-9；单测容差 1e-6 | 全过 | `evidence/e2e.txt`、`unit.txt` |
| 体积 | `npm run size` | JS gzip **132,534 B**（raw 511,043 B）· CSS gzip **2,337 B**（raw 7,114 B）· HTML gzip 2,232 B（raw 6,159 B） | JS ≤ 307,200 · CSS ≤ 16,384 → PASS | `evidence/size.txt` |
| 首屏 | `npm run startup` | computeMs `[198.9, 186.3, 154.0]` 中位 **186.3 ms**；bootMs `[694.8, 332.4, 278.1]` 中位 **332.4 ms**；firstFrameMs `[694.6, 332.3, 278.0]`；readyAt 中位 707 ms；frames 推进；errors 0 | compute ≤ 500 · boot ≤ 1500 → PASS | `evidence/startup.txt` |
| 帧率 | e2e 03 / 07 / 12 | 桌面 1280×900 约 120 fps；移动 390×844 初始 79–86 fps（随后自动升 high），断言 fps ≥ 30 | ≥ 30 | `evidence/e2e.txt` |
| 对比度 | unit contract | 25 / 25 通过；最低文本 `ink3 on panelDeep` 5.9；最低 UI `accent on panelDeep` 5.77 | 文本 ≥ 4.5 · UI ≥ 3.0 · 边框 ≥ 1.0 | `evidence/unit.txt`、`inputs/design-tokens.json` |
| 点云素材 | — | `particle-targets.bin` 5,760,000 B · sha256 `e079786710cada4ff50f870966bfb09e646a8c137477959b90f07a97e5433195`；`particle-golden.json` 61,762 B | 与 bin 前 32 粒子互证 | `evidence/golden-verify.txt`、`unit.txt` |

**截图清单**（`reference/evidence/screens/`）

| 文件 | 内容 |
| --- | --- |
| `initial-nebula.png`（1280×900） | 桌面首屏：星云 · 60,000 · 高 · 120 fps 左右 |
| `morph-galaxy-butterfly.png`（1200×631） | `freeze(1,2,0.5)` 星系→蝶翼 50% 中景（`#stage` 元素图） |
| `field-hover.png`（1280×900） | 鼠标悬停力场（星云定格 + 指针在画布中心附近，强度低通升至 0.6，粒子让路、上浮、打旋） |
| `bloom-off.png`（1280×900） | 泛光关闭态（蝶翼定格，与开启态同画面，亮度差 > 0.15） |
| `reduced-motion.png`（1280×900） | reduced-motion 静态定格（涟漪形态、巡演按钮禁用、HUD「静态渲染」） |
| `mobile-390.png`（780×2278，DPR 2 整页） | 移动端初始 mid / 32,000 状态：HUD 2 列、胶囊 2 列、控件单列、触控 ≥ 44 px |

## 7. 验收自检（对应 `rubric/` 24 条，详见 `rubric/rubric.md`）

| 类别 | 条目 | 自检结论 | 主要证据 |
| --- | --- | --- | --- |
| 视觉 6 | V-01 首屏构图与不过曝 · V-02 四形态两两可辨 · V-03 泛光开关亮度差 · V-04 形变中景连续 · V-05 令牌 / 三态 / 对比度 25 组 · V-06 移动端不溢出 | 6 / 6「是」 | `e2e.txt`、6 张截图、`design-tokens.json`、`style-panel.svg` |
| 功能 10 | F-01 确定性生成与指纹 · F-02 四形态几何与金值 · F-03 形变 12 例 · F-04 力场 4 例 · F-05 轨道相机 · F-06 时间线与巡演 · F-07 胶囊与键盘 · F-08 种子输入 / 深链 / 编辑守护 · F-09 泛光与三档 / URL · F-10 reduced-motion 与无障碍 | 10 / 10「是」 | `unit.txt`、`e2e.txt`、`rules.md` |
| 定量 8 | Q-01 golden 47/47 · Q-02 CPU < 1e-9 · Q-03 GPU < 1e-4 / < 1e-3 · Q-04 帧率与粒子数 · Q-05 体积 · Q-06 首屏 · Q-07 供应链与零外链 · Q-08 移动端定量与自动升档 | 8 / 8「是」 | `golden-verify.txt`、`size.txt`、`startup.txt`、`e2e.txt`、`SHA256SUMS` |

每条 `check` 命令均已在参考机实跑通过（退出码 0 且输出命中判定数值）；可在 `reference/` 下原样重跑复核。

## 8. 来源、授权与边界

- **来源**：`inputs/` 六件素材、`brief/`、`rubric/`、`README.md`、`SOURCES.md` 与全部点云 / 金值均为本交付原创合成（固定种子，无真实生产数据、无个人隐私）；逐项来源、生成脚本、构建期第三方许可与平台同类题统计见 `SOURCES.md`。
- **许可**：代码（`reference/src`、`scripts`、`tools`、`tests`、`e2e` 与配置）Apache-2.0，全文见 `LICENSE`；文档、图形、金值与 rubric（`brief`、`inputs` 的 md / json / svg、`rubric`、`README.md`、`SOURCES.md`、`evidence` 文本与截图）CC BY 4.0；**均允许用于 AI 训练与改写**。第三方：three 0.170.0 MIT（运行时唯一依赖，许可证随 `npm ci` 安装并可由 `tests/contract.test.ts` 校验）；构建与测试期工具 vite / vitest / typescript / @playwright/test / @types/* 仅开发依赖，不进入产物。详见 `NOTICE`。
- **边界**：不含后端、账号、多端同步、录屏导出；不承诺软件光栅环境下 30 fps；触屏不施加力场；数值契约自 v1 冻结，改动任一常量都会使 `golden:verify` 失败。
