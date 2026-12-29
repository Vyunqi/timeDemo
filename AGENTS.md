# timeDemo — AGENTS.md

`timeDemo` 是零依赖原生静态 Web 番茄闹钟 + 24×24 奶油像素桌宠与好感度陪伴应用（Node >= 20，免构建，单测基线 98/98）。

## 架构硬红线

1. **零依赖免构建**：`package.json` 不添加 `dependencies` / `devDependencies`，不引入构建工具或前端框架，全量原生 HTML/CSS/JS。
2. **双入口兼容**：必须同时支持双击 `index.html`（`file://`）与 `node scripts/serve.mjs`（`127.0.0.1:4173`）；`file://` 下桌面通知自动降级且零报错。
3. **经典脚本 + UMD 双模式**：禁止改为 `<script type="module">`，脚本一律使用 `<script defer>` 按 `index.html` 依赖顺序加载，核心/存储/视图模块同时导出 `globalThis.Pomodoro*` 与 `module.exports`。
4. **既有契约与单测保护**：不破坏 `src/timer-core.js`、`src/storage.js`、`src/audio.js`（原 4 导出）、既有存储键（`timeDemo.pomodoro.v1` / `timeDemo.pet.v1` / `timeDemo.bond.v1`）与既有 `data-testid`；禁止删改或放宽既有 98 条单测。
5. **提交前必检**：改动任意 JS/MJS 必跑 `node --check <file>` 与 `npm test`（`node --test tests/*.test.js` 全绿）；UI 或像素改动须验证双入口 Console 0 错与 5 视口无溢出。

## 项目技能按需索引（`.agents/skills/`）

| 技能路径 | 何时必读 / 触发场景 |
|---|---|
| `.agents/skills/cream-pixel-art-system/SKILL.md` | 新增或修改 24×24 像素宠物、15 动作帧、18×18 像素头像、10×8 专属零食、4 档好感配饰、三态迷你书桌背景或像素视觉验收时必读 |
| `.agents/skills/timedemo-content-extension/SKILL.md` | 新增宠物物种、新增配饰或专属零食、新增独立专注/陪伴玩法模块，或执行零破坏分层与全量回归自测时必读 |
| `.agents/skills/frontend-design/SKILL.md` | 设计新增 UI 区域/弹层的排版、留白、动效层次与反 AI 模板审美时按需读取（原样保留 Anthropic 官方原文与 Apache-2.0 `LICENSE.txt`） |

## 技能协作优先级

`frontend-design` 用于提升新增 UI 的整体排版、留白、动效层次与反 AI 模板审美；遇到像素宠物画风、既有三态奶油/番茄红主题 Token（`styles.css`）、`data-testid` 契约或零依赖免构建架构红线时，一律以 `cream-pixel-art-system` 与本 `AGENTS.md` 为准（不重涂既有三态主题）。

## 常用校验命令

```sh
node --check src/app.js
npm test
node scripts/serve.mjs   # 默认 http://127.0.0.1:4173
```
