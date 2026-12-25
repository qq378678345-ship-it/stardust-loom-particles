# 星尘织机 Stardust Loom · 规格与规则（rules.md）

选题标识：`StardustLoom-Particles3D-v1` · 版本 1.0 · 对应交付包 `deliverables/particles/`

本文档是参考成品 `reference/` 的**行为契约**：所有数值常数、公式、状态字段都可在此查到，并与源码、标书验收点、rubric 24 条逐项对应。凡本文写出的小数，均与源码逐位一致；修改任一处必须同步修改 `src/core/*`、`src/render/stage.ts` 的 GLSL 注入与 `inputs/particle-golden.json`。

---

## 1. 素材、种子与可复现性

### 1.1 输入素材（全部原创，位于 `inputs/`）

| 文件 | 作用 |
| --- | --- |
| `design-tokens.json` | 「Loom Nocturne」18 色令牌 + CSS 变量映射 + 色板 + 25 组对比度实算 |
| `rules.md` | 本文档：生成 / 形变 / 力场 / 相机 / 时间线 / 帧率预算 / 接口契约 |
| `particle-targets.bin` | 四形态 × 60,000 粒子 × 6 float32（pos xyz + col rgb），5,760,000 字节，金值点云 |
| `particle-golden.json` | 同一份金值的摘要：meta、形态统计、32 个探针粒子的目标 / 原子属性、12 个形变用例、4 个力场用例 |
| `wireframe.svg` | 分镜参考图：四形态分镜 + 页面桌面线框 |
| `style-panel.svg` | 风格稿：色板、形态色带、粒子/控件/焦点环样式样例 |

**没有外部素材**：不加载任何图片、字体文件、远程 JSON、CDN 脚本、统计脚本或第三方贴图。`index.html` 的 favicon 是内联 `data:` SVG；字体只用系统字体栈；所有图形由 GPU 实时计算。

### 1.2 固定种子与参数

- **默认种子** `DEFAULT_SEED = 0x57a2d057`（十进制 `1470287959`，规范写法 `seedHex = "57A2D057"`）。
- URL 参数（全部可选，只读一次）：
  - `?seed=`：`^[0-9a-fA-F]{1,8}$` 视为十六进制整数；否则任意文本经 FNV-1a 折成 32 位无符号整数。`?seed=57a2d057` 与默认逐位相同。
  - `?tier=low|mid|high`：强制初始档位（未知值忽略）。
  - `?n=`：自定义粒子数。只接受 `[16000, 60000]` 内且为 2 的倍数的数（`n % 2 === 0`），否则忽略。指定 `n` 后帧率调速器不再自动改档。
  - `?bloom=0`：启动即关泛光（其他值视为开）。
  - `?shape=nebula|galaxy|butterfly|ripple|0|1|2|3`：直接定格在该形态并**停止自动巡演**（`autoTour=false`，不做入场形变）。
- 运行期换种子：`setSeed(n)` / 种子输入框（十六进制或任意文本，空串不改）→ 以当前粒子数重建四形态点云与逐粒子原子属性，`history.replaceState` 把 `?seed=<8位大写HEX>` 写回 URL，HUD 种子格同步。
- 窄屏（`window.innerWidth < 760`）未指定 `?tier` 时初始档位为 `mid`（32,000），否则 `high`（60,000）。

### 1.3 确定性保证

- 每个形态用独立随机流：`rng = mulberry32((seed ^ SHAPE_SALT[s]) >>> 0)`，`SHAPE_SALT = [0x1b873593, 0x2f9e44a1, 0x6a09e667, 0x3c6ef372]`（星云 / 星系 / 蝶翼 / 涟漪）。
- 逐粒子原子属性用另一条流：`aSeed` 流 `mulberry32((seed ^ 0x9e3779b9) >>> 0)`。
- 生成只依赖 `(seed, count, 粒子序号 i)`，与时间、帧率、GPU、窗口尺寸无关；同一 `(seed, count)` 的 `fingerprint()` 逐位一致。

---

## 2. 形态生成契约（`src/core/shapes.ts`）

通用：`mulberry32(seed)` 为 32 位状态、输出 `[0,1)` 的均匀数；`gaussian(rng)` 为 Box–Muller，**每次恰好消耗 2 个均匀数**（`u1 = max(rng(), 1e-12)`，`u2 = rng()`，返回 `sqrt(-2 ln u1)·cos(2π u2)`，无隐藏缓存）。颜色由 `rampColor(stops, t)` 在 sRGB 分量上线性插值，写出时钳到 `[0,1]`。

### 2.1 形态 0 · 星云 Nebula

四团各向异性高斯云团 `[cx, cy, cz, σ, weight]`：

| # | cx | cy | cz | σ | weight |
| --- | --- | --- | --- | --- | --- |
| 0 | −3.25 | 0.85 | −1.4 | 1.35 | 0.34 |
| 1 | 3.0 | −0.7 | 1.3 | 1.25 | 0.30 |
| 2 | 0.2 | 2.35 | 0.2 | 1.05 | 0.18 |
| 3 | −0.9 | −2.05 | 2.1 | 1.0 | 0.18 |

逐粒子：`pick = rng()` 按累计权重选团（`pick <= acc` 取首个满足者，否则末团）；`gx, gy, gz = gaussian(rng)×3`；`x = cx + gx·σ`，`y = cy + gy·σ·0.72`（压扁），`z = cz + gz·σ`；`r = |(x,y,z)|`；`t = clamp((r − 1.2)/6.2, 0, 1)`；色带 `nebula = [0 #22d3ee, 0.45 #6d7cff, 1 #b06bff]`。热核：`dLocal = |(gx,gy,gz)|`，`hot = clamp(1 − dLocal/0.55, 0, 1)`，`col = mix(col, [1, 0.96, 1], hot·0.55)`。

### 2.2 形态 1 · 螺旋星系 Spiral Galaxy

- **前 30%**（`i < count·0.3`）为金色核球：`(dx,dy,dz) = normalize(gaussian×3)`，`r = |gaussian(rng)|·0.82 + 0.04`，位置 `(dx·r, dy·r·0.82, dz·r)`，色 `rampColor(galaxy, clamp(r/2.6,0,1)·0.3)`。
- **其余 70%** 为三条对数旋臂薄盘：
  - `r = 0.65 + rng()^0.62 · 5.35`
  - `arm = i % 3`
  - `θ = arm·2π/3 + r·0.92 + gaussian(rng)·(0.14 + 0.1·r)`
  - `y = gaussian(rng)·(0.2·e^(−0.22r) + 0.03)`
  - `x = r·cos θ`，`z = r·sin θ`
  - `base = rampColor(galaxy, clamp((r − 0.65)/5.35, 0, 1))`，`gain = 0.82 + 0.3·rng()`，色 `base·gain`（可略超 1，写出时统一钳制）。
- 色带 `galaxy = [0 #ffe7b0, 0.22 #ffbe63, 0.55 #67c8ff, 1 #9a7dff]`。

### 2.3 形态 2 · 蝶翼 Butterfly

`even = count & ~1`，`half = even >> 1`。右半（`k = 0 … half−1`）逐粒子生成，再**精确镜像**到 `half + k`：位置 `(−x, y, z)`、颜色相同（因此 `x` 分布严格偶对称，`centroid.x = 0`）。`kind = rng()` 分段：

| 段 | 阈值 | 几何 | 颜色 |
| --- | --- | --- | --- |
| 躯干 BODY | `kind < 0.05` | `z = (rng()·2−1)·1.55`，`tt = |z|/1.55`，`rad = 0.1(1−0.55tt)+0.02`，`a = rng()·2π`，`x = |rad·cos a|`，`y = rad·sin a·0.9 + 0.04` | 色带 `[0 #fff7d6, 1 #ffcf6b]`，t = tt |
| 触角 ANT | `0.05 ≤ kind < 0.085` | `s = rng()`，`x = max(0.02, 0.1 + 0.78s + gaussian·0.018)`，`y = 0.12 + 0.86s² + gaussian·0.015`，`z = 1.5 + 1.05s` | 色带 `[0 #ffe9a8, 1 #ffb347]`，t = s |
| 前翅 FORE | `0.085 ≤ kind < 0.62` | `rr = sqrt(rng())`，`θ = rng()·2π`，`ex = rr cos θ`，`ez = rr sin θ`，`al = +0.52`：`x = 2.55 + ex·2.3·cos al − ez·1.5·sin al`，`z = 0.9 + ex·2.3·sin al + ez·1.5·cos al`，`y = 0.16 + 0.78(1−rr²) + 0.2·sin(1.25x + 0.4) + gaussian·0.035` | `t = clamp(rr·0.85 + 0.15·((z+0.7)/3.2), 0, 1)`，色带 `butterflyFore = [0 #ffb347, 0.55 #ff7a59, 1 #ff3d7f]`；`rr > 0.86` 时混入 `[1, 0.88, 0.64]`，权重 `((rr−0.86)/0.14)·0.6` |
| 后翅 HIND | `kind ≥ 0.62` | 同上取 `rr, θ, ex, ez`，`al = −0.32`：`x = 1.8 + ex·1.75·cos al − ez·1.3·sin al`，`z = −1.3 + ex·1.75·sin al + ez·1.3·cos al`，`y = 0.1 + 0.52(1−rr²) + 0.16·sin(1.9z) + gaussian·0.035` | 色带 `butterflyHind = [0 #8b5cf6, 0.55 #5b8cff, 1 #2dd4bf]`，t = rr；`rr > 0.86` 时混入 `[0.77, 0.71, 0.99]`，权重 `((rr−0.86)/0.14)·0.5` |

奇数 `count` 时最后一个粒子落在 `(0, 0.04, 0)`、色 `[1, 0.95, 0.8]`（本包默认 60,000 为偶数，不触发）。

### 2.4 形态 3 · 涟漪 Ripple

`r = rng()^0.58 · 5.9`，`φ = rng()·2π`，`amp = 0.85·e^(−0.18r)`，`y = amp·sin(3.4r) + gaussian(rng)·0.025·(1 − r/7)`，`x = 1.08·r·cos φ`，`z = 0.9·r·sin φ`，`crest = clamp((y/amp)·0.5 + 0.5, 0, 1)`（`amp ≤ 1e-3` 时取 0.5），色带 `ripple = [0 #1e3a8a, 0.5 #38bdf8, 1 #e8fbff]`，t = crest。

> 注：`y` 的噪声项在 `r > 7` 时为负权重（最大 `r = 5.9`，实际恒正）。`crest` 以带噪的 `y` 计算。

### 2.5 逐粒子原子属性 `aSeed`（Float32Array，count×4）

`rng = mulberry32((seed ^ 0x9e3779b9) >>> 0)`，每个粒子依次：

```
aSeed[i*4+0] = rng()                  // delay ∈ [0,1)
aSeed[i*4+1] = rng()*2 - 1            // swirl ∈ [−1,1)
aSeed[i*4+2] = 0.55 + rng()*0.9       // size  ∈ [0.55,1.45)
aSeed[i*4+3] = rng()*2*Math.PI        // phase ∈ [0,2π)
```

`aSeed` 以 **float32** 存储后进入 GPU 与金值；`particle-golden.json` 的 `probe.atoms` 即 Float32 精确值的 9 位小数。

### 2.6 默认种子的形态统计（金值，`particle-golden.json → stats`，容差 1e-6）

| 形态 | centroid | rmsRadius | maxRadius | meanColor |
| --- | --- | --- | --- | --- |
| nebula | (−0.332176703, 0.133572525, 0.324716341) | 3.7527611 | 9.503480294 | (0.381788832, 0.56718952, 0.983569075) |
| galaxy | (0.0111227, −0.00090412, 0.004779892) | 3.524637251 | 6.002994119 | (0.706507434, 0.719573686, 0.757672647) |
| butterfly | (0, 0.41787858, 0.060401564) | 2.732009578 | 4.988034298 | （见金值文件） |
| ripple | （见金值文件） | （见金值文件） | （见金值文件） | （见金值文件） |

定义（与 `scripts/build-golden.ts` 一致）：`centroid = mean(pos)`；`rmsRadius = sqrt(mean(|p − centroid|²))`（绕质心的均方根半径）；`maxRadius = max|p|`（到原点的最大半径）；`bbox = {min, max}` 分量极值；`meanColor = mean(col)`。

---

## 3. 形变与鼠标力场（`src/core/morph.ts`、`src/core/field.ts`、`src/render/stage.ts` 的 GLSL）

### 3.1 形变（A→B，全局进度 `progress ∈ [0,1]`）

常数：`MORPH_SPREAD = 0.45`，`MORPH_ARC = 1.6`，`MORPH_ROT = 1.3`，`MORPH_LIFT = 0.9`。

```
e = clamp((progress − delay·SPREAD) / (1 − SPREAD), 0, 1)      // localProgress
s = e²·(3 − 2e)                                                // ease（smoothstep）
q = A + (B − A)·s                                              // 位置线性混合
lift = sin(π·s) · swirl · ARC                                  // 弧高：swirl 的符号决定绕行方向
ang  = lift · ROT                                              // 绕 Y 轴旋转角
x' = q.x·cos(ang) − q.z·sin(ang)
z' = q.x·sin(ang) + q.z·cos(ang)
y' = q.y + lift·LIFT
```

- `progress = 0`：`e = 0 → s = 0 → lift = 0`，结果恒等于 A（逐位）。
- `progress = 1`：`e = 0`（因 `delay·SPREAD < 1`）→ `s = 1`（`spread < 1` 保证）、`sin(π)≈0`，结果恒等于 B（浮点级）。
- 弧高只依赖 `s`：同一粒子在 `s` 与 `1−s` 的 `lift` 相等（关于中点对称）。
- 弧线只旋转位置，不改颜色；GPU 端 `p = vec3(p.x*ca − p.z*sa, p.y + lift*LIFT, p.x*sa + p.z*ca)` 与上式逐项同构。

### 3.2 鼠标力场（在形变结果 `p` 上叠加，指针世界坐标 `F`、强度 `S ∈ [0,1]`）

常数：`FIELD_SIGMA = 2.4`，`FIELD_PUSH = 1.6`，`FIELD_LIFT = 0.9`，`FIELD_SWIRL = 2.2`，`FIELD_HOVER = 0.6`。

```
S = clamp(S, 0, 1)；若 S <= 0 则恒等返回 p
d  = p − F；r = sqrt(|d|² + 1e-6)；g = exp(−|d|² / (2·σ²)) · S
q  = p + (d / r)·(PUSH·g)；q.y += LIFT·g
绕通过 F 的竖轴旋转 ang = SWIRL·g：
  ux = q.x − F.x，uz = q.z − F.z
  x = F.x + ux·cos(ang) − uz·sin(ang)
  z = F.z + ux·sin(ang) + uz·cos(ang)
  y = q.y
```

- 指针位置 `F`：`PointerMove`（鼠标悬停、未拖拽）时把 NDC 经相机射线投到**过原点且垂直于相机视线**的平面，交点即 `F`。
- 强度：悬停目标 `0.6`，离开 / 按下拖拽时目标 `0`；每帧一阶低通 `cur ← cur + (target − cur)·(1 − e^(−7·dt))`，`target = 0` 且 `cur < 0.002` 时归零。
- `setField(x,y,z,strength)` 直接同时写入 `F` 与 `cur = target = clamp(strength,0,1)`，用于验收探针。
- 呼吸抖动（主顶点着色器）：`p.x += sin(uTime·0.7 + phase)·0.035·uIdle`，`p.y += cos(uTime·0.53 + phase·1.7)·0.035·uIdle`；`uIdle = 1`（正常模式），`0`（reduced-motion）。它只作用于**主渲染画面**，不进入 CPU 参考实现，也不进入 `gpuProbe`（探针材质 `LOOM_COMMON + PROBE_VERT` 只有形变与力场两项，没有 `uTime / uIdle` 项）——因此 `gpuProbe()` 的读数与金值只差 float32 精度。

### 3.3 粒子外观（主材质）

- 顶点色：`col = mix(getC(uFrom), getC(uTo), s) · (0.82 + 0.32·aSeed.z)`；`getC` 按 `uFrom/uTo` 选四组目标色。
- 点尺寸：`gl_PointSize = clamp(uSize·aSeed.z·uDpr / max(1, −mv.z), 1, 26·uDpr)`，`POINT_SIZE uSize = 38`。
- 片元：`d2 = dot(c,c)`，`d2 > 0.25` 丢弃；`glow = smoothstep(0.25, 0, d2)`，`core = smoothstep(0.035, 0, d2)`；`col = vColor·(0.05 + 0.30·glow)·uGain + vec3(1)·core·0.05·uGain`；`alpha = (0.13 + 0.34·glow)·vFade`，`vFade = 0.5 + 0.5·(aSeed.z − 0.55)/0.9`。材质为 `AdditiveBlending`、`transparent`、`depthTest:false`、`depthWrite:false`。
- 背景清屏 `CLEAR_COLOR = 0x05060f`；后处理 `EffectComposer → RenderPass → UnrealBloomPass → OutputPass`，`BLOOM = { strength: 0.42, radius: 0.42, threshold: 0.55 }`；`?bloom=0` / 关泛光时旁路 `UnrealBloomPass`（`bloomPass.enabled = false`）。

---

## 4. 轨道相机、时间线与帧率预算

### 4.1 轨道相机（`src/core/orbit.ts`，纯逻辑）

- 常数：`MIN_DIST = 7`，`MAX_DIST = 36`，`MIN_PITCH = −1.25`，`MAX_PITCH = 1.35`，`ROT_SPEED = 0.0055 rad/px`，`ZOOM_RATE = 0.0012`，`AUTO_SPEED = 0.12 rad/s`，`DAMPING = 8 /s`。
- 默认：`ORBIT_DEFAULTS = { yaw: 0.55, pitch: 0.26, dist: 14.5 }`。
- `drag(dx, dy)`：`goalYaw −= dx·ROT_SPEED`；`goalPitch = clamp(goalPitch + dy·ROT_SPEED, MIN_PITCH, MAX_PITCH)`（向右拖画面跟随手指；向下拖抬高俯仰）。
- `zoom(deltaY)`：`goalDist = clamp(goalDist·e^(deltaY·ZOOM_RATE), 7, 36)`（向下滚拉远）。
- `update(dt, autoRotate)`：`autoRotate` 时 `goalYaw += 0.12·dt`；`k = 1 − e^(−8dt)`，`yaw/pitch/dist` 向各自目标线性趋近。
- `eye() = dist·(cos p·sin y, sin p, cos p·cos y)`；相机 `PerspectiveCamera(42°, near 0.1, far 200)` 看向原点。
- `reset()` 把三个目标设回默认（阻尼回位）；`?` reduced-motion 下 `snap()` 立即到位。双击画布、`R` 键、`⌂ 复位视角` 按钮都调用 `resetCamera()`。
- 自动旋转仅在 `timeline.auto && !dragging && !reducedMotion` 时启用。
- 触屏：单指拖拽旋转（`touch-action:none`，Pointer Events 统一处理）；滚轮为鼠标专属。
- 相机变化不影响 `gpuProbe`（探针用独立相机与独立渲染目标）。

### 4.2 时间线（`src/core/timeline.ts`）

- `SHAPE_SLOTS = 4`，`TOUR_HOLD = 2.6 s`，`TOUR_MORPH = 1.9 s`，`TOUR_CYCLE = 4·(2.6+1.9) = 18.0 s`。
- 自动模式：每槽 `tau ∈ [0, 4.5)`；`tau < 2.6` 为 `hold`（`progress = 0`，`index = slot`）；否则 `morph`，`progress = (tau − 2.6)/1.9`，`index = progress < 0.5 ? slot : next`，`from = slot`，`to = (slot+1) % 4`；`tau ≥ 4.5` 进下一槽。
- `sample()` 返回 `{ from, to, progress, phase: 'hold' | 'morph', index }`；非自动且 `mP ≥ 1` 时返回 `{ from: to, to, progress: 1, phase: 'hold', index: to }`。
- `setShape(i)`：停止自动，从当前显示形态 `index` 形变到 `i`（`mP = 0`；若已在目标则 `mP = 1`）；随后每帧 `advance(dt)` 以 `dt / 1.9` 推进 `mP`。
- `setAuto(on)`：开 → 从当前显示形态重新进入停留段；关 → 停在当前显示形态。
- `freeze(from, to, progress)`：同时 `paused = true`，`auto = false`；`release()` 只清 `paused`。
- `setPaused(true)` 冻结推进但保留当前 `auto/phase`（rAF 照常跑，只是 `advance` 不生效）。
- 手动选形态或关巡演时，`syncUi` 的 `hud-phase` 显示 `定格 · 名` 或 `from→to NN%`；自动时显示 `巡演 · 停留 X s` 或形变百分比。

### 4.3 帧率预算与三档画质（`src/core/quality.ts`）

| 档位 id | 名称 | 粒子数 | dpr 上限 |
| --- | --- | --- | --- |
| `low` | 低 | 16,000 | 1.25 |
| `mid` | 中 | 32,000 | 1.5 |
| `high` | 高 | 60,000 | 2 |

- `FRAME_BUDGET_MS = 22`（≈45 fps 降档阈值），`RECOVER_MS = 14`（≈71 fps 升档阈值），`SLOW_FRAMES = 45`，`FAST_FRAMES = 300`，`COOLDOWN_DOWN_MS = 2000`，`COOLDOWN_UP_MS = 4000`，`EMA_ALPHA = 0.08`。
- `FrameGovernor.step(frameMs)`：`ms = clamp(frameMs, 0, 250)`；`ema += (ms − ema)·0.08`；`cooldown` 递减。`ema > 22` → `slow++`、`fast = 0`；`ema < 14` → `fast++`、`slow = 0`；否则两者归零。`cooldown ≤ 0 && slow ≥ 45 && tier > 0` → 降一档、`cooldown = 2000`、返回 `−1`；`cooldown ≤ 0 && fast ≥ 300 && tier < 2` → 升一档、`cooldown = 4000`、返回 `+1`；否则 `0`。`setTier(t)` 复位 `ema = 16.67`、计数与冷却。
- `step()` 的自动改档只在 `!countOverride && !paused && !reducedMotion` 时生效；自动降档 announce「帧率低于预算，画质已自动降为X档（N 粒子）」，自动升档 announce「帧率余量充足，画质已自动升为X档（N 粒子）」；手动档位（下拉框 / `__loom.setTier`）announce「画质已切换为X档，N 粒子」并清除 `?n=` 覆盖。
- 窄屏（< 760 px）只影响**初始**档位（`mid`）：它仍受同一调速器管理，若连续 300 帧 EMA < 14 ms 且冷却期已过，会自动升到 `high`（60,000 粒子）；参考实测机的无头 Edge（ANGLE / Iris Xe）在 390×844 视口约 86 fps，因此会在启动后约 2.5 s 自动升档。
- `parseCountParam` 见 §1.2；`initialTierIndex(width) = width < 760 ? 1 : 2`。
- 帧率读数：`fpsEma` 以 `dtMs` 做 `α = 0.08` 的 EMA，HUD 每 160 ms 刷新一次，显示 `Math.round(1000 / max(0.01, fpsEma)) + " fps"`。无头 Edge（ANGLE / Intel Iris Xe，1280×900）实测 1280×630 画布约 120 fps。

---

## 5. 视图、交互、无障碍与验收接口

### 5.1 页面结构（桌面 1280×900）

1. 顶部品牌行：渐变 `✦` 徽标 + `h1`「星尘织机 Stardust Loom」+ 选题标识 `code[data-testid=topic-id]`；右侧胶囊标签「Three.js 粒子艺术 · 四形态 GPU 连续形变」。
2. 6 格 HUD（`data-testid`：`hud-shape / hud-phase / hud-count / hud-fps / hud-tier / hud-seed`）。≤1080 px 3 列，≤700 px 2 列。
3. 3D 舞台 `.stage-box#stage`（16/9，max-height 70vh；≤700 px 4/5，76vh）：`canvas#loom-canvas[role=img][tabindex=0]`，底部左侧 4 个形态胶囊 `btn-shape-0..3`（`aria-pressed`，按 `sample().index` 高亮），右侧提示 `拖拽旋转 · 滚轮缩放 · 悬停扰动 · 双击复位`（≤700 px 隐藏）；`#fatal[hidden][role=alert]` 仅 WebGL2 失败时显示。
4. `.controls` 三组：画面（`btn-tour` / `btn-bloom` / `btn-reset`，前两者 `aria-pressed`）、种子（`input#seed-input` + `btn-apply-seed`（主按钮）+ `btn-random-seed`）、画质（`select#tier-select`：low/mid/high）。
5. 页脚：键盘提示（≤700 px 隐藏）+ 原创/许可声明；页面末尾 `#sr-status[role=status][aria-live=polite]` 播报区（视觉隐藏）。

### 5.2 控件三态与对比度

- 默认 / 悬停（`:hover:not(:disabled)` 背景 `--btn-hover`、边框 `--accent`）/ 焦点（`:focus-visible` 3px `--focus`，`outline-offset: 2px`）/ 按下（胶囊 `aria-pressed=true` 填充 `--accent`、字 `--accent-ink`；非胶囊按下态青色边框与文字）/ 禁用（`:disabled` `opacity: .42`、`cursor: not-allowed`）。所有 `.btn` 最小 44×44 px（胶囊桌面 40 px 高，≤700 px 44 px）；输入框与下拉框 `min-height: 44px`。
- 对比度 25 组实算见 `design-tokens.json → contrast`：文本组最低 `ink3 on panelDeep = 5.9`，非文本组最低 `accent on panelDeep = 5.77`，全部 ≥ 下限。
- `.skip-link` 初始 `top: −60px`，`:focus` 时 `top: 12px`；跳转目标 `#loom-canvas`。

### 5.3 键盘

| 键 | 行为 |
| --- | --- |
| `1`–`4` | 切到形态 0–3（`selectShape`，停巡演，形变到目标）；在 `INPUT/TEXTAREA/SELECT` 或 `contentEditable` 内忽略 |
| `Space` | 切换自动巡演；焦点在 `BUTTON` 上时交由原生 click（不双触发）；`preventDefault` 防滚动 |
| `R` / `r` | 复位视角（`orbit.reset()`） |
| `B` / `b` | 切换泛光 |
| `Enter`（种子输入框内） | 应用种子（同 `btn-apply-seed`） |

带 `Ctrl / Meta / Alt` 的组合键一律不拦截。

### 5.4 reduced-motion（`prefers-reduced-motion: reduce`）

- 启动：不启动 rAF（`rafActive = false`），`timeline.auto = false`，`uIdle = 0`、`uTime = 0`；按钮 `btn-tour` 禁用并显示「⟳ 自动巡演：关（降级）」；HUD 帧率格显示「静态渲染」；`html[data-reduced-motion="1"]`；`#sr-status` 播报「已按减少动态效果加载：…静态渲染」。
- 交互：`selectShape` 直接 `timeline.advance(TOUR_MORPH·4)` 到终态（无过渡），`kick()` → `invalidate()` 在微任务内合并渲染一帧；拖拽时 `orbit.snap()` + 重绘；悬停力场直接置 `fieldCur = 0.6` 并重绘一帧；滚轮 `snap()`；泛光 / 种子 / 档位变化同样只在微任务内补一帧。`frames` 只在状态变化时增长。
- 运行期系统偏好切换（`MediaQueryList.change`）：进入 → 停循环、关巡演、清力场与拖拽；恢复 → 重新 `startLoop()`，并播报。
- CSS：`@media (prefers-reduced-motion: reduce)` 把所有过渡/动画时长置 0 s。

### 5.5 降级与错误处理

- 若 `new Stage(...)` 抛错（浏览器不支持 WebGL2 / 上下文创建失败）：`#fatal` 显示原因（`role=alert`，`--danger` on `--danger-bg`），`html[data-ready="nogpu"]`，不暴露 `__loom`。
- 正常启动 `html[data-ready="1"]` 后立即暴露 `window.__loom`。

### 5.6 `window.__loom` 验收接口

| 成员 | 说明 |
| --- | --- |
| `version: "1.0"`、`topicId: "StardustLoom-Particles3D-v1"`、`defaultSeed: 1470287959`、`shapes: ["nebula","galaxy","butterfly","ripple"]`、`probeCount: 32` | 常量 |
| `state()` | 见 §5.7 |
| `setShape(i)` | 同点击形态胶囊（0–3） |
| `setAutoTour(on)` | 同 `toggleTour`，返回当前 `auto` |
| `setPaused(on)` | 设 `timeline.paused`，返回该值 |
| `freeze(from, to, p)` | 冻结形变并暂停；同步 UI 并立刻出图 |
| `release()` | 解除 `paused` |
| `setField(x,y,z,strength)` / `clearField()` | 直接置力场并立刻出图 / 归零 |
| `setBloom(on)` | 返回当前 `bloomOn` |
| `setTier(id)` | `'low' | 'mid' | 'high'`，等价手动选档，返回生效档位 id |
| `setSeed(v: number | string)` | 规则同 `?seed=`，返回新种子整数 |
| `orbit.get()` / `orbit.set({yaw?,pitch?,dist?})` / `orbit.reset()` | 相机状态读写与复位 |
| `probeMorph(i, from, to, progress)` | CPU 参考形变：第 `i` 个粒子从 `from` 到 `to` 在 `progress` 的位置 `[x,y,z]`（不含抖动 / 力场） |
| `probeField(i, from, to, progress, fx, fy, fz, strength)` | 上者再叠加力场 |
| `gpuProbe()` | 用**与主渲染同一份 GLSL** 的探针材质，对当前 uniform（相机 / 形变 / 力场 / 时间）把前 32 个粒子的形变后位置渲染到 `RGBA32F` 渲染目标并回读 → `[[x,y,z]×32]`；无 WebGL 返回 `null`。调用前先 `pushUniforms()`，与 rAF 是否刚跑过无关 |
| `target(i, shape)` / `color(i, shape)` | 第 `i` 个粒子在 `shape` 的目标位置 / 颜色（float32 值转 double） |
| `fingerprint()` | 对 `seed`、`count`、四形态前 64 粒子 pos+col 的 float32 位、`aSeed` 前 64×4 做 FNV-1a → 8 位大写 HEX |
| `stats()` | `{ computeMs, bootMs, firstFrameMs, buildMs, frames, targetsBytes }`（`targetsBytes = count·4·6·4`：四形态 × pos+col × 4 字节） |
| `info()` | `stage.info()`：`{ gpu, glVersion, maxPointSize, width, height, dpr, bloom }` |

### 5.7 `__loom.state()` 字段

`ready, webgl, gpu, seed, seedHex, count, tier, tierName, shape, shapeIndex, from, to, progress, phase, autoTour, paused, reducedMotion, bloom, orbit{yaw,pitch,dist,goalYaw,goalPitch,goalDist,dragging}, field{strength, target, x, y, z, active(strength > 0.01)}, fps, frameMs, frames, rafActive, dpr, width, height, canvasWidth, canvasHeight, stats{computeMs, bootMs, firstFrameMs, buildMs}`。

- `shape` = `SHAPES[index].id`（形变前半程为 `from`，后半程为 `to`）。
- `fps` 在 reduced-motion 下为 0；`frames` 为累计实际 `stage.render()` 次数（含首帧与 `kick()` 补帧）。

### 5.8 DOM 状态镜像

- `html[data-ready="0|1|nogpu"]`、`html[data-shape="nebula|galaxy|butterfly|ripple"]`、`html[data-reduced-motion="0|1"]`、`html[data-bloom="0|1"]`（每 160 ms 与每次动作后同步）。
- `canvas[aria-label]`：「粒子舞台：N 个粒子的X形态，自动巡演中 / 形变中 / 已定格，轨道偏航 Y 弧度」（N 千分位）。
- 种子输入框：`syncUi` 每 160 ms 只在**输入框未聚焦**时把 `seedHex(seed)` 回写到 `input#seed-input`，编辑期间绝不覆盖用户输入；应用 / 随机 / API 改种子后（未聚焦时）立即同步为新 8 位 HEX。
- `#sr-status` 播报文案：就绪、切形态（`已切换到X形态`）、巡演开关、泛光开关、视角复位、种子（`种子已设为 XXXXXXXX，N 个粒子已重建（ms）` / `种子未变（…），粒子未重建` / `种子为空，未更改`）、档位（自动 / 手动）、reduced 切换。

---

## 6. 外包验收点落点与差异声明

| 标书验收点 | 落点 | 自动化证据 |
| --- | --- | --- |
| 60,000 粒子（三档 16k/32k/60k） | `TIERS`、`?n=`、`?tier=` | e2e 01 / 09；unit quality |
| GPU 顶点着色器驱动，四形态「星云→螺旋星系→蝶翼→涟漪」连续形变 | `LOOM_COMMON` + `MAIN_VERT`，`Timeline` | e2e 02（GPU 探针）/ 03（巡演推进）/ 05（形变中景） |
| 鼠标扰动 | 指针投射平面 + 高斯「推离 / 上浮 / 涡旋」力场 | e2e 02（金值）/ 07（真实悬停） |
| 轨道相机 | 拖拽 yaw/pitch、滚轮指数缩放、阻尼、自动旋转、复位 | e2e 06 |
| 固定种子可复现 | `DEFAULT_SEED`、`?seed=`、`fingerprint()` | e2e 08；unit shapes/rng；`golden:verify` |
| 泛光后处理 | `UnrealBloomPass`（0.42 / 0.42 / 0.55）可开关 | e2e 09 |
| 帧率预算 | 三档 + `FrameGovernor` 迟滞调速 | e2e 07（实测 fps）/ 09；unit quality；启动探针 |
| 三轮委托 | `brief/v1.md`（静态粒子星系）→ `v2.md`（形变 / 力场 / 相机 / 泛光 + 变更单）→ `v3.md`（预算 / 种子深链 / reduced-motion / 无障碍 / 接口） | `rubric/` 24 条 |
| 输入素材 | `design-tokens.json`、`rules.md`、`particle-targets.bin`、`particle-golden.json`、`wireframe.svg`、`style-panel.svg` | unit golden（字节数 / sha256 / 结构）；`SHA256SUMS` |
| `npm ci && npm run build && npm test` | `package.json` scripts | evidence `unit.txt`、`size.txt`、`startup.txt` |
| Playwright 截图 / DOM / 帧率断言 | `e2e/stardust.spec.ts`（12 条）+ `evidence/screens/*.png` | evidence `e2e.txt` |
| rubric 24 条附检查命令 | `rubric/rubric.yaml` + `rubric.md` | 每条 `check` 可直接执行 |
| 全部原创，代码 Apache-2.0、文档图形 CC BY 4.0，允许训练改写 | `LICENSE`、`NOTICE`、`SOURCES.md` | 仓库根文件 |

**差异声明（与标书措辞的出入，均以下列口径为准）**

1. **「6 万粒子」指默认高档次**。`low` 与 `mid` 两档为帧率预算降级档（16,000 / 32,000）；`?n=` 允许 16,000–60,000 的偶数自定义。标书写的 60,000 始终是默认启动值与 `high` 档值。

2. **「固定种子可复现」的可复现范围**是 CPU 目标点云、`aSeed` 与 GPU 形变 / 力场结果；**帧率、自动巡演的墙钟相位、指针世界坐标**依赖运行环境与交互，不在逐位复现范围。GPU 端与 CPU 参考的误差：纯形态 < 1e-4，形变中景 < 1e-4，叠加力场 < 1e-3（float32 纹理回读 + 着色器精度；`golden.mjs` 对 CPU 端为 1e-6，`probe.atoms` 因 Float32 存储取 1e-6）。

3. **「帧率预算」是自适应目标，不是硬保证**。`FrameGovernor` 以 EMA 帧时对 22 ms / 14 ms 做迟滞升降档，最小档仍有 16,000 粒子；在无硬件 WebGL2 的环境下（软件光栅）可能持续处于 `low` 档。e2e 的帧率断言只要求无头 Edge（ANGLE / Iris Xe）下 ≥ 30 fps，实测约 120 fps。

4. **鼠标力场只响应 `pointerType === "mouse"` 的悬停 / 移动**；触屏为单指拖拽旋转轨道，不施加力场（无「悬停」语义）。

5. **泛光开关**在参考成品里用旁路 `UnrealBloomPass` 实现（保持 composer 管线不变），不重建材质。

6. **rubric 共 24 条**（视觉 6 · 功能 10 · 定量 8），每条为是 / 否判定并附检查命令；「检查命令」在仓库 `reference/` 目录下执行，标题匹配用字符类或单标题，避免正则转义歧义。

7. **测试口径**：Vitest 单元测试按文件计数（`unit.txt` 的 `Tests N passed`），Playwright 按用例计数（`e2e.txt` 的 `12 passed`）；`golden:verify` 按检查项计数（47 项）。README 的实测表以 evidence 日志为准。

8. **无头环境的 WebGL**：参考实测机（Windows 11 / Intel Iris Xe / ANGLE D3D11）的 Edge 无头模式可用 WebGL2；若在无 GPU 的 CI 上 `data-ready` 为 `nogpu`，e2e 的 WebGL 相关断言会失败，这是环境限制而非实现缺陷——可用带 GPU 的 runner 或 `--use-angle=swiftshader` 启动（后者帧率极低，仅适合功能验证）。
