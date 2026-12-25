# 星尘织机 Stardust Loom · 验收 rubric（24 条是 / 否判定）

- **选题标识**：`StardustLoom-Particles3D-v1` ｜ rubric 版本 `1.0` ｜ 共 **24 条**（视觉 6 · 功能 10 · 定量 8）
- **评分口径**：每条为「是 / 否」二值判定；全部 24 条预期为「是」。每条给出「判定内容 / 检查命令 / 证据文件」，评审可原样重跑。
- **判定原则**：`check` 命令退出码为 0 且输出与判定内容一致 → 「是」；任一处不等（数值超容差、元素缺失、断言失败）→ 「否」。
- **文件关系**：本文件由脚本从 `rubric/rubric.yaml` 程序化生成（yaml 为唯一事实源，二者条目逐字一致）。
- **证据路径**：`evidence/…` 相对 `reference/`；`inputs/…` 与 `reference/evidence/SHA256SUMS` 相对仓库根；`reference/dist` 为随仓提交的构建产物。

## 一键复现

```bash
cd reference
npm ci && npm run build && npm test && npm run test:e2e && npm run size && npm run startup
node tools/golden.mjs --verify
# 哈希校验在仓库根目录执行：
cd .. && sha256sum -c reference/evidence/SHA256SUMS
```

> 说明：`npm ci`、`npm test`、`npm run test:e2e`、`npm run size`、`npm run startup`、`node tools/golden.mjs --verify` 均在 `reference/` 下执行（e2e 与 startup 需要 `npm run preview` 常驻 `127.0.0.1:4178`，Playwright 会自动拉起或复用）；`sha256sum -c` 要回到仓库根执行。参考实测为 Windows 11 + Node 22 + 无头 Edge（ANGLE / Intel Iris Xe），e2e 断言 12 passed、单测 10 文件 140 passed。

## 一览

| 类别 | 条数 | 预期「是」 | 编号 |
|---|---|---|---|
| 视觉 | 6 | 6 | **V-01**、**V-02**、**V-03**、**V-04**、**V-05**、**V-06** |
| 功能 | 10 | 10 | **F-01**、**F-02**、**F-03**、**F-04**、**F-05**、**F-06**、**F-07**、**F-08**、**F-09**、**F-10** |
| 定量 | 8 | 8 | **Q-01**、**Q-02**、**Q-03**、**Q-04**、**Q-05**、**Q-06**、**Q-07**、**Q-08** |

## 视觉（6 条）

评分对象：首屏与四形态画面、泛光强弱、形变中景、主题令牌 / 控件三态 / 对比度、移动端版式。以 e2e 像素采样断言 + 截图为据。

| 编号 | 判定内容（是 / 否） | 预期 | 检查命令（在 `reference/` 下执行） | 证据 |
|---|---|---|---|---|
| **V-01** | 深空天文台主题首屏构图正确、画面真实出图且不过曝：1280×900 打开根路径，html[data-ready="1"]、data-shape="nebula"、data-bloom="1"，title 含「星尘织机 Stardust Loom」，meta topic-id 为 StardustLoom-Particles3D-v1；HUD 六格初始读数为 星云 / 巡演·停留或形变相位 / 60,000 / N fps / 高 · 60,000 / 57A2D057；画布 16:9（宽 > 800、高 > 400、canvasWidth = round(width·dpr)），1400 ms 后像素采样 亮部占比 lit ∈ (0.02, 0.75)（既不是空屏也不是整屏死白）、背景近 #05060f（bg[0] < 90、bg[2] < 120）、平均亮度 mean > 6；页面无横向溢出；零外链零报错 | 是 | `npx playwright test -g "01 首屏"` | `evidence/e2e.txt`、`evidence/screens/initial-nebula.png`、`inputs/design-tokens.json` |
| **V-02** | 四形态「星云 / 螺旋星系 / 蝶翼 / 涟漪」在画面上两两可辨且 HUD 与胶囊同步：自动巡演由星云起形变到螺旋星系，HUD hud-phase 匹配「星云→螺旋星系 NN%」，过半后 hud-shape 变「螺旋星系」、#btn-shape-1 aria-pressed=true 且 #btn-shape-0=false、html[data-shape="galaxy"]，停留相位文案为「巡演 · 停留 X.X s」；三个不同画面 freeze(2,2,0)（蝶翼终态）、freeze(1,1,0)（星系终态）、freeze(0,1,0.5)（星云→星系中景）与 freeze(1,2,0.5) 的 #stage 截图两两字节不等；六张证据截图均为真实渲染画面 | 是 | `npx playwright test -g "0[35] "` | `evidence/e2e.txt`、`evidence/screens/initial-nebula.png`、`evidence/screens/morph-galaxy-butterfly.png` |
| **V-03** | 泛光后处理开 / 关的亮度差肉眼与数值均可辨且开启时不过曝：同一画面（freeze(2,2,0)、setField(0,0,0,0) 静止）在泛光开时采样 on，点 #btn-bloom 关闭后采样 off，断言 off.mean < on.mean 且 on.mean − off.mean > 0.15；开启态亮部占比仍 ∈ (0.02, 0.75)（e2e 01 同口径）；按钮文案「✦ 泛光：开」↔「✧ 泛光：关」、aria-pressed、html[data-bloom]、info.bloom 四者同步；按 B 键可切回开启；关闭态截图 bloom-off.png 可见高光收敛 | 是 | `npx playwright test -g "0[19] "` | `evidence/e2e.txt`、`evidence/screens/bloom-off.png`、`evidence/screens/initial-nebula.png` |
| **V-04** | 形变中景是连续过渡而非硬切：freeze(1,2,0.5) 后 state 为 paused=true、autoTour=false、phase="morph"、progress=0.5、from=1、to=2、shape="butterfly"，HUD 相位显示「螺旋星系→蝶翼 50%」，html[data-shape="butterfly"]；停留 350 ms 期间 frames 继续增长而 progress 保持 0.5（冻结只停语义时间不停渲染）；#stage 截图为 morph-galaxy-butterfly.png（1200×631），与星系终态、蝶翼终态、星云→星系 50% 三张均不相同；release() 后收敛到蝶翼终态（progress=1、phase="hold"、paused=false、HUD「定格 · 蝶翼」） | 是 | `npx playwright test -g "05 形变"` | `evidence/e2e.txt`、`evidence/screens/morph-galaxy-butterfly.png` |
| **V-05** | 主题令牌落地、控件三态与对比度全部达标：18 个颜色令牌为互异小写 HEX 且每个 --css-var 以字面量出现在 styles.css；25 组对比度重算全部通过（文本组 ≥ 4.5、UI 组 ≥ 3.0、边框组 ≥ 1.0），最低文本 ink3 on panelDeep = 5.9、最低 UI accent on panelDeep = 5.77；.btn:hover:not(:disabled) 实测背景 rgb(31, 43, 85) / 边框 rgb(124, 140, 255)；:focus-visible 为 3px solid #9fb0ff（计算色 rgb(159, 176, 255)）、offset 2px（画布 −3px）；胶囊 aria-pressed=true 实测背景 rgb(124, 140, 255)、字 rgb(7, 10, 26)；.btn:disabled 为 opacity 0.42 + cursor not-allowed；.btn 最小 44×44 px、输入与下拉 min-height 44px；skip-link 聚焦后 top ∈ [10, 14] px；设计口径与 style-panel.svg 一致 | 是 | `npx vitest run tests/contract.test.ts; npx playwright test -g "11 "` | `evidence/unit.txt`、`evidence/e2e.txt`、`inputs/design-tokens.json`、`inputs/style-panel.svg` |
| **V-06** | 移动端 390×844（触屏、DPR 2）版式成立且不溢出：初始为窄屏档 mid / 32,000、dpr 1.5、画布逻辑宽 ∈ [340, 390]；document 与 body 的 scrollWidth − clientWidth ≤ 0（无横向溢出）；计算样式 HUD 2 列、形态胶囊 2 列、控件组单列、舞台内操作提示隐藏、页脚键盘提示隐藏，舞台高宽比 ∈ (1.2, 1.3)（4/5 竖幅）；全部 button / input / select 可见且命中区域 ≥ 44×44 px；画面像素采样 lit ∈ (0.01, 0.8)；整页截图 mobile-390.png（780×2278，初始 32,000 状态）可见单列布局与可读文字 | 是 | `npx playwright test -g "12 移动端"` | `evidence/e2e.txt`、`evidence/screens/mobile-390.png` |

## 功能（10 条）

评分对象：确定性生成、四形态几何契约、形变 / 力场内核、轨道相机、时间线巡演、胶囊与键盘、种子输入与深链、泛光与三档 / URL 参数、reduced-motion 与无障碍。

| 编号 | 判定内容（是 / 否） | 预期 | 检查命令（在 `reference/` 下执行） | 证据 |
|---|---|---|---|---|
| **F-01** | 生成确定且可复现：mulberry32 与独立参考实现 64 位逐位一致，种子 0x57a2d057 前三输出锁定为 0.4178000525571406 / 0.820752345956862 / 0.14771396783180535，输出恒在 [0, 1)；hashSeed 已知向量 hashSeed('hello')=0x4f9f2cab、hashSeed('')=0x811c9dc5、hashSeed('星尘')=0x20190102；gaussian 恰好消耗 2 个均匀数且 40000 样本均值在 ±0.03、方差在 0.94–1.06；generateTargets(4096) 两次运行 float32 数组逐位相等；浏览器内默认指纹为 8 位大写 HEX，跨重载与 ?seed=57a2d057 小写深链指纹相同，换种子后指纹改变 | 是 | `npx vitest run tests/rng.test.ts tests/shapes.test.ts; npx playwright test -g "08 种子"` | `evidence/unit.txt`、`evidence/e2e.txt`、`inputs/particle-golden.json` |
| **F-02** | 四形态生成器几何契约与金值一致：默认种子 60,000 粒子下 星云 / 螺旋星系 / 蝶翼 / 涟漪 的 centroid、rmsRadius（绕质心 sqrt(mean(\|p − centroid\|²))，与 build-golden 同口径）、maxRadius（到原点 max\|p\|）、bbox、meanColor 对 particle-golden.json 误差 < 1e-6；探针前 32 粒子 pos / color 与 probe.targets 误差 < 1e-6；aSeed 逐粒子 (delay, swirl, size, phase) 与 probe.atoms 误差 < 1e-6 且等于 Math.fround(rng()) 流；蝶翼左右精确镜像逐位相等、奇数 count 末粒子落 (0, ≈0.04, 0) 色 (1, ≈0.95, ≈0.8)；星系核球半径有界、旋臂 r ∈ [0.65, 6.0]；涟漪 \|y\| 不超过振幅包络；星云粒子落 6σ 包络内 | 是 | `npx vitest run tests/shapes.test.ts` | `evidence/unit.txt`、`inputs/particle-golden.json`、`inputs/rules.md` |
| **F-03** | 形变内核 CPU 参考与 GLSL 同构：常数 MORPH_SPREAD=0.45 / MORPH_ARC=1.6 / MORPH_ROT=1.3 / MORPH_LIFT=0.9；localProgress 边界正确（delay=1 在 p=SPREAD 时 0、p=SPREAD+1e-6 时 > 0）；ease 单调对称；p=0 恒等 A 逐位、p=1 到达 B、swirl=0 时为线性插值、s=0.5 时旋转上浮公式吻合、swirl 变号反向、弧高关于 s 对称且中点 \|y\| 偏移 ∈ (0.7, 1.45)；金值 12 例（0→1 / 1→2 / 2→3 / 3→0 × p=0.25 / 0.5 / 0.75，每例 32 探针）最大误差 < 1e-6 | 是 | `npx vitest run tests/morph.test.ts` | `evidence/unit.txt`、`inputs/particle-golden.json` |
| **F-04** | 鼠标力场内核 CPU 参考与 GLSL 同构：常数 FIELD_SIGMA=2.4 / FIELD_PUSH=1.6 / FIELD_LIFT=0.9 / FIELD_SWIRL=2.2 / FIELD_HOVER=0.6；fieldGain 中心为 1、r=σ 处为 e^(−0.5)、各向同性；S ≤ 0 恒等返回新数组、S > 1 钳制到 1；中心粒子被抬起 y=LIFT 且 x/z≈0；上浮量 ∝ g、推离与涡旋方向正确；对独立参考实现 200 组随机输入 closeTo 12 位小数；金值 4 例（1→2@0.5 [2.4,0.6,−1.2] S0.85 · 2→3@0.5 [−1.5,0.3,2.0] S0.6 · 0→1@0.75 [0,0,0] S1 · 3→0@0.25 [1.2,−0.4,3.1] S0.35）误差 < 1e-6；approachStrength 满足 k = 1 − e^(−7dt)、单调不越过、0.6→0 在 0.6–1.0 s 内衰减到 0.002 以下 | 是 | `npx vitest run tests/field.test.ts` | `evidence/unit.txt`、`inputs/particle-golden.json` |
| **F-05** | 轨道相机可达、可夹取、可复位：默认 { yaw: 0.55, pitch: 0.26, dist: 14.5 }，俯仰夹取 [−1.25, 1.35]、距离夹取 [7, 36]，拖拽速率 0.0055 /px、滚轮指数 e^(Δy·0.0012)、阻尼 k = 1 − e^(−8dt)、自动旋转 0.12 rad/s，eye() 模长等于 dist；浏览器内拖拽 (+120, +100) px 后 goalYaw ≈ 0.55 − 0.66、goalPitch ≈ 0.26 + 0.55，释放 650 ms 后实际值阻尼收敛到目标；滚轮 +300 使 goalDist ≈ 14.5·e^0.36，猛滚夹到 36 与 7；点 #btn-reset 播报「视角已复位到默认机位」并阻尼回位；拖 +200 px 后按 R、拖 (−150, +40) 后双击画布同样复位 | 是 | `npx vitest run tests/orbit.test.ts; npx playwright test -g "06 "` | `evidence/unit.txt`、`evidence/e2e.txt` |
| **F-06** | 时间线节拍与自动巡演：TOUR_HOLD=2.6 s、TOUR_MORPH=1.9 s、TOUR_CYCLE=18.0 s；每槽先 hold 再 morph，morph 进度 = (τ − 2.6)/1.9，过半（progress ≥ 0.5）时 index 切到 to；跨槽与 18 s 周期取模、setShape 从当前显示形态出发、setAuto 开 → 从当前形态重新停留、暂停 / 冻结 / 释放语义齐全；浏览器内自动巡演 waitState 捕获 morph（from 0 to 1）时 progress ∈ (0, 0.95)、frames 增长 > 30、fps ≥ 30、hud-phase 匹配「星云→螺旋星系 NN%」、hud-fps 匹配 ^\d+ fps$；过半后 shapeIndex=1、from=1、to=2，随后进入「巡演 · 停留」相位 | 是 | `npx vitest run tests/timeline.test.ts; npx playwright test -g "03 "` | `evidence/unit.txt`、`evidence/e2e.txt` |
| **F-07** | 形态胶囊与键盘映射完整：点击 #btn-shape-2 后 autoTour=false、to=2、phase="morph"，播报「已切换到蝶翼形态」，到达后 #btn-shape-2 aria-pressed=true、data-shape="butterfly"、hud-shape「蝶翼」、hud-phase「定格 · 蝶翼」；焦点在胶囊上按 4 切到涟漪（播报「已切换到涟漪形态」）；焦点在 #seed-input 内按 End 并键入 2 不改变形态（输入控件内不误触）；聚焦 #btn-tour 按 Space 开启巡演（aria-pressed=true、文案「⟳ 自动巡演：开」、播报含「自动巡演已开启，从涟漪继续」）；失焦后再按 Space 关闭（aria-pressed=false、文案「⟳ 自动巡演：关」）；带 Ctrl / Meta / Alt 的组合键不拦截 | 是 | `npx playwright test -g "04 "` | `evidence/e2e.txt` |
| **F-08** | 种子输入、URL 深链与编辑守护：应用 DEADBEEF 后 seed=0xdeadbeef、seedHex="DEADBEEF"、count=60000、URL 含 seed=DEADBEEF、hud-seed 同步、播报匹配「种子已设为 DEADBEEF，60,000 个粒子已重建（ms ms）」、指纹改变，且 ?seed=DEADBEEF 新会话指纹一致；重复应用播报「种子未变（DEADBEEF），粒子未重建」；输入任意文本 stardust loom 后等 300 ms 输入框仍为该文本（编辑期间不被定时回写冲掉），按 Enter 后 seed=1665286570=634241AA 并写回 URL；提交纯空白播报「种子为空，未更改」且 seed 不变；setSeed('hello') 返回 0x4f9f2cab 并同步 HUD / 输入框 / URL；点 #btn-random-seed 得到新 8 位 HEX 种子且粒子数不变 | 是 | `npx playwright test -g "08 种子"` | `evidence/e2e.txt`、`inputs/rules.md` |
| **F-09** | 泛光开关、三档画质与 URL 参数：关闭泛光后 data-bloom="0"、aria-pressed=false、文案「✧ 泛光：关」、播报「泛光后处理已关闭」、info.bloom=false，B 键切回后 aria-pressed=true；setTier('low') → count 16000、tier="low"、tierName「低」、targetsBytes=16000·96、select 值 low、HUD「16,000」「低 · 16,000」、播报「画质已切换为低档，16,000 粒子」、canvas aria-label 含「16,000 个粒子的」且仍出图；mid → 32000 / 「中 · 32,000」；下拉框选 high → 60000 / 「高 · 60,000」；深链 ?tier=mid → (mid, 32000)，?n=20000 → count 20000 且 targetsBytes=20000·96，?n=20001 非法回退 60000，?bloom=0 启动即关，?shape=ripple 直接定格涟漪（autoTour=false、phase=hold、progress=1、aria-pressed） | 是 | `npx vitest run tests/quality.test.ts; npx playwright test -g "09 "` | `evidence/unit.txt`、`evidence/e2e.txt` |
| **F-10** | reduced-motion 降级无障碍且静态可操作：reducedMotion 上下文下 state 为 reducedMotion=true、rafActive=false、autoTour=false、fps=0、shape=nebula、phase=hold、progress=1、from=to=0，data-reduced-motion="1"，#btn-tour 禁用（opacity 0.42、cursor not-allowed）文案「⟳ 自动巡演：关（降级）」、hud-fps「静态渲染」、hud-phase「定格 · 星云」、播报含「已按减少动态效果加载：60,000 个粒子，星云形态，静态渲染」，过渡时长全为 0s，600 ms 内 frames 不增长；点 #btn-shape-2 直达蝶翼（from=to=2、progress=1、frames 仅 +1–2），按 4 直达涟漪，点泛光仅补 1 帧。无障碍：Tab 聚焦 skip-link 且 bbox.top ∈ [10, 14]，Enter 跳到 #loom-canvas（activeElement、URL #loom-canvas、焦点环 3px solid rgb(159, 176, 255) offset −3px），再 Tab 到 btn-shape-0 offset 2px；canvas aria-label 随形态与相位更新（含「蝶翼形态，已定格，轨道偏航 … 弧度」）；#sr-status 为 role=status aria-live=polite、#fatal 为 role=alert 且 hidden、h1 唯一、全部控件有可读名称 | 是 | `npx playwright test -g "1[01] "` | `evidence/e2e.txt`、`evidence/screens/reduced-motion.png` |

## 定量（8 条）

评分对象：独立金值工具 47 项、CPU / GPU 精度阈值、帧率与粒子数、体积预算、首屏预算、供应链与零外链、移动端定量。

| 编号 | 判定内容（是 / 否） | 预期 | 检查命令（在 `reference/` 下执行） | 证据 |
|---|---|---|---|---|
| **Q-01** | 独立金值工具 47/47 全对且真正独立：tools/golden.mjs 只 import node:crypto / node:fs / node:path / node:url 四个内置模块，不引用 ../src/ 也不依赖 three；`node tools/golden.mjs --verify` 退出码 0，输出恰 47 行 MATCH（含 targets.bytes、targets.sha256、四形态 stats×5=20、四形态 probe.targets.pos/color=8、probe.atoms=1、12 行 ^MATCH morph\.、4 行 ^MATCH field\.），无 DIFF，末行 SUMMARY 47/47 MATCH 且含 targetsSha256=e079786710cada4f…，实测耗时 102 ms；无参数调用非零退出并在 stderr 打印含 --verify 的用法 | 是 | `node tools/golden.mjs --verify; npx vitest run tests/golden.test.ts` | `evidence/golden-verify.txt`、`evidence/unit.txt`、`inputs/particle-golden.json` |
| **Q-02** | CPU 参考与金值精度：单元测试 tests/morph.test.ts 的 12 个形变用例与 tests/field.test.ts 的 4 个力场用例在 1e-6 容差下全部通过；e2e 02 在浏览器 evaluate 内用同一套 CPU 实现重算 12 形变 + 4 力场用例，断言 cpu_morph 与 cpu_field 最大绝对误差均 < 1e-9（对 probe.targets 的 pos / color 重算亦 < 1e-6）；golden.mjs 47 项逐项 tol=0.000001 全部 MATCH（实测最大误差量级 1e-8 及以下） | 是 | `npx playwright test -g "02 金值"; npx vitest run tests/morph.test.ts tests/field.test.ts` | `evidence/e2e.txt`、`evidence/unit.txt`、`evidence/golden-verify.txt` |
| **Q-03** | GPU 着色器探针（与主渲染共用 LOOM_COMMON）误差在阈值内：先 setField(0,0,0,0) 归零力场，再逐个 freeze(s,s,0) + gpuProbe() 回读前 32 粒子，对四形态 probe.targets 的 pos 最大误差 < 1e-4；freeze(1,2,0.5)（螺旋星系→蝶翼中景）对金值 morph case 最大误差 < 1e-4 且严格 > 0（确非恒等）；freeze(1,2,0.5) 叠 setField(2.4,0.6,−1.2,0.85) 对金值 field case0 最大误差 < 1e-3 且严格 > 0；探针材质不含 uTime / uIdle（不混入呼吸抖动） | 是 | `npx playwright test -g "02 金值"` | `evidence/e2e.txt`、`inputs/particle-golden.json`、`inputs/rules.md` |
| **Q-04** | 帧率与粒子数定量：参考机（Windows 11 / 无头 Edge / ANGLE Intel Iris Xe，1280×900）在 60,000 粒子 + 泛光下实测约 120 fps，e2e 03（自动巡演）、07（鼠标力场悬停期间）、12（移动端升档后）均断言 fps ≥ 30 且帧循环在窗口内持续推进；三档 TIERS 为 low 16,000 / mid 32,000 / high 60,000，dpr 上限 1.25 / 1.5 / 2，targetsBytes = count·96（60,000 → 5,760,000）；?n=20000 → count 20000；初档规则 initialTierIndex(width) = width < 760 ? 1 : 2 | 是 | `npx playwright test -g "0[379] "; npx vitest run tests/quality.test.ts` | `evidence/e2e.txt`、`evidence/unit.txt` |
| **Q-05** | 构建体积预算：`npm run size` 输出 PASS —— JS gzip 132,534 B ≤ 307,200 B（raw 511,043 B，入口 index-DegN8p1l.js），CSS gzip 2,337 B ≤ 16,384 B（raw 7,114 B，index-CC7WBZlv.css），HTML gzip 2,232 B（raw 6,159 B）；运行时 dependencies 仅 three ^0.170.0，devDependencies 仅 @playwright/test / @types/node / @types/three / typescript / vite / vitest | 是 | `npm run size; npx vitest run tests/contract.test.ts` | `evidence/size.txt`、`evidence/unit.txt`、`reference/dist` |
| **Q-06** | 首屏预算：`npm run startup` 三次冷载（每次新 context，1280×900，msedge headless），computeMs = [198.9, 186.3, 154.0] 中位 186.3 ms ≤ 500 ms；bootMs = [694.8, 332.4, 278.1] 中位 332.4 ms ≤ 1500 ms；firstFrameMs = [694.6, 332.3, 278.0]；readyAtMs = [1122, 707, 589] 中位 707 ms；每次等 600 ms 后 frames 增长 ≥ 5、canvas 1 个、按钮 9 个、gpu 为 ANGLE (Intel Iris Xe Direct3D11) + WebGL 2.0；console / pageerror 均为 0，末行 PASS 首屏预算达标 | 是 | `npm run startup` | `evidence/startup.txt` |
| **Q-07** | 供应链与运行时边界干净：evidence/SHA256SUMS 共 20 行（inputs 6 件 + dist 3 件 + evidence 文本 5 件 + 截图 6 张），在仓库根执行 sha256sum -c 全部 OK，其中 particle-targets.bin 5,760,000 B 且 sha256 为 e079786710cada4ff50f870966bfb09e646a8c137477959b90f07a97e5433195、particle-golden.json 61,762 B、design-tokens.json 8,476 B；全部 e2e 运行期间除 http://127.0.0.1:4178 与 data: / blob: 外无任何请求，console error / pageerror / requestfailed 列表为空；index.html 无外链 src/href、favicon 为内联 data:image/svg+xml；src 10 个文件不 import 第三方库（three 除外），无 fetch / XMLHttpRequest / WebSocket / EventSource / sendBeacon / Image / AudioContext / createObjectURL；node_modules/three 版本 0.170.0 且 LICENSE 为 MIT | 是 | `npx vitest run tests/contract.test.ts; (cd .. && sha256sum -c reference/evidence/SHA256SUMS)` | `evidence/unit.txt`、`evidence/e2e.txt`、`reference/evidence/SHA256SUMS` |
| **Q-08** | 移动端定量与自动升档：390×844 / hasTouch / isMobile / deviceScaleFactor 2 上下文，初始 count=32000、tier="mid"、dpr=1.5、宽度 ∈ [340, 390]、hud-count「32,000」、hud-tier「中 · 32,000」；无横向溢出；全部控件可见且 ≥ 44×44；像素采样 lit ∈ (0.01, 0.8)；在 12 s 内自动升为 tier="high" / count=60000，播报「帧率余量充足，画质已自动升为高档（60,000 粒子）」，targetsBytes=5,760,000，hud-count「60,000」、hud-tier「高 · 60,000」、select 值 high、fps ≥ 30（初始约 79–86 fps）；tap #btn-shape-1 后 autoTour=false、to=1、播报「已切换到螺旋星系形态」，到达后 #btn-shape-1 aria-pressed=true | 是 | `npx playwright test -g "12 移动端"` | `evidence/e2e.txt`、`evidence/screens/mobile-390.png` |

---

生成自 `rubric/rubric.yaml`（version 1.0，24 条）· 全部素材原创合成 · 代码 Apache-2.0 / 文档与图形 CC BY 4.0 · 允许 AI 训练与改写。
