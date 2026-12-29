---
name: timedemo-content-extension
description: 指导在 timeDemo 中安全扩展内容：新增像素宠物、新增好感配饰或专属零食、新增独立专注/陪伴玩法模块，以及执行零破坏架构分层与全量回归自测。涉及任何内容扩展或新模块集成时必读。
---

# timeDemo Content Extension（零依赖内容扩展手册）

## 1. 架构分层与零破坏红线

### 1.1 真实文件职责与加载顺序

CSS 顺序（`index.html`）：`styles.css` → `pet.css` → `bond.css`（新模块 CSS 放其后）。

`<script defer>` 严格加载顺序（共 11 个，禁止改为 ES Module）：

| 顺序 | 文件 | 全局名 | 职责 |
|---|---|---|---|
| 1 | `src/timer-core.js` | `PomodoroCore` | 番茄钟纯状态机（无 DOM、时间注入） |
| 2 | `src/storage.js` | `PomodoroStorage` | `timeDemo.pomodoro.v1` 持久化与跨自然日归零 |
| 3 | `src/audio.js` | `PomodoroAudio` | Web Audio 音效与桌面通知 |
| 4 | `src/pet-core.js` | `PomodoroPetCore` | 宠物物种、台词、配饰白名单、修饰器归一化 |
| 5 | `src/pet-storage.js` | `PomodoroPetStorage` | `timeDemo.pet.v1` 当前物种持久化 |
| 6 | `src/pet-pixels.js` | `PomodoroPetPixels` | 24×24 像素帧、头像、零食、书桌与纯舞台状态机 |
| 7 | `src/bond-core.js` | `PomodoroBondCore` | 5 档好感、零食、冷却、发奖与分层台词纯状态机 |
| 8 | `src/bond-storage.js` | `PomodoroBondStorage` | `timeDemo.bond.v1` 好感持久化 |
| 9 | `src/app.js` | 无（IIFE） | 番茄钟 DOM、250ms 循环、全局快捷键与完成钩子 |
| 10 | `src/pet-view.js` | `PomodoroPetView` | 像素 Canvas 渲染循环、切换器、设置网格与互动 |
| 11 | `src/bond-view.js` | `PomodoroBondView` | 好感面板、投喂两段编排与专注完成发奖 |

### 1.2 存储键与跨日隔离规范

- `timeDemo.pomodoro.v1`：番茄钟快照，含 `date` 字段，跨自然日仅归零今日统计。
- `timeDemo.pet.v1`：当前宠物选择，`schemaVersion: 1`，跨日不归零。
- `timeDemo.bond.v1`：分宠物好感与零食库存，`schemaVersion: 1`，跨日不归零；运行期去重字段 `lastRewardToken` 不落盘。
- 新模块必须使用独立键 `timeDemo.<feature>.v1`（`schemaVersion: 1`），严禁写入或覆盖既有键；非日统计数据不写 `date` 字段。

### 1.3 既有核心与单测保护红线

- **核心不动**：不破坏 `src/timer-core.js`、`src/storage.js` 既有契约；`src/audio.js` 原 4 导出（`unlockAudio`、`playCompletionChime`、`isNotificationSupported`、`sendBrowserNotification`）必须完整保留（新音效仅允许追加导出，如现有 `playTreatFeedback`/`playLevelUpCheer`）。
- **DOM 与事件契约不动**：保留全部既有 `data-testid`（`app-root`、`mode-*`、`pet-companion-zone`、`pet-stage`、`bond-panel`、`feed-btn`、`primary-action-btn` 等）与 `document` 自定义事件（`pet:click`、`pet:species-change`、`bond:changed`）。
- **单测基线保护**：既有 98 条单测（`timer-core` 20、`storage` 10、`pet-core` 16、`pet-pixels` 19、`bond-core` 33）必须全绿；扩展内容时采用**追加断言**，禁止删除或放宽既有原 4 物种与核心契约断言。

## 2. 标准扩展 Checklist A — 新增 1 只宠物

新物种 ID 必须匹配 `/^[a-z][a-zA-Z0-9_-]{0,23}$/`（`src/bond-core.js` `PET_ID_PATTERN`），`DEFAULT_SPECIES_ID` 保持 `'cat'`。像素美术要求同步遵循 `cream-pixel-art-system`。

- [ ] **`src/pet-core.js`**：在 `SPECIES_IDS` 追加 ID；在 `SPECIES` 追加 `freezeSpecies({...})` 条目（含 `id`、`name`、`treatName`、`treatId`、`personality`、`colors`、`lines`）；`lines` 8 场景（`greet/idle/focus/paused/shortBreak/longBreak/pet/complete`）均非空且 `lines.pet.length === 2`。
- [ ] **`src/pet-pixels.js`**：同步追加 `SPECIES_IDS`、`TREAT_BY_SPECIES[id]`、`PALETTES[id]`（14 色键齐全且无 `#000000`）；若配新零食则追加 `TREATS[treatId]`；按需在 `getPoseMetrics`、`buildPetFrameGrid` 及头像裁切 `startY` 增加专属特征分支（`FRAMES`/`ANCHORS`/`MINI_HEADS` 模块加载时自动预烘焙）。
- [ ] **`src/pet-storage.js`**：在 `PomodoroPetCore` 缺失时的兜底 `SPECIES_IDS` 白名单中同步追加 ID。
- [ ] **`src/pet-view.js`**：选择器、设置网格与 `pet-species-<id>` 类名均自动遍历 `Core.SPECIES`，**无需修改 `index.html` 与 `pet.css`**；仅确认专注小书条件 `ambientAction === 'focus' && state.species !== 'penguin'` 是否需要为新物种特判。
- [ ] **`src/bond-core.js`**：同步追加 `PET_IDS`、`TREAT_NAMES[id]`、`TREAT_IDS[id]` 与 `FEED_LINES[id]`（`{ low, mid, max }` 三档）；`LEVELS` 5 档全物种共享，无需复制。
- [ ] **`src/bond-view.js`**：在 `buildTreatIconMarkup(speciesId)` 新增 24×24 内联 SVG 分支（`viewBox="0 0 24 24"`，无 `<defs>`/`id`），否则会回退显示小鱼干图标。
- [ ] **单测同步更新**：
  - `tests/pet-core.test.js`：更新 `SPECIES_IDS`、`SPECIES.length`、物种元数据表、`lines.pet.length === 2` 与存储往返断言；
  - `tests/pet-pixels.test.js`：更新 `SPECIES`、总帧数（`物种数 × 15`）、头像、零食数量与总锚点数（`物种数 × 15`）；
  - `tests/bond-core.test.js`：更新 `PET_IDS`、`TREAT_NAMES`、`TREAT_IDS`、`FEED_LINES` 三档表与分桶持久化循环。

## 3. 标准扩展 Checklist B — 新增配饰或专属零食

### 3.1 新增好感配饰

- [ ] **白名单**：在 `src/pet-core.js` 的 `ACCESSORY_IDS` 追加配饰 ID（`normalizeModifiers` 严格按此白名单过滤排序，未加入会被静默丢弃）。
- [ ] **等级映射**：在 `src/bond-core.js` 的 `LEVELS` 对应档位 `modifiers.accessories` 挂载（`getModifiers(levelIndex)` 自动透传）。
- [ ] **矩阵与锚点**：矩阵类配饰仿照 `CROWN_GRID` 在 `src/pet-pixels.js` 冻结导出并复用/扩展 `getPoseMetrics` 锚点；在 `src/pet-view.js` 的 `drawPetAndAccessories` 增加 `hasAccessory(id)` 绘制分支（颈部/胸前配饰须在 `anchor.isSleep` 时隐藏）。
- [ ] **单测更新**：同步 `tests/pet-core.test.js`（`ACCESSORY_IDS` 与 `normalizeModifiers`）、`tests/pet-pixels.test.js`（矩阵与锚点边界）及 `tests/bond-core.test.js`（`LEVELS` 与 `getModifiers`）。

### 3.2 新增专属零食

- [ ] **像素矩阵（即白名单）**：在 `src/pet-pixels.js` 的 `TREATS` 新增冻结条目 `{ crumbColor, palette, grid }`（8 行 × 10 列、非透明像素 `> 24`、`crumbColor` 为 6 位 hex）。`TREATS` 的键即运行时零食白名单（`triggerPixelReaction` 与 `drawTreatLayer` 依此校验，非法值自动回退物种默认零食）。
- [ ] **映射与图标**：同步更新 `src/pet-pixels.js` `TREAT_BY_SPECIES`、`src/pet-core.js`（`treatId`/`treatName`）、`src/bond-core.js`（`TREAT_IDS`/`TREAT_NAMES`/`FEED_LINES`）与 `src/bond-view.js`（`buildTreatIconMarkup` 24×24 SVG）。
- [ ] **单测更新**：同步 `tests/pet-pixels.test.js`（`TREATS` 数量、8×10 维度、色板）、`tests/pet-core.test.js` 与 `tests/bond-core.test.js`。

## 4. 标准扩展 Checklist C — 新增独立专注/陪伴玩法模块

### 4.1 UMD 双模式与无 DOM 守卫模板

所有 `src/<feature>-core.js`、`src/<feature>-storage.js`、`src/<feature>-view.js` 统一使用以下结构：

```js
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroFeatureCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  // 核心层：无 DOM、时间参数注入、状态转移不可变、冻结常量与返回值
  return Object.freeze({});
});
```

- 跨模块解析依赖使用“全局对象优先 → `require('./...')` 兜底”。
- 视图层 `src/<feature>-view.js` 顶部必须在 `!Core || typeof document === 'undefined'` 时早退返回只读安全 API，保证 Node 环境可 `require` 而不抛错；浏览器初始化按 `document.readyState === 'loading'` 挂载幂等 `init()`。

### 4.2 分层集成清单

- [ ] **纯核心层 `src/<feature>-core.js`**：无 DOM、禁隐式 `Date.now()`、入参不可变、枚举与状态 schema 冻结。
- [ ] **存储层 `src/<feature>-storage.js`**：独立键 `timeDemo.<feature>.v1`（`schemaVersion: 1`），`load*`/`save*` 全程 `try/catch` 兜底坏 JSON/非法结构/storage 异常，运行期字段不落盘。
- [ ] **独立样式 `<feature>.css`**：在 `index.html` 置于 `bond.css` 之后；复用 `styles.css` 三态变量（`--bg-page`、`--bg-subtle`、`--accent`、`--border-subtle` 等），并自带 `@media (prefers-reduced-motion: reduce)` 降级与 5 视口高度预算适配。
- [ ] **`index.html` 挂载与脚本顺序**：在静态骨架新增清晰挂载容器；`<feature>-core.js` 与 `<feature>-storage.js` 放在 `app.js` 之前，`<feature>-view.js` 放在其依赖视图之后（全部使用 `defer`）。
- [ ] **`app.js` 最小钩子原则**：优先通过 `MutationObserver` 监听 `body[data-mode]`/`body[data-status]` 或监听 `document` 事件（`pet:click`、`pet:species-change`、`bond:changed`）实现零改动集成；若确需感知专注完成，仅在 `handleCompletion()` 末尾仿照 `PomodoroBondView.onFocusCompleted` 追加独立 `try/catch` 可选调用并传入幂等 `token`，严禁影响计时主流程。
- [ ] **`data-testid` 与 `Space/Enter` 快捷键防冲突**：
  - 新增交互控件必须带稳定语义化 `data-testid` 与 ARIA 属性。
  - `src/app.js` 在 `document` 监听全局 `keydown`（`Space/R/S/M/1/2/3/Esc`），其 `isEditableElement` 仅放行 `INPUT`/`TEXTAREA`/`SELECT`/`contentEditable`，**不会放行 `<button>`**。因此新模块的自定义按钮/控件在获焦时，**必须监听 `keydown`，命中 `Space`/`Enter`（及浮层内 `Escape`/方向键）时执行 `event.preventDefault()` 与 `event.stopPropagation()`（忽略 `event.repeat`）**，避免冒泡误触番茄钟启停。
- [ ] **独立单测 `tests/<feature>-core.test.js`**：使用 `node:test` + `node:assert/strict`（`npm test` 自动发现），覆盖默认状态、不可变转移、边界/冷却、坏存储降级与视图层 Node 无 DOM `require` 冒烟。

## 5. 交付自测门禁

每次扩展完成后必须全部通过以下门禁：

1. **语法与全量单测**：对所有新增与改动 JS/MJS 执行 `node --check <file>`；执行 `npm test` 确认基线 98 条零回归且新增单测全部通过。
2. **双入口零报错**：分别通过直接打开 `index.html`（`file://`）与本地服务 `node scripts/serve.mjs`（`http://127.0.0.1:4173`）实测，DevTools Console 必须 **0 报错、0 警告**，`file://` 下桌面通知安全降级。
3. **5 视口无溢出与可访问性**：依次验证 `1280×800`、`1280×720`、`375×812`、`375×667`、`359×667` 五个视口，确认无横向溢出、布局不截断、按钮热区可达、`prefers-reduced-motion: reduce` 静态降级有效、快捷键（`Space/R/S/M/1/2/3/Esc`）与新控件焦点键无冲突。
4. **环境与临时产物清理**：验收结束后停止本地 `node scripts/serve.mjs` 进程，删除所有临时截图、测试页与调试脚本，确认 `git status` 仅包含预期交付文件。
