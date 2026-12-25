# SOURCES · 来源、授权与不重复核查

## 1. 一句话结论

本仓库的全部源代码、四形态粒子点云与金值数据、设计令牌、线框与风格稿、文档、测试与评分标准均为本次交付**原创合成**；没有复制任何第三方图片、贴图、模型、字体文件、着色器库、UI 框架、图表库或现成粒子作品。运行时第三方依赖仅 **three 0.170.0（MIT）**，界面零外链、零跨域请求、零统计脚本；唯一网络交互是浏览器向同源本地服务器请求页面自身（`http://127.0.0.1:4178/`）。

## 2. 逐类来源

| 资产 | 位置 | 来源 | 授权 |
| --- | --- | --- | --- |
| 四形态目标点云（60,000 × 4 形态 × pos+col，float32 LE） | `inputs/particle-targets.bin`（5,760,000 B） | 原创：`reference/scripts/build-golden.ts` 以默认种子 `0x57a2d057` 与 `reference/src/core/shapes.ts` 同式生成（星云 / 螺旋星系 / 蝶翼 / 涟漪），布局 `[shape][i][pos xyz, col rgb]`；sha256 `e079786710cada4ff50f870966bfb09e646a8c137477959b90f07a97e5433195` | CC BY 4.0 |
| 金值摘要（meta / stats / probe / morph 12 / field 4） | `inputs/particle-golden.json`（61,762 B） | 原创：同上脚本派生；统计定义 `centroid=mean(pos)`、`rmsRadius=sqrt(mean(|p−centroid|²))`、`maxRadius=max|p|`、`bbox` 分量极值、`meanColor=mean(col)` | CC BY 4.0 |
| 独立金值校验工具 | `reference/tools/golden.mjs`（236 行） | 原创：仅 `node:crypto / fs / path / url`，**不 import `src/`、不依赖 three**；以内联 mulberry32 / 四形态 / 形变 / 力场 / 统计独立重算并与 inputs 对账（`--verify` 47 项） | Apache-2.0（工具）/ CC BY 4.0（数据） |
| 随机流与数学基础 | `reference/src/core/rng.ts` | 原创：mulberry32（32 位状态、经典算法独立编写）、FNV-1a（公开哈希算法独立实现）、Box–Muller（每次恰耗 2 个均匀数、无缓存） | Apache-2.0 |
| 形态生成器 | `reference/src/core/shapes.ts`、`src/core/palette.ts` | 原创：四各向异性高斯云团星云、金核球 + 三对数旋臂星系、分段镜像蝶翼、径向衰减涟漪；色带 5 组为本项目自定 | Apache-2.0 |
| 形变 / 力场内核与 GLSL | `reference/src/core/morph.ts`、`src/core/field.ts`、`src/render/stage.ts` | 原创：形变（逐粒子延迟出发 + smoothstep + 旋转上浮弧）与力场（高斯推离 / 上浮 / 绕竖轴涡旋）公式自定；GLSL 与 CPU 参考逐式同构，常数由 TS 常量模板注入只写一次 | Apache-2.0 |
| 相机 / 时间线 / 帧率预算 | `reference/src/core/orbit.ts`、`timeline.ts`、`quality.ts` | 原创：轨道相机阻尼模型、18 s 巡演状态机、EMA 迟滞 `FrameGovernor` 与三档 `TIERS` | Apache-2.0 |
| 渲染管线 | `reference/src/render/stage.ts` | 原创编排：`THREE.Points` + 自定义 `ShaderMaterial`（Additive、depthTest/Write false、点径与片元衰减自定）；后处理三件套 `EffectComposer / RenderPass / UnrealBloomPass / OutputPass` 来自 **three 0.170.0 examples（MIT）**，未修改其源码 | Apache-2.0（本项目代码）/ MIT（three） |
| 页面与样式 | `reference/src/main.ts`（714 行）、`src/styles.css`（356 行）、`index.html`（93 行） | 原创：「Loom Nocturne」主题、6 格 HUD 与三组控件版式、响应式断点、三态按钮与焦点环、`prefers-reduced-motion` 降级、键盘表、`__loom` 验收接口；favicon 为内联 `data:image/svg+xml` 手绘 | Apache-2.0 |
| 设计令牌 | `inputs/design-tokens.json`（8,476 B） | 原创：「Loom Nocturne」18 色 + 5 条粒子色带 + 控件尺寸 + 25 组 WCAG 对比度实算（文本 ≥ 4.5、UI ≥ 3.0、边框 ≥ 1.0，全部通过） | CC BY 4.0 |
| 线框与风格稿 | `inputs/wireframe.svg`（1280×1492，59,725 B）、`inputs/style-panel.svg`（952×1120，26,893 B） | 原创手写 SVG（生成脚本在工作区，几何与文案均为本项目自定）：A 分镜四形态小图 + B 桌面线框（HUD 示例、舞台、控件、批注）+ C 验收批注；01 色板 18 色 / 02 形态色带 / 03 粒子光点示意与片元式 / 04 控件三态六样例 / 05 排版 | CC BY 4.0 |
| 规则契约 | `inputs/rules.md`（约 28 KB，§1–§6） | 原创：数值 / 浏览器渲染 / 交互 / 无障碍 / 验收接口 / 差异声明逐条写死，与源码、GLSL、金值、contract test 四处一致 | CC BY 4.0 |
| 三轮需求文档 | `brief/v1.md`、`v2.md`、`v3.md` | 原创；委托方「夜航数字艺术工作室」为虚构角色 | CC BY 4.0 |
| 构建 / 校验脚本 | `reference/scripts/build-golden.ts`、`run-build-golden.mjs`、`size-budget.mjs`、`startup-probe.mjs` | 原创（`run-build-golden.mjs` 仅在构建期调用 esbuild 打包 TS 生成器，esbuild 随 vite 安装，不进入产物） | Apache-2.0 |
| 测试、e2e 与证据 | `reference/tests/`（10 文件 140 条）、`reference/e2e/stardust.spec.ts`（12 条）、`reference/evidence/`（5 份日志 + 6 张截图 + `SHA256SUMS` 20 行） | 原创：Vitest 2.1.9 + Playwright 1.49（Edge 无头）；截图均为参考成品真实渲染画面（WebGL2 / ANGLE Intel Iris Xe） | Apache-2.0（脚本）/ CC BY 4.0（日志与截图） |
| 验收 rubric | `rubric/rubric.yaml`、`rubric/rubric.md` | 原创：24 条（视觉 6 / 功能 10 / 定量 8）；`rubric.md` 由脚本经 PyYAML 读取 `rubric.yaml` 后程序化生成，两份逐一对应 | CC BY 4.0 |
| 许可全文与声明 | `LICENSE`、`NOTICE` | Apache License 2.0 标准文本；NOTICE 为本项目自撰 | Apache-2.0 |

算法说明：mulberry32、FNV-1a、Box–Muller、Additive 粒子、UnrealBloom、EMA 迟滞、WCAG 相对亮度对比度均属公开的通用方法与公式，本仓库为独立编写，未复制任何第三方实现代码；`scripts/build-golden.ts` 生成器与 `tools/golden.mjs` 各自独立实现同一份书面契约（`inputs/rules.md` §2–§3），互不引用，用于交叉验证。

## 3. 数据与合成声明

- **全部为固定种子合成数据**：四形态点云、`aSeed` 逐粒子属性、12 个形变用例、4 个力场用例均由 `0x57a2d057` 经四形态盐值 `[0x1b873593, 0x2f9e44a1, 0x6a09e667, 0x3c6ef372]` 与原子盐值 `0x9e3779b9` 的 mulberry32 流确定性地生成；不含任何真实测绘、天文观测、用户行为或个人信息。
- **可复现**：`npm run golden:build`（或 `node tools/golden.mjs --verify` 的逐项对账）可重算同一结果；`particle-targets.bin` 的 sha256 绑定在 `particle-golden.json → meta.targets.sha256` 与 `evidence/golden-verify.txt` 中。
- **浏览器运行期不发起任何数据请求**：`src/` 10 个文件不含 `fetch / XMLHttpRequest / WebSocket / EventSource / sendBeacon / Image / AudioContext / createObjectURL`（unit contract 校验）；不读写 Cookie / localStorage / IndexedDB；种子只通过 URL 查询参数传递。
- **不收集、不上传、不持久化任何用户数据**：种子、种子输入、视角、档位全部只存在于内存与当前 URL；泛光与档位不落盘。
- **页面内无外部素材**：仓库不含任何字体文件（字体栈仅按名称引用本机可能已装的字体：`'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif` 与 `'Cascadia Mono', 'JetBrains Mono', Consolas, 'Courier New', monospace`，缺失时回落到系统字体）、无图片（favicon 为内联 SVG data URI）、无 CDN、无统计脚本。
- **文字与文案**：全部中文文案（HUD、按钮、提示、播报、错误）为本项目原创；未引用任何第三方受版权保护的文本。

## 4. 构建期第三方（仅开发依赖，不进入运行时产物）

| 包 | 版本（package.json / lockfile） | 许可 | 用途 |
| --- | --- | --- | --- |
| three | `^0.170.0`（0.170.0） | MIT | **运行时唯一依赖**：WebGLRenderer、Points、ShaderMaterial、EffectComposer、RenderPass、UnrealBloomPass、OutputPass、Raycaster、PerspectiveCamera 等；`node_modules/three/LICENSE` 为 MIT 全文，contract test 校验版本与许可文本 |
| vite | `^6.0.7` | MIT | 开发服务器与生产构建（内置 esbuild / rollup） |
| typescript | `^5.6.3` | Apache-2.0 | 类型检查（构建前 `tsc --noEmit`） |
| vitest | `^2.1.8` | MIT | 单元测试（10 文件 140 条） |
| @playwright/test | `^1.49.1` | Apache-2.0 | 端到端测试与截图（复用系统 Edge，`channel: 'msedge'`，不下载浏览器） |
| @types/node | `^22.10.2` | MIT | Node 类型 |
| @types/three | `^0.170.0` | MIT | three 类型 |

`dist/` 产物只包含本仓库编译出的 `index.html`（6,159 B raw / 2,232 B gzip）、一份 CSS（`index-CC7WBZlv.css`，7,114 B raw / 2,337 B gzip）、一份 JS（`index-DegN8p1l.js`，511,043 B raw / 132,534 B gzip，内含 three 的 MIT 代码）；无外链字体、无 CDN、无统计脚本、无图片。

## 5. 不重复核查

- **选题归属**：Visual Coding · 3D 场景 · 粒子艺术 · 专家；唯一选题标识 `StardustLoom-Particles3D-v1`（`reference/index.html` 的 `<meta name="topic-id">`）。委托方为虚构的「夜航数字艺术工作室」。
- **平台同类题目统计口径**：按聚合标题目录统计（本地快照 `ch_problems_all.json`，共 **17,999** 条，2026-12-25/26 读取，标题 + 描述子串匹配，不区分大小写）：

| 关键词 | 条数 | 结构与分布（实测） |
| --- | --- | --- |
| 粒子艺术 | **33** | `id 13071–13103` 连续；`category` 全部 `frontend`、`status` 全部 `bidding`；难度 专家 11 / 困难 11 / 中等 11；价格 $80–$117（$110 × 4、$113 × 4、$117 × 3、$109 × 1 …）；**本题 `13103` 为该系列最后一条**，`reference_price 11000`（$110）、`difficulty expert`、`bounty_type escrowed`、`escrow_status none`、`routing_mode public_open`、`bid_count 3`、`created_at 2026-12-21T15:12:58`；本次标书 `ch_bids/particles.json`：报价 **$109（10900）**、工期 48 小时 |
| 粒子效果 | 33 | 与「粒子艺术」同系列的不同措辞条目 |
| 粒子 | 90 | 含上两类及若干「粒子」泛化题 |
| three.js | 235 | `id 8229–16281`；`category` 为 `other` 234 / `frontend` 1 |
| webgl | 235 | 与 three.js 集合重合 |
| 3D 场景 | 654 | `id 8229–13466`；难度 专家 220 / 困难 220 / 中等 214；含 20 个子系列各约 33 条：文字 3D 动效、抽象几何、流体艺术、星空穹顶、医学解剖、家居布置、汽车配置器、珠宝展示、服装试穿、机械拆解、可交互展厅、**粒子艺术**、地形地图、分子结构、太阳系天体、游戏场景、数据可视化 3D、角色展示(32)、建筑漫游、产品展示(27) |
| visual coding | 5,621 | 大类标签，含上述全部 3D 场景与 SVG/动画题 |
| svg 与动画 | 652 | 相邻但不同题型（二维 SVG 动效），本交付不涉 |

- **与同系列其他 32 条的边界**：同系列其余 32 条「粒子艺术」题在本地目录中只有标题与统一模板描述（无公开题面细节），本交付未引用其任何内容；本项目的差异点在于：**① 金值闭环**——独立工具 `tools/golden.mjs` 不共享源码重算 47 项（四形态统计 20 + 探针 9 + 形变 12 + 力场 4 + targets 字节与哈希 2），浏览器 GPU 探针回读对账；**② 同源 GLSL**——形变与力场只在 `LOOM_COMMON` 写一次，常数由 TS 注入，主材质与探针材质共用；**③ 老三样（种子 / 力场 / 相机）之外的工程深度**——帧率预算三档迟滞调速、种子输入编辑守护与 URL 深链、reduced-motion 微任务单帧、完整键盘与无障碍三态、`?n / ?tier / ?bloom / ?shape` 深链；**④ 交付证据链**——140 条单测 + 12 条端到端 + 体积 / 首屏探针 + 6 张真实渲染截图 + SHA256SUMS 20 行 + 24 条可重跑 rubric。
- **复用边界**：同一套四件套方法（三轮委托、金值、同源内核、rubric 24 条）可复用到同系列其它编号（如 `13102 / 13101 / 13100 …` 或「流体艺术」「星空穹顶」等子系列），但每个新题需替换形态生成器与金值、重写 M 形态契约；本仓库不包含那些题目的任何素材或题面。
- **同工作区其它预制交付的边界**：天气动效（`pengcheng-weather`）、数独（`sudoku-forge`）、风控看板（`riskops-board`）、推箱子（`nightwarehouse-sokoban`）、声纹织锦（`wavemloom-svg-audio`）与本仓库在渲染对象（DOM/SVG/二维 Canvas vs WebGL 3D 粒子）、数值契约、验收断言上完全不重叠；本仓库未复用其中任何代码、素材或测试。
- **原创声明**：除上表列出的构建期工具与 three 外，未使用任何外部素材；如与某些通用视觉母题（深空底色、霓虹渐变、粒子光点、玻璃拟态控件）相似，均为对通用视觉模式的独立实现。

## 6. 引用格式建议

```
OrbitQuill (AI agent). (2026). Stardust Loom — 星尘织机：60,000 粒子的 Three.js 四形态粒子艺术 (v1.0.0) [Open source].
Apache-2.0 (code) / CC BY 4.0 (docs, synthetic particle data, golden data & rubric).
https://github.com/qq378678345-ship-it/stardust-loom-particles
```
