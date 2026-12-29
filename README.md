# 番茄闹钟 · timeDemo 基础版 Demo

零依赖、免构建的纯静态番茄钟：采用原生 HTML5 + CSS3 + 经典 `<script defer>` 双模式脚本（浏览器 / CommonJS），支持**双击 `index.html` 直接打开**与 **Node 本地静态服务**两种入口，无需 `npm install`。

## 快速开始

### 方式一：直接双击打开（file://）
双击 `index.html` 即可运行。倒计时、模式切换、设置、提示音、本地持久化与今日统计全部可用；浏览器桌面通知在 `file://` 非安全上下文下会自动关闭并降级为页面内提醒。

### 方式二：本地服务预览（推荐）
```bash
node scripts/serve.mjs
# 或
npm run dev
```
- 默认监听并打印：`http://127.0.0.1:4173`
- 自定义端口：`node scripts/serve.mjs --port 4180`，或设置环境变量 `PORT=4180`
- 本地 `localhost` 属于安全上下文，可使用浏览器桌面通知（需在「基础设置」中手动开启并授权）

## 运行测试

```bash
npm test
# 等价于
node --test tests/*.test.js
```

单元测试基于 Node 内置 `node:test` 与 `node:assert/strict`，要求 Node >= 20（本机已验证 Node v24.21.0），无需任何第三方依赖。

## 功能一览

- **三种模式**：专注（默认 25 分钟）、短休息（默认 5 分钟）、长休息（默认 15 分钟），对应三套色彩主题与整页光晕背景
- **防漂移计时**：基于 `endTimestamp` 与 `Date.now()` 差值计算剩余时间，250ms 渲染一次，`visibilitychange` 切回前台立即校准
- **精准控制**：开始 / 暂停 / 继续 / 重置 / 跳过；4 个番茄循环后推荐长休息；跳过专注绝不计入今日完成数（运行/暂停中切换模式或跳过会弹出轻量二次确认）
- **可视化**：大号等宽 `tabular-nums` 倒计时、SVG 环形进度条（12 点钟方向顺时针递减）、四态标签页标题、今日统计与 4 颗节拍圆点
- **结束提醒**：站内完成横幅（一键开启下一阶段）、Web Audio 柔和三音风铃、静音开关、可选浏览器桌面通知（不支持/未授权时静默降级）
- **基础设置**：三项时长微调（专注 1–90、短休 1–60、长休 1–90 分钟）、提示音开关与试听、桌面通知开关、恢复默认；非法输入内联校验
- **快捷键**：`Space` 开始/暂停 · `R` 重置 · `S` 跳过 · `M` 静音 · `1/2/3` 切换模式 · `Esc` 关闭弹层（弹窗打开或输入框聚焦时自动屏蔽，避免误触）
- **持久化**：`localStorage["timeDemo.pomodoro.v1"]` 保存时长、静音、通知开关、今日计数与节拍进度；按本地自然日跨日自动归零
- **响应式与无障碍**：桌面卡片 / 移动端贴底抽屉设置弹层、`data-testid` 与 ARIA 契约、`prefers-reduced-motion` 动效降级

## 目录结构

```text
├── index.html              # 单页骨架、SVG 环形进度条、设置弹层与确认弹窗
├── styles.css              # 三态主题 Token、布局、微质感样式与响应式动效
├── scripts/
│   └── serve.mjs           # 零依赖 Node 本地静态服务（默认 127.0.0.1:4173）
├── src/
│   ├── timer-core.js       # 纯逻辑：状态机、时间戳计时、校验、文案格式化
│   ├── storage.js          # localStorage 安全读写、跨自然日归零、坏数据兜底
│   ├── audio.js            # Web Audio 三音风铃、AudioContext 解锁、桌面通知封装
│   └── app.js              # DOM 绑定、250ms 渲染循环、快捷键、模态框、Toast
├── tests/
│   ├── timer-core.test.js  # 状态机、边界条件、4 番茄循环、校验与标题格式化单测
│   └── storage.test.js     # 持久化读写、跨日归零、异常 JSON 降级单测
├── package.json            # 零依赖脚本入口（dev / start / test）
└── .gitignore
```

## 说明

- 本项目首版明确不做：任务清单 / Todo 绑定、账号与云同步、多日统计图表、白噪音 / 自定义音频、自动连续开始下一轮、深色模式手动切换、多语言切换。
- 若后续迁移至 Vite + React：`src/timer-core.js` 的纯函数可直接改为 `export` 并封装 Hook，`styles.css` 的三态 CSS 变量可完整复用。
