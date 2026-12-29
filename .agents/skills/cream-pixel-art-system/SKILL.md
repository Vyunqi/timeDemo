---
name: cream-pixel-art-system
description: 规范 timeDemo 24×24 奶油像素宠物、15 动作帧、18×18 像素头像、10×8 专属零食、4 档好感配饰、三态迷你书桌背景与 Canvas 整数倍渲染。新建或修改像素精灵、调色板、锚点、动画状态机或做像素视觉拼图验收时必读。
---

# Cream Pixel Art System（`timeDemo` 奶油像素美术与动效规范）

所有像素资产均由 `src/pet-pixels.js`（全局 `PomodoroPetPixels`，无 DOM，Node 可测）程序化构建并 `Object.freeze` 冻结，由 `src/pet-view.js` 整数倍绘制到 `#pet-pixel-canvas`。

## 1. 奶油像素美术量化红线

- **24×24 逻辑网格与接地基准**：精灵固定 `SPRITE_SIZE = 24`；舞台逻辑高 `STAGE_LOGICAL_HEIGHT = 36`，桌面顶边 `DESK_TOP_Y = 28`，精灵脚底锚定 `PET_GROUND_Y = 7`（满足 `PET_GROUND_Y + 21 === DESK_TOP_Y`）。
- **暖可可棕 `1px` 自动轮廓**：非透明像素上下左右 4 邻域外缘由 `buildPetFrameGrid` 自动填入色键 `k`（暖深棕/暖蓝灰，如 `#5A392B` / `#384656`）。**严禁使用纯黑 `#000000`**（单测强校验）。
- **婴儿图式比例**：大圆头、宽圆脸、低眼位、短小四肢；眼睛必须由深色瞳仁 `e` 配 `1px` 纯白高光 `h`（`#FFFFFF`），脸颊配柔粉腮红 `p`。
- **低饱和奶油调色板**：`PALETTES[species]` 必须完整包含 14 个色键，所有值匹配 `/^#[0-9A-Fa-f]{6}$/` 且非 `#000000`：
  - `k` 暖色描边、`f` 主毛色、`l` 亮部高光、`s` 条纹/阴影、`b` 奶油肚皮/白斑、`p` 腮红/内耳、`e` 眼睛深色、`h` 眼神高光、`m` 鼻/嘴/喙/脚、`o` 深色点缀、`q` 专注道具点缀、`c` 项圈红、`g` 金色（铃铛/皇冠/星光）、`r` 金色高光。
- **强剪影差异化**：耳型、脸型、花纹、尾型与专注道具（企鹅戴耳机，其余桌面看小书）须在裁切为 `18×18` 头像后仍一眼可辨。
- **反例红线**：禁止纯黑描边、刺眼高饱和霓虹色、小数坐标/亚像素细线、抗锯齿模糊缩放、外链 PNG/雪碧图或引入第三方绘图库。

## 2. 完整资产规格与精确锚点契约（`src/pet-pixels.js`）

### 2.1 15 个核心动作帧（`POSES`）

顺序固定，每物种必须在 `FRAMES[species][pose]` 预烘焙全部 15 帧：

`stand`、`walk1`、`walk2`、`sit`、`sitBlink`、`focus1`、`focus2`、`sleep1`、`sleep2`、`petSquish`、`petHappy`、`eat1`、`eat2`、`celebrate1`、`celebrate2`

- 步态循环固定 `WALK_CYCLE = ['walk1', 'stand', 'walk2', 'stand']`。
- 每帧必须为冻结的 24 行 × 24 列字符串数组，字符仅限 `.`（透明）或当前物种 `PALETTES` 色键；每帧非透明像素数 `> 60` 且必须包含轮廓键 `k`。

### 2.2 18×18 像素头像（`MINI_HEADS` & `buildMiniPixelSvg`）

- 尺寸 `MINI_SIZE = 18`，从 `FRAMES[species].stand` 自动裁切：列 `slice(3, 21)`（`x = 3..20`），行 `startY .. startY + 17`（企鹅 `startY = 3`，其余 `startY = 1`，越界补 `.`）。
- `buildMiniPixelSvg(speciesId, className)` 未知物种回退 `'cat'`，默认类名 `'pet-mini-svg'`；输出 `<svg class="..." viewBox="0 0 18 18" shape-rendering="crispEdges" aria-hidden="true" focusable="false">`，每像素一个 `1×1` `<rect>`，**禁止 `<defs>` 与 `id`**；CSS 尺寸 `36×36`（2× 整数放大）。

### 2.3 10×8 专属零食（`TREATS` & `TREAT_BY_SPECIES`）

- 尺寸固定 `TREAT_WIDTH = 10`、`TREAT_HEIGHT = 8`。
- 既有 4 款映射：`cat -> driedFish`、`dog -> boneBiscuit`、`redPanda -> bambooShoot`、`penguin -> silverFish`。
- 结构：`Object.freeze({ crumbColor: '#RRGGBB', palette: { ... }, grid: [8 行 × 10 字符] })`；非透明像素数 `> 24`，`.` 为透明，其余字符必须全部在自身 `palette` 内，`crumbColor` 为 6 位 hex。

### 2.4 4 档好感像素配饰与 `ANCHORS` 契约

- 配饰白名单在 `src/pet-core.js` 的 `ACCESSORY_IDS = ['collar', 'charm', 'sparkle', 'crown']`，对应 `src/bond-core.js` `LEVELS` 的 Lv.1–Lv.4 逐级累加解锁。
- 仅 `crown` 使用冻结矩阵 `CROWN_GRID`（4 行 × 7 列，仅允许 `.`/`k`/`g`/`c`），其余 3 档由 `src/pet-view.js` 的 `drawPetAndAccessories` 依 `ANCHORS[species][pose]` 程序化绘制：
  - `collar`（Lv.1）：`!anchor.isSleep` 时绘于 `y = oy + anchor.neckY`（`ox+7`、`ox+16` 描边 `k` + `ox+8..15` 红条 `c`）。
  - `charm`（Lv.2）：`!anchor.isSleep` 时绘于 `y = oy + anchor.charmY`（2×2 金铃 `g` + 左上 `r` 高光 + 两侧 `k`）。
  - `sparkle`（Lv.3）：身体两侧 3×3 闪烁星光点阵；当 `modifiers.aura` 为 `'glow'` 或 `'radiant'` 时，头顶 `Math.max(0, oy + anchor.headY - 5 + tw)` 额外绘粉色星光。
  - `crown`（Lv.4）：以 `CROWN_GRID` 绘于 `(ox + anchor.crownX, Math.max(0, oy + anchor.crownY))`。
- `ANCHORS[species][pose]` 由 `getPoseMetrics(species, pose)` 生成，必须包含 8 个只读字段：
  `{ headY, neckY, charmY, crownX, crownY, mouthX, mouthY, isSleep }`
  - `headY` 规则：基准企鹅 `6` / 其余 `5`；`walk2`/`sit`/`sitBlink` `+1`；`petSquish` `+2`；`focus1`/`focus2` 企鹅 `+1` / 其余 `+2`；`sleep1` 企鹅 `10` / 其余 `9`；`sleep2` 企鹅 `11` / 其余 `10`；`celebrate1` `-2`；`celebrate2` `-1`。
  - `neckY` 规则：企鹅 `headY + 9`；其余 `petSquish ? headY + 9 : headY + 10`。
  - 派生与边界断言：`charmY === neckY + 1`、`crownX === 9`、`crownY === Math.max(0, headY - 3)`（`0..20`）、`mouthX === 12`、`mouthY === headY + 7`（`0..23`）、`neckY ∈ [0, 23]`、`isSleep === (pose === 'sleep1' || pose === 'sleep2')`。

## 3. 三态迷你奶油书桌与 Canvas 渲染规范

- **三态主题 `DESK_THEMES`**：`focus`（奶油暖橙）、`shortBreak`（薄荷奶绿）、`longBreak`（柔雾奶蓝）与 `body[data-mode]` 同步，每态均定义 14 个色键（`wall, win, mullion, desk, edge, shine, pot, potRim, leaf, book1, book2, page, shadow, lampGlow`）。
- **固定摆件与专注道具**：左盆栽 + 右书堆；仅在 `ambientAction === 'focus' && species !== 'penguin'` 时于 `studyX = Math.round(stageWidth * 0.36)` 绘制桌面摊开小书（企鹅专注戴耳机，不画书）。
- **1:1 整数等比 Canvas 策略（`src/pet-view.js`）**：
  - `measureCanvas()` 按 `dpr = Math.min(3, devicePixelRatio || 1)` 与 `scale = Math.max(2, Math.round((cssH * dpr) / 36))` 计算整数像素倍率；设置 `ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0)` 与 `ctx.imageSmoothingEnabled = false`，绘制坐标全部取整。
  - CSS 同步声明 `image-rendering: crisp-edges; image-rendering: pixelated;`（`.pet-pixel-canvas`、`.pet-mini-svg`）；离屏帧缓存 `getFrameCanvas` 上限 `128`。
- **`≤50ms` 补帧平滑状态机**：
  - rAF 回调中将帧耗时夹取至 `≤200ms`，按每片 `≤50ms` 循环调用 `stepPixelStage(stageState, slice, rng)`（核心内同步夹取 `dt ∈ [0, 0.05]`）。
  - 页面隐藏（`visibilitychange`）或 `pagehide` 必须停止循环；粒子池上限 `28`（`crumb` 受重力 `vy += 85 * dt`）。
- **专注期低干扰原则**：`focus` 态宠物走到 `studyX` 安静交替 `focus1/focus2`（低频陪伴，不随机漫游）；`longBreak` 态慢节奏 `sleep1/sleep2`；仅点击、投喂、专注完成或好感升级触发反应（`pet | greet | celebrate | eat | levelUp`）。
- **`prefers-reduced-motion` 静态萌帧降级**：JS 监听 `matchMedia('(prefers-reduced-motion: reduce)')`，命中即停止 rAF、禁止位移与粒子生成，按状态静态展示代表帧（`eat -> eat2`、`celebrate/levelUp -> celebrate2`、其他反应 `-> petHappy`；无反应时 `longBreak -> sleep1`、`focus -> focus1`、其余 `stand`），并保持 `styles.css` / `pet.css` / `bond.css` 三层 CSS 降级规则。

## 4. 视觉自检强制门禁

凡新增或修改像素精灵、动作帧、零食、配饰或书桌主题，必须全部通过以下两道门禁才算完稿：

1. **Node 矩阵与契约校验**：运行 `node --check src/pet-pixels.js`、`node --check src/pet-view.js` 与 `npm test`，确保 `tests/pet-pixels.test.js` 全绿（24×24 尺寸、14 色键合法且无 `#000000`、无未知字符、轮廓 `k` 存在、非透明像素阈值、18×18 SVG rect 计数、10×8 零食、4×7 皇冠、全量 `ANCHORS` 边界）。
2. **无头浏览器拼图实拍核对**：使用本地临时预览页（不提交入仓）经无头浏览器输出拼图截图，逐项肉眼/像素核对零错位：
   - **全帧网格**：目标物种 15 动作帧（含水平镜像）脚底齐平 `DESK_TOP_Y`、无断边/错位/孤立杂点；
   - **满级配饰叠合**：4 配饰（`collar` + `charm` + `sparkle` + `crown`）叠加在 `stand`/`sit`/`focus1`/`sleep1`/`celebrate1` 帧上不偏位、不裁顶，且睡眠态隐藏 `collar`/`charm`；
   - **头像与零食**：18×18 头像（36×36 CSS 展示）辨识度高、10×8 专属零食轮廓清晰；
   - **三态书桌与锐度**：`focus` / `shortBreak` / `longBreak` 三态配色协调，Canvas 像素边缘锐利无糊边。
3. **产物清理**：核对通过后立即停止本地预览服务并删除临时拼图页与截图，保证工作区干净。
