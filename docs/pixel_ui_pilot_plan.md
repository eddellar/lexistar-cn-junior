# 《词灵星穹 · LexiStar CN Junior》像素风界面升级方案与 Pilot Gate 试画报告（Phase 1）

> **阶段边界声明**：本文档为 Phase 1 方案设计与 Pilot Gate 验收文档。本阶段**不修改任何现有正式业务代码（`src/`、`index.html`、`scripts/`、`public/` 等均保持零改动）**，不扩画其余 8 块多米诺瓦片，不执行 `git push` 或线上部署。所有试画产物仅输出至 `./pixel_pilot/`，生图通道严格限定为 **Antigravity 内置 `image-generator`（Nano Banana）**（零付费外部 API）。

---

## 1. 现状全面摸底（Codebase & Asset Audit）

### 1.1 技术栈与运行形态
- **前端工程**：原生 TypeScript + Vite 6（`package.json` 仅依赖 `ts-fsrs@^5.2.3`，零重型 UI 框架，`base: './'`，`assetsInlineLimit: 0`）。
- **双端分发**：
  1. 线上静态站点：`https://lexistar.edde.top`（Cloudflare Workers Static Assets，`scripts/build-portable.mjs:80-109` 生成 `release/cf-web/_headers`，其中 `/assets/*` 已配置 `Cache-Control: public, max-age=31536000, immutable`）。
  2. Windows 绿色离线便携包：`scripts/build-portable.mjs` 将 `dist/` 打包至 `release/LexiStar-CN-Junior-Portable/app/`，由 `portable/app-server.ps1`（.NET `HttpListener` 本地服务）托管，存档落盘至 `userdata/save.json`（含 `save.bak.json` 自动备份）。
  - **关键确认**：`portable/app-server.ps1`（`L77–L93`）已原生注册 `.json = application/json; charset=utf-8`（L82）、`.png = image/png`（L88）、`.webp = image/webp`（L89），新增本地量化无损 `.webp` 资产无需修改便携版服务器脚本，且全程零外链 CDN。
  - **缓存避坑确认（经只读复核核实）**：`public/` 下静态资产由 Vite 原样拷贝、不带内容哈希，而 `_headers` 对 `/assets/*` 赋予 1 年 `immutable`。因此所有新增像素资产**必须采用版本化文件名**（如 `sanctuary_base_v1.webp`、`pyrofox_lv1_se_v1.webp`），避免 Phase 2/3 美术迭代时被浏览器长缓存锁死旧图。

### 1.2 DOM 挂载骨架与 7 大前端视图盘点
`index.html` 根骨架极简清晰：
- `#edde-auth-bar`（由 `src/main.ts:108-112` 动态插入 `#app` 之前。**现网边界缺陷**：`src/styles.css:1226` 声明 `.edde-auth-bar { display: flex }` 覆盖了 UA 的 `[hidden]{display:none}`，导致便携模式下虽设 `hidden = true` 仍占 8px 空容器；且现网 `@media print` 未隐藏 `#edde-auth-bar`，网页端打印 A4 卷时会印出顶部认证条——Phase 2 将把 `.edde-auth-bar[hidden]{display:none!important}` 与打印隐藏一并列为独立修复项。）
- `#app`（`role="application"`，当前无 `position`/`z-index`，所有视图通过 `root.innerHTML = ...` 整块重绘切换）
- `#fx-canvas`（`position: fixed; inset: 0; pointer-events: none; z-index: 90;`，粒子爆发与进化星雨）
- `#print-root`（`display: none;`，现网 `src/styles.css:1187-1192` 的 `@media print` 仅隐藏 `#app, #fx-canvas`）

| 视图模块 | 文件路径 | 核心职责与视觉特征 | 升级策略定位 |
| :--- | :--- | :--- | :--- |
| **引导与定星摸底** | `src/ui/onboarding.ts` | 3 初始词灵选择卡片 + 摸底测验（含虚拟干扰词与跳过统计）；`.onboard-hero h1/.lead` 为裸排浅色文字 | 选宠页呈现星穹精灵岛与像素灵宠，同时给 `.onboard-hero` 补柔和半透衬底保证明快天穹下文字 AA+ 对比度；摸底页静默压暗 |
| **星穹主页（Hub）** | `src/ui/star-map-hub.ts` | 顶部导航 + 当前伙伴卡片 + 3 快捷入口 + 4 星域 12 道馆卡片 | **像素风核心主舞台**：「星穹精灵岛」明亮等距沙盘 + 星环广场巡游灵宠 + Mode C 成长解锁装饰；下方 4 星域 12 道馆保持暖深半透高对比衬底，并在顶栏提供经典模式/省电静帧切换 |
| **道馆词能对决** | `src/ui/battle-arena.ts` + `src/ui/remediation.ts` | 8 类题型 + 无倒计时错题双语与强制瞬时遮罩拼写补救 + 通关/进化仪式；`.battle-shell`/`.outcome-shell` 自带不透明全屏星域底图（`battle-arena.ts:122,388`） | **核心学习区零干扰**：保留原有高对比星域底图遮罩（自然覆盖像素舞台并暂停后台 rAF 省电），仅在精灵头像/进化仪式槽位支持像素形态展示；`remediation.ts` **100% 冻结** |
| **词灵净化中心** | `src/ui/review-center.ts` | 5 合 1 独立复习（翻牌、全拼听写、专项刷题、磨耳朵连播、词库检索） | **核心学习区零干扰**：`pixel-stage-scrim` 柔和深色压暗静默（`rgba(11, 20, 41, 0.80)`）并暂停巡游，确保所有题卡与 `.muted-note` 高对比清晰 |
| **星穹图鉴与秘籍** | `src/ui/codex-modal.ts` | 12 形态词灵墙 + 80 不规则动词三态发声表 + 18 荣誉徽章 | `pixel-stage-scrim` 静态低饱和衬底；词灵墙像素模式下展示像素形态（经典模式回退原图），动词表与徽章墙维持清爽表格 |
| **家长进度看板** | `src/ui/parent-dashboard.ts` | 4 项 KPI + 14 天打卡热力格 + 年级掌握条 + 顽固错词 Top30 + LXS1/JSON 备份 + A4 打印触发 | **数据可读性优先**：静态压暗衬底 + 不透明数据卡，并在工具区提供一键切换经典界面/静态省电模式入口 |
| **A4 纸质默写单** | `src/ui/print-sheet.ts` | 写入 `#print-root` 并调用 `window.print()`，生成双栏学生卷 + 家长答案页 | **打印样式绝对隔离（Phase 2 必修项 + QA 断言）**：`@media print` 扩展为隐藏 `#pixel-stage, #edde-auth-bar, #app, #fx-canvas`，确保白底黑字零废墨 |

### 1.3 精灵进化体系与现有美术资产盘点
根据 `src/game/world.ts` 与 `src/config.ts`，当前拥有 **3 大初始词灵 × 4 进化阶段 = 12 形态**（有效词力阈值 `0 / 350 / 950 / 1650` 或星域 Boss 通关触发）：

| 词灵 ID | 名称与属性 | Lv.1 萌芽态（小学衔接） | Lv.2 进阶态（初一） | Lv.3 觉醒态（初二） | Lv.4 传说态（中考） | 现有文件体量 |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| `pyrofox` | **炎曜狐**（火系·星焰） | 萌火狐 | 星焰狐 | 曜灵天狐 | 穹煌九尾神狐 | `pet-fire-1..4.webp` (282.4 KB) |
| `aquawhale` | **澜灵鲸**（水系·沧澜） | 泡泡小鲸 | 晶澜海豚鲸 | 星月沧澜鲸 | 银河星海巨鲸 | `pet-water-1..4.webp` (208.8 KB) |
| `verdantstag` | **翠叶鹿**（草系·翠灵） | 嫩芽小鹿 | 翠藤灵鹿 | 晶林星角鹿 | 世界树穹灵神鹿 | `pet-leaf-1..4.webp` (93.4 KB) |
| Boss & 背景 | 迷雾 Boss + 4 星域底图 | `pet-mist-boss.webp` (44.0 KB) | `bg-realm-bridge/g7/g8/g9.webp` (633.2 KB) | — | — | **总计 1,261.8 KB** |

**现有视觉痛点**：
1. **画风断层**：`pet-leaf-1..4.webp` 为 `scripts/process-art.mjs` 由 SVG 渲染的赛璐璐风，与 `pet-fire`/`pet-water` 的 AI 厚涂立绘风割裂；
2. **成长陪伴感弱**：深蓝玻璃静态卡片缺乏“背词攒星 → 灵宠漫步、星岛一点点长出建筑与草木”的可视化正反馈；
3. **整块重绘闪烁**：视图切换重写 `#app.innerHTML`，像素舞台必须挂载在 `#app` 之外以实现零重建、零闪烁。

---

## 2. 「星穹精灵岛 / Astral Spirit Sanctuary」整体升级架构

### 2.1 美术总纲与精确 9 宫格重叠瓦片策略
- **场景世界观**：面向小学六年级→初中生的明亮晴空草甸浮空岛「星穹精灵岛」，`640×360` 逻辑画布，精确 `30.0°` 仰角 / `45.0°` 方位角 `2:1` 等距正交投影（`1 / sin 30° = 2.000000`，`24.0 ortho-px/m`）。
- **9 宫格重叠瓦片坐标（无越界裁切）**：
  - 采用 `nb3-pixel-scene-craft` V6.2 `domino_v52.py` 标准**重叠**网格（`TILE_W = 256`, `TILE_H = 144`）：
    - 水平起点 `xs = [0, 192, 384]`（相邻水平重叠 `64px`，`384 + 256 = 640` 严丝合缝，**零越界裁切**）；
    - 垂直起点 `ys = [0, 108, 216]`（相邻垂直重叠 `36px`，`216 + 144 = 360` 严丝合缝，**零越界裁切**）；
    - 中心种子瓦片 **`C0` = `(192, 108)`**，螺旋向外依次顺序生成 `T1 → T8`，最终由 `domino_v52.py restitch --margin 12` 做动态规划最小能量拼缝融合。
- **核心几何布局**：
  - **中央 `C0` 焦点区**：明亮通透的**冷灰石板星环广场**（中性冷灰石灰岩 `RGB ≈ [178,175,170]`，严格约束 `R - B <= 18`），中央镶嵌发光青星纹「星辉进化石台」，北/西侧低矮石灰岩矮墙、黄铜柱顶与 3 级石阶、木长椅、低矮陶土花盆，右下角预留 **Route A 空心石圈棕土树坑（`canopy_px == 0`）**。
  - **外围 8 瓦片扩展区（Phase 2A 扩画）**：浮空岩崖底座、3 座漂浮小草屿、西侧木质地台（藏书小屋槽位）、东侧圆形高台（望远镜观测台槽位）、东南浅青晶泉水池、西北石灯柱基座与 4 处 Route A 空树坑。
- **统一笔触铁律（彻底杜绝纯黑贴纸感）**：
  - 全场景与全精灵共享 `storybook-ink` **1px 暖深紫褐外描边 `#241d22`**（强制断言 `pure_black (#000000) == 0`）；
  - 高光白微暖化至 `#fff8ee`（严禁刺眼 `#ffffff`）；
  - 统一左上→右下定向日光，精灵脚底绘制 **Multiply 暖深紫褐接地椭圆阴影**（`#241d22` 阶梯像素双环投影，右下偏移 `(+2px, +1px)` 匹配日光方向）。

### 2.2 持久像素舞台分层挂载、层叠保障与经典回退
```html
<body>
  <div id="pixel-stage" aria-hidden="true">         <!-- position: fixed; inset: 0; pointer-events: none; z-index: 0 -->
    <div class="pixel-stage-viewport">              <!-- 多端整数缩放 / 窄屏 1x 中央裁切容器 -->
      <canvas id="pixel-scene-canvas" width="640" height="360"></canvas>
      <!-- 分层绘制: Frozen Base (640x360) -> Mode C 解锁装饰 -> Multiply 接地影 -> 1:1 灵宠 -> 2.5D 树冠 -->
    </div>
    <div class="pixel-stage-scrim"></div>           <!-- Review/Codex/Parent/Diagnostic 柔和压暗遮罩 -->
  </div>
  <div id="edde-auth-bar">...</div>                 <!-- Phase 2 显式补 position: relative; z-index: 20 -->
  <div id="app">...</div>                           <!-- Phase 2 显式补 position: relative; z-index: 10 -->
  <canvas id="fx-canvas"></canvas>                  <!-- position: fixed; z-index: 90 -->
  <div id="print-root" class="print-root"></div>    <!-- @media print 唯一可见根 -->
</body>
```
- **显式层叠修复**：由于现网 `#app` 与 `#edde-auth-bar` 无定位属性，Phase 2 必须为两者补全 `position: relative; z-index: 10` / `20`，避免 `position: fixed; z-index: 0` 的 `#pixel-stage` 压盖页面正文。
- **`?ui=classic` 一键回退与零像素资产加载门禁**：
  - 优先级：`URL ?ui=classic|pixel`（写入 `localStorage['lexistar_ui_mode']`）> `localStorage` > 默认 `pixel`。
  - `classic` 模式下：`pixel-theme.css` 不包含任何 `url('/assets/pixel/...')` 引用，所有像素图均由 `src/pixel/pixel-stage.ts` 仅在 `pixel` 模式下通过 JS `Image()` 动态加载——确保 `classic` 模式下网络请求集合与现网基线 100% 一致（零像素资产请求）。
  - **运行时热切换卸载协议（`pixel → classic`）**：立即 `cancelAnimationFrame`、解绑 `resize`/`matchMedia` 监听、清空 Canvas 并释放解码位图引用、`#pixel-stage` 设 `hidden` + `display: none`。

### 2.3 像素精灵进化映射方案（3 系 × 4 阶）
基于 `nb3-pixel-character-craft` V3 体系（只读技能位于 `C:\Users\eddellar\.gemini\config\skills\nb3-pixel-character-craft`，产出物按版本化文件名拷贝入 `public/assets/pixel/`）：

| 词灵系列 | 骨架与动画通道 | Phase 1 Pilot 实测 | Phase 2 完整落地策略 |
| :--- | :--- | :--- | :--- |
| **炎曜狐 `pyrofox`** | V3 `quad_iso8`（`quad_pet_64` / `fox_spirit` 预设，`64×64` 格，8 帧步态） | **Lv.1 萌火狐 SE 8 帧完成**（`4.0 KB`、`0%` 紫边、`0` 纯黑、`0` 脚色闪烁） | 补齐 Lv.1 `NE` 方向（代码水平镜像得 `SW`/`NW`，构成 4 对角等距巡游），并扩展 Lv.2–Lv.4 全 4 阶 |
| **翠叶鹿 `verdantstag`** | V3 `quad_iso8`（`build_quad_mannequins.py` 自定义长腿鹿形参数化骨架） | 方案定型 | 借像素化**根治现网 SVG 赛璐璐画风断层**，统一 `#241d22` 描边，覆盖 Lv.1–Lv.4 |
| **澜灵鲸 `aquawhale`** | `64×64` 定制浮游星鲸（4–8 帧舒缓浮游 + 尾鳍摆动，`#241d22` 描边 + 地面投影） | 方案定型 | 无腿浮游生物不强套四足骨架，定制浮游条带 + 镜像，实现优雅环岛巡游 |

### 2.4 Mode C 成长解锁装饰规划（零改动 `SaveData` Schema）
所有岛屿装饰直接**只读映射现有 `SaveData` 字段**（`cards`、`gyms`、`companion`、`profile.unlockedBadges`），完全不修改存档结构或破坏云同步/便携版 `save.json`：

| 槽位 ID | 岛上方位 | Mode C 独立装饰件（二值透明 `alpha ∈ {0,255}`） | 只读解锁条件（基于现有存档） |
| :--- | :--- | :--- | :--- |
| `slot_base` | 中央 `C0` | 冷灰石板星环广场 + 星辉进化石台 + 空石圈树坑 | 初始自带 |
| `slot_tree_ne` | 东北树坑 | 1:1 手绘 2.5D「星光青翠树丛」（`#19321f` 描边） | 已学词数 `>= 50` 或首场道馆胜利 |
| `slot_lantern_nw` | 西北石阶旁 | 温暖黄铜「星火词灵石灯笼」 | 通关星域一（`gym-01` & `gym-02` Boss） |
| `slot_bookshelf_w` | 西侧木台 | 木质「词灵藏书小屋 / 露天书架亭」 | 词灵进化至 `Lv.2`（有效词力 `>= 350`） |
| `slot_spring_se` | 东南晶泉 | 「净露星辉花圃与水光」 | `mistPurifiedTotal >= 10` |
| `slot_telescope_e` | 东侧高台 | 黄铜「星穹望远镜观测台」 | 词灵进化至 `Lv.3`（有效词力 `>= 950`） |
| `slot_halo_center` | 中央星环台 | 「苍穹黄金浮空星环」（传说加冕） | 通关 `gym-12` 终极殿或 `Lv.4` |

### 2.5 多端缩放（对齐现有 900/640 断点）、防发糊与降级规范
- **像素锐利锁死**：`image-rendering: crisp-edges; image-rendering: pixelated;`，Canvas 强制 `ctx.imageSmoothingEnabled = false`。
- **与 `src/styles.css` 断点完全对齐（杜绝 900–959px 中间态错配）**：
  - **桌面宽屏（`> 900px`）**：`2×` 整数倍率（`1280×720`）居中展示完整/近完整星穹精灵岛（`>= 1920px` 可选 `3×` 整数倍）。
  - **平板端（`641px–900px`）**：`2×` 整数倍率居中裁切（聚焦中央星环广场与两侧核心槽位，`overflow: hidden`），不做小数倍率缩放。
  - **窄屏移动端（`<= 640px`，含 `390×844`）**：**严格 `1×` 原生像素（`640×360`）中央裁切**（聚焦中央星环广场与灵宠，`transform: none`），容器 `overflow: hidden; width: 100%; max-width: 100vw;`，**绝不做 `0.61×` 缩小发糊**；QA 通过元素级包围盒断言（`viewport` 中心对齐且不越出视口边界）校验裁切质量，而非仅依赖 `scrollWidth`。
- **`prefers-reduced-motion: reduce` 静态降级**：
  - JS 监听 `matchMedia('(prefers-reduced-motion: reduce)')` 并结合 CSS `@media (prefers-reduced-motion: reduce)` 兜底：停掉 `rAF` 与呼吸动画，仅绘制 1 帧清晰静态画面（灵宠定格在四足稳立 `SE` 帧 `f5`），同步在 Hub/家长看板提供手动“静态省电”开关。

### 2.6 量化后无损 WebP 资产体积预算（实测锚点支撑）
采用 Pillow `quantize(colors=128/64, dither=Image.Dither.NONE)` 量化后以无损 WebP（`lossless=True, method=6`）编码，全部存放于 `public/assets/pixel/` 并带版本号命名（`*_v1.webp`）：

| 资产类别 | 规格与编码策略 | 状态 | 实测 / 预估体积 | 说明 |
| :--- | :--- | :---: | :---: | :--- |
| Pilot `C0` 中心瓦片 | `256×144` · 128 色量化后无损 WebP | **实测** | **20.7 KB** (`21,186 B`) | 全岛纹理最密集的中央广场+石阶+花盆+水池边 |
| Pilot `pyrofox` Lv.1 8 帧 | `512×64` · 64 色量化后无损 WebP（RGBA） | **实测** | **4.0 KB** (`4,096 B`) | 实测仅 `0.5 KB/帧`，远低于此前 1–2 KB/帧保守预估！ |
| 完整主底图（`sanctuary_base_v1.webp`） | `640×360` · 128 色量化后无损 WebP | 推算 | **52–70 KB** | 按 `C0` 20.7 KB × 2.5–3.4 倍（外圈含大片平滑晴空与草甸，灰盒 640×360 128 色仅 5.3 KB） |
| 全 3 系 × 4 阶像素精灵表 | 12 形态 × 2 正向条带（`SE`+`NE`，镜像得 4 向） | 推算 | **~96 KB** | 按实测 `4.0 KB/条带 × 24` 线性推算 |
| Mode C 装饰件（6 槽位） | 紧凑裁剪 RGBA · 64 色量化后无损 WebP | 推算 | **30–48 KB** | 每件平均 `5–8 KB` |
| 清单配置（`pixel-manifest.json`） | 锚点坐标、版本映射与解锁条件 | 估算 | **~2 KB** | 零硬编码坐标 |
| **新增像素资产总增量** | **全本地自包含，版本化命名，零外链 CDN** | **综合预估** | **180–216 KB** | **稳稳低于 `<= 250 KB` 上限（余量 34–70 KB）** |

- **超预算降级顺序（写死门禁，防止 Phase 2 膨胀）**：若打包校验 `public/assets/pixel/` 总增量超过 `250 KB`，按以下顺序自动收口：① 装饰件降至 48 色或裁剪透明留白 → ② Lv.2–Lv.4 非主力方向从 8 帧缩至 4 帧循环（保留 Lv.1 全 8 帧） → ③ 精灵表从 64 色降至 48 色。

### 2.7 严格零侵入冻结白名单 & Phase 2 诚实触达清单
- **绝对冻结白名单（严禁修改逻辑、数据与契约）**：
  - `src/engine/fsrs.ts`、`src/engine/audio.ts`、`src/engine/diagnostic.ts`、`src/engine/distractor.ts`、`src/engine/quarantine.ts`、`src/engine/spelling-diff.ts`、`src/engine/storage.ts`、`src/engine/edde-auth-sdk.ts`
  - `src/game/battle-controller.ts`、`src/game/prompts.ts`、`src/game/review-controller.ts`
  - `src/ui/remediation.ts`、`src/ui/print-sheet.ts`
  - `public/data/*`、`public/assets/audio/*`、`portable/app-server.ps1`、`portable/Start-LexiStar.bat`、`SaveData` 持久化字段结构
- **Phase 2 预计触达文件（诚实清单）**：
  - 新增：`src/pixel/pixel-stage.ts`、`src/pixel/pixel-theme.css`、`public/assets/pixel/*_v1.webp`、`public/assets/pixel/pixel-manifest.json`
  - 小幅增量挂载：`index.html`（加入 `#pixel-stage`）、`src/main.ts`（UI 模式初始化、视图状态同步 `dataset.pixelView`、运行时热切卸载）、`src/styles.css`（`#app`/`#edde-auth-bar` 层级定位、`.edde-auth-bar[hidden]` 与 `@media print` 隐藏修复、`.onboard-hero` 可读衬底、`prefers-reduced-motion` 兜底）、`src/ui/star-map-hub.ts` & `src/ui/parent-dashboard.ts`（顶栏/看板一键切换经典界面与静态省电按钮，及像素形态显示适配）、`scripts/qa-playtest.mjs`（新增 `?ui=classic` / 默认 `pixel` 双模式、网络基线、print-media 与元素级裁切断言）。

---

## 3. 方案只读复核记录（Agent-Cast · zcode）

已通过 `agent-cast`（只读 `check` 场景，成员 `zcode`，会话 `zcode:sess_22242304-1b29-40d6-9a70-2b6fe665ef0e`）对本方案与仓库全量代码做独立红队核查，逐条回代码验证后**全部吸收关键真问题**：

| 序号 | zcode 复核发现（已回代码核实） | 风险级别 | 采纳与修订落点 |
| :---: | :--- | :---: | :--- |
| 1 | 现网 `src/styles.css:1187-1192` `@media print` 未隐藏 `#edde-auth-bar`，且 `:1226` `display:flex` 覆盖 `[hidden]` | **高** | 修订 §1.2 现状描述，并将打印隐藏与 `[hidden]` 修复列为 Phase 2 独立必修项 + print-media QA 断言 |
| 2 | `scripts/build-portable.mjs:89-90` 已对 `/assets/*` 设 1 年 `immutable`，`public/` 固定文件名迭代会被浏览器锁死旧图 | **高** | 删除冗余 `_headers` 补加条款，在 §1.1/§2.6 确立版本化命名规范（`*_v1.webp`） |
| 3 | `scripts/qa-playtest.mjs` 现无 `?ui=` 切换与 pixel 专项断言，且 `fixed` 舞台不进 `scrollWidth` | **高** | 在 §2.5/§2.7/§5 明确扩展 `qa-playtest.mjs` 支持双模式、经典零像素请求基线、print-media 与元素级视口裁切校验 |
| 4 | `#app`/`#edde-auth-bar` 现无 `position`/`z-index`，`fixed z-index:0` 舞台会视觉覆盖正文 | **中** | 在 §2.2/§2.7 明确补 `position: relative; z-index: 10/20` |
| 5 | 战斗页自带不透明 `realm.backdrop`；`onboarding` 标题为无衬底浅色裸字；断点 960/1280 与现网 900/640 冲突 | **中** | §1.2 改写战斗页层叠说明，给 `.onboard-hero` 补可读衬底，§2.5 舞台断点严格对齐 900/640 |
| 6 | 2C 触达清单漏列 `star-map-hub.ts` / `parent-dashboard.ts` / `qa-playtest.mjs`；3×3 瓦片坐标与“量化后无损 WebP”表述需严谨 | **中/低** | §2.1 写明 `xs=[0,192,384]`/`ys=[0,108,216]` 重叠拼合（零越界裁切），§2.6 填入真实 WebP 实测锚点并写死超预算降级顺序，§2.7 补全诚实触达清单 |

---

## 4. Pilot Gate 试画验收（`C0` 中心瓦片 + 1 只核心像素精灵）

### 4.1 4 张验收图完整绝对路径
1. **3D 等距正交灰盒（`640×360`）**：
   `C:\Users\eddellar\orca\workspaces\lexistar-cn-junior\porcupinefish\pixel_pilot\01_greybox_640x360.png`
2. **`C0` 中心瓦片 300% 验收图（`256×144` → `768×432`）**：
   `C:\Users\eddellar\orca\workspaces\lexistar-cn-junior\porcupinefish\pixel_pilot\02_c0_preview_300pct.png`
3. **核心像素精灵「萌火狐 `pyrofox` Lv.1」SE 8 帧 300% 透明验收图（`256×128` 2×4 → `768×384`）**：
   `C:\Users\eddellar\orca\workspaces\lexistar-cn-junior\porcupinefish\pixel_pilot\03_spirit_preview_300pct.png`
4. **1:1 精灵叠加 `C0` 星环广场（Multiply 暖深接地影）300% 风格融合对照图（`768×432`）**：
   `C:\Users\eddellar\orca\workspaces\lexistar-cn-junior\porcupinefish\pixel_pilot\04_spirit_on_c0_300pct.png`

### 4.2 量化质检指标汇总

#### A. 3D 灰盒预审门禁（`01_greybox_640x360.png`）
| 指标 | 实测值 | 门禁要求 | 判定 |
| :--- | :---: | :---: | :---: |
| 等距比例（X / Z 轴） | `2.000000` / `2.000000` | 精确 `2.0`（`30.0°` 仰角 / `45.0°` 方位角） | **PASS** |
| 正交轴误差 `ortho_axis_error_px` | `0.0 px` | `< 0.001 px` | **PASS** |
| 3D 包围盒碰撞 `bbox_collisions` | `0`（已修复 5 处初始接缝重叠） | `0` | **PASS** |
| Route A 空树坑 `canopy_px` | `0`（4 处空石圈棕土树坑） | `0` | **PASS** |
| 广场中性石面 `c0_stone_mean_rb` | `-6.63` | `<= 18.0` | **PASS** |

#### B. `C0` 中心瓦片（Antigravity 内置生图 `1344×756` → `--extract median --max-shift 3`）
| 指标 | 实测值 | 门禁要求 | 判定 |
| :--- | :---: | :---: | :---: |
| 几何对齐偏移 `shift` | **`(+0, +0) px`** | `(+0, +0) px`（`--max-shift 3`） | **PASS** |
| 重叠误差 `overlap_MAE` | `0.00`（首块种子瓦片） | `< 12.0` | **PASS** |
| 纯黑像素 `pure_black (#000000)` | **`0 px`** | `0` | **PASS** |
| JPEG 相位内方差 `phase_MAD` | `3.94`（原始 1344×756 JPEG 含块效应，经 `3×3` 核心中值 `--extract median` 滤除振铃后成图锐利无糊边） | 经 median 滤净振铃 | **PASS** |
| 可走石面 `R - B`（全可走 / 中性石面均值 / P90） | **`-3.40` / `-4.24` / `-2.00`** | `<= 18.0`（冷灰零暖漂） | **PASS** |
| 右下角空树坑检查 | 100% 干净棕土石圈，零 AI 树团 | Route A 空坑 | **PASS** |
| 128 色量化后无损 WebP 体积 | **`21,186 bytes`（`20.7 KB`）** | `<= 25 KB/瓦片` | **PASS** |

#### C. 核心像素精灵「萌火狐 `pyrofox` Lv.1」（`quad_pet_64` / `fox_spirit` SE 8 帧 `2×4`）
| 指标 | 实测值 | 门禁要求 | 判定 |
| :--- | :---: | :---: | :---: |
| 帧数与单格尺寸 | 8 帧（`512×64` 条带，`64×64`/格，实体 `33–38 × 38–42 px`） | 完整 8 帧、`0` 越界裁切 | **PASS** |
| 边界裁切 `clip` | **`0 / 8`**（全 `false`） | `0` | **PASS** |
| 紫边/洋红泄漏 `leak_pct` / `magenta_fringe_px` | **`0.00%` / `0 px`** | `0` | **PASS** |
| 二值透明 `semi_alpha_px` | **`0 px`**（100% `alpha ∈ {0, 255}`） | `0` | **PASS** |
| 纯黑像素 `pure_black` / 近黑 `<20` / 纯白 `#ffffff` | **`0` / `0` / `0`** | 全为 `0`（暖深描边 + 微暖高光） | **PASS** |
| 外描边中位色 `outline_median_rgb` | `RGB(44, 28, 35)`（`#2c1c23`，与场景 `#241d22` 同色系） | 暖深紫褐体系 | **PASS** |
| 脚掌色帧间一致性 | 8 帧全保持统一暖棕脚袜，无橙/黑/灰闪烁 | 无脚色闪烁 | **PASS** |
| Pixel Barista 法证审计 `qa_scene_audit.py` | `sprites: 1/1 passed` | `pass: true` | **PASS** |
| 64 色量化后无损 WebP 体积 | **`4,096 bytes`（`4.0 KB`）** | `<= 8 KB/条带` | **PASS** |

#### D. 1:1 场景融合验证（`04_spirit_on_c0_300pct.png`）
- 选用四足稳立的 `f5` 帧以 1:1 像素比例置入星环进化石台中央 `(128, 66)`，叠加向右下偏移 `(+2px, +1px)` 的双环阶梯式 Multiply 暖深紫褐（`#241d22`）接地椭圆阴影。
- 合成结果 `pure_black = 0`，灵宠体量、1px `#241d22` 暖深描边粗细、暖橘毛色与冷灰石板星环形成极高对比度与自然落体感，彻底告别纯黑贴纸感。

---

## 5. Phase 2 实施步骤与验收门禁（待主人审批启动）

1. **阶段 2A — 补齐剩余 8 块多米诺瓦片与主场景封板**：
   - 严格在 Windows 下**单线程顺序执行** `atomic_domino.py`（`T1 → T8`，严禁多线程并发锁冲突），全部使用内置 `image-generator` + `--extract median --max-shift 3`；
   - 执行 `domino_v52.py restitch --margin 12` 与 `audit_map_completeness.py --max-rb 18.0 --max-delta-rb 15.0` 至 `overall_pass: true`、`pure_black == 0`、`global_horizontal_seams == []`，冻结只读 Master 并导出 `sanctuary_base_v1.webp`（128 色量化后无损 WebP）。
2. **阶段 2B — 全系像素精灵与 Mode C 装饰件产出**：
   - 完成 `pyrofox`（补 `NE` + Lv.2–4）、`verdantstag`（`build_quad_mannequins.py` 自定义鹿骨架 Lv.1–4）、`aquawhale`（浮游星鲸 Lv.1–4）及 6 件 Mode C 独立二值透明装饰件，全部经 `qa_scene_audit.py` 门禁与 64 色量化无损 WebP 版本化导出，硬性断言 `public/assets/pixel/` 总增量 `<= 250 KB`。
3. **阶段 2C — 零侵入前端挂载、缺陷修复与双模式回归**：
   - 按 §2.7 诚实清单落地 `src/pixel/pixel-stage.ts`、`src/pixel/pixel-theme.css` 与最小挂载，同步修复 `#app`/`#edde-auth-bar` 层级定位、`.edde-auth-bar[hidden]`、`@media print` 隐藏 `#pixel-stage, #edde-auth-bar` 及 `.onboard-hero` 衬底对比度；
   - 扩展 `scripts/qa-playtest.mjs`，跑通 `npm run typecheck`、`npm run validate:data`、`npm run build`、`npm run build:portable` 及双模式（`pixel` 默认 + `?ui=classic` 零像素请求基线 + print-media + `prefers-reduced-motion` + 三视口 `1280×720`/`768×1024`/`390×844` 零溢出与元素级居中裁切）全套自动化验收。
