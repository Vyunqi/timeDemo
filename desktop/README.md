# timeDemo 无边框透明桌面桌宠（Tauri v2 · Windows）

本目录是与根目录纯静态 Web 版**物理隔离**的桌面壳实现：
- 根目录 `index.html` / `styles.css` / `src/*` / `sw.js` / `package.json` / `tests/*` 是唯一 Web 源码（零依赖免构建）；桌面壳只通过 `desktop/scripts/prepare-assets.mjs` 单向同步到 `desktop/.dist/`，不维护第二套源码。根目录新增的「Windows 桌面版」网页下载入口（设置弹层分组 + Windows 桌面宽屏底部轻提示条 + `sw.js` 预缓存）同样由该脚本同步并嵌入桌面壳，且在 Tauri 原生壳内通过 `PomodoroNativeBridge.isNative()` 自动隐藏；
- 桌面壳仅依赖 Tauri v2 + 系统 WebView2，产物为约 5–15MB 级的免安装便携 `.exe`（同时配置了 NSIS 安装包）。

## 1. 目录结构

```text
desktop/
├─ src-tauri/
│  ├─ Cargo.toml / build.rs / tauri.conf.json
│  ├─ capabilities/default.json          # 主窗 + 桌宠窗最小权限（core:default）
│  ├─ icons/                             # 由根 icons/icon-512.png 生成的多尺寸 PNG + icon.ico
│  └─ src/
│     ├─ main.rs                         # 程序化创建 main + pet 双窗、单实例、命令注册、受控冒烟
│     ├─ hit_test.rs                     # 60Hz GetCursorPos 命中检测、窗口 Region 裁剪、WebView2 子 HWND 样式保护
│     ├─ timer_alarm.rs                  # tokio 截止闹钟（arm/cancel），隐藏主窗准点唤醒
│     ├─ geometry.rs                     # 任务栏磁吸、80% 可见钳制、副屏拔出回退（纯函数 + 单测）
│     ├─ state_store.rs                  # app_config_dir()/desktop-pet.json 读写（纯函数 + 单测）
│     └─ tray.rs                         # 系统托盘、原生右键菜单、窗口/偏好动作
├─ pet-overlay.html / .css / .js         # 透明桌宠页：形态 A/B、4px 阈值拖拽、悬停微控、完成气泡
├─ shared/
│  ├─ contract.js                        # 跨窗契约 + 纯函数（视图模型/磁吸/命中区/音频归属/去重）
│  ├─ dpi-canvas.js                      # 整数设备像素倍率反算 CSS 尺寸（Node 可测）
│  ├─ pet-backgrounds.js                 # 116×36 宽幅场景 + 15 个可交互物件 props 注册表（5 免费 + 1 商店限定动态场景 skyHorizon）
│  ├─ pet-scene-ai.js                    # 纯函数场景 AI：宽跑道漫游 + 10–18s 随机物件互动 + 点击召唤
│  └─ host-adapter.js                    # 注入主窗：PomodoroNativeBridge + 桥快照/意图 + 音频拦截
├─ scripts/prepare-assets.mjs            # 零依赖：根 Web → desktop/.dist/ 同步 + 多尺寸图标/ICO 生成
├─ tests/                                # node --test desktop/tests/*.test.js
└─ .dist/                                # 构建 staging（已 gitignore，由 prepare-assets 生成，勿手改）
```

## 2. 准备资源（每次改动前端/共享脚本后执行）

```powershell
node desktop/scripts/prepare-assets.mjs
```

- 从根目录同步 `index.html`、CSS、`src/`、`icons/` 等到 `desktop/.dist/`（不维护第二套源码）；
- 复制 `pet-overlay.*` 与 `shared/*` 到 `desktop/.dist/desktop/`；
- 从 `icons/icon-512.png` 生成 `desktop/src-tauri/icons/{32x32.png,128x128.png,128x128@2x.png,icon.png,icon.ico}`；
- 只写 `desktop/.dist/` 与 `desktop/src-tauri/icons/`，根目录 Web 文件不动。

> 注意：Tauri 会把 `desktop/.dist/` 嵌入二进制。若 `cargo build` 未感知 staging 变化，执行
> `cargo clean -p timedemo-desktop --manifest-path desktop/src-tauri/Cargo.toml` 后重新构建（`build.rs` 已加入
> `.dist` 与桌宠源文件的 `rerun-if-changed`）。

## 3. 开发运行

```powershell
# 1) 先准备 staging
node desktop/scripts/prepare-assets.mjs
# 2) 运行（优先复用本机 crates 缓存；首次编译需要几分钟）
cargo run --manifest-path desktop/src-tauri/Cargo.toml
# 或使用 Tauri CLI（cargo-tauri 2.12.0，需在 src-tauri 目录内执行）
Push-Location desktop/src-tauri; cargo tauri dev; Pop-Location
```

- 主窗首次启动显示主番茄钟窗口；关闭（×）或最小化主窗 → 隐藏到系统托盘并自动唤出透明桌宠；
- 托盘左键/双击或桌宠「主窗」按钮 → 还原并聚焦主窗（最小化唤出态会自动收起桌宠，手动固定的桌宠保持显示）；
- 单实例锁（`tauri-plugin-single-instance`）防止多开双计时。

## 4. 测试与门禁

```powershell
# 根 Web 基线（必须 218/218，含 205 既有 + scene-weather 扩展）
npm test

# desktop 脚本语法
Get-ChildItem desktop -Recurse -File -Include *.js,*.mjs |
  Where-Object { $_.FullName -notmatch '\\\.dist\\|\\target\\' } |
  ForEach-Object { node --check $_.FullName }

# desktop 纯函数与背景/AI 门禁测试（契约/DPI/磁吸/命中区/6 档×3 态×15 物件微动画与动态天气 0 越界/锁态/定价防漂移/零经济/模式禁扰）
node --test desktop/tests/*.test.js

# Rust 单测（磁吸/钳制/持久化/命中区/闹钟）
cargo test --manifest-path desktop/src-tauri/Cargo.toml
```

## 5. 构建 Release 便携 `.exe` 与 NSIS

```powershell
node desktop/scripts/prepare-assets.mjs
# Release 便携 exe（免安装，依赖系统 WebView2；输出在 desktop/src-tauri/target/release/timedemo-desktop.exe）
cargo build --release --manifest-path desktop/src-tauri/Cargo.toml
# 或由 Tauri CLI 触发（等价）
Push-Location desktop/src-tauri; cargo tauri build --no-bundle; Pop-Location

# NSIS 安装包（tauri.conf.json 已配置 nsis / currentUser / SimpChinese / downloadBootstrapper）
Push-Location desktop/src-tauri; cargo tauri build --bundles nsis --no-sign --ci; Pop-Location
```

- 首次 `cargo tauri build --bundles nsis` 会自动下载 NSIS 工具到 `%LOCALAPPDATA%\tauri`；若本机未安装 NSIS 或网络受限，可先交付 `target/release/timedemo-desktop.exe` 便携版，并在 CI/安装环境再打 NSIS。
- 目标系统需 WebView2 Runtime（Windows 11 自带；本机实测 `159.0.4402.78`）；Win10 安装包由 `downloadBootstrapper` 自动补装。

### GitHub Actions 自动发版（`.github/workflows/release-desktop.yml`）

- 触发方式：
  - 推送 `v*` tag（如 `v0.1.0`）：在 GitHub 云端 `windows-latest` 从零依次执行 `npm test` → `node --test desktop/tests/*.test.js` → `node desktop/scripts/prepare-assets.mjs` → `cargo test --manifest-path desktop/src-tauri/Cargo.toml --locked` 质量门禁，随后用 `npx --yes @tauri-apps/cli@2.12.0 build --bundles nsis --no-sign --ci` 构建便携 `.exe` 与 NSIS 安装包，并**自动公开正式发布 Release**（`draft=false`）；
  - `workflow_dispatch` 手动试跑：需填写 `tag`，`draft` 默认 `true`（先建草稿 Release，核对附件与说明后再手动 Publish）。
- Release 附件命名：`timeDemo-<tag>-windows-x64-portable.exe`（来自 `target/release/timedemo-desktop.exe`）、`timeDemo-<tag>-windows-x64-setup.exe`（来自 `target/release/bundle/nsis/timeDemo_<version>_x64-setup.exe`）、`SHA256SUMS.txt`；中文 `RELEASE_NOTES.md` 作为 Release 正文并随 workflow artifacts 一起存档。网页版下载入口固定跳转 `https://github.com/Vyunqi/timeDemo/releases/latest`，后续发新版本无需改网页。
- 版本号需三处同步：git tag `vX.Y.Z`、`desktop/src-tauri/tauri.conf.json` 的 `version`、`desktop/src-tauri/Cargo.toml` 的 `version`；workflow 的版本守护步骤会在不一致时直接失败，避免产物名与 tag 错位。
- 首次 `v0.1.0` 发布步骤：
  1. 确认 `main` 已包含发版提交，且本地门禁（`npm test`、`node --test desktop/tests/*.test.js`、`cargo test --locked`）全绿；
  2. 执行 `git tag v0.1.0` 并 `git push origin v0.1.0`（或在 GitHub Releases 页面新建 `v0.1.0` tag）触发云端构建；
  3. 等待 workflow 完成，在 Actions artifacts 与 GitHub Release 页面核对两份 exe、`SHA256SUMS.txt` 与中文说明（未签名 SmartScreen 指引、WebView2 要求、本地隐私说明）；
  4. 确认 `https://github.com/Vyunqi/timeDemo/releases/latest` 可正常访问后，再合并/推送网页版下载入口到 `main` 触发 GitHub Pages 更新，避免上线初期 404。

## 6. 受控启动冒烟（无残留进程）

冒烟模式 `--smoke-test` 会：等待主窗适配器/桌宠页就绪 → 走一遍 Rust 截止闹钟→主窗 JS → 上报 → 显示桌宠并留出约 65s 供外部受控探针核对窗口尺寸/宽跑道漫游/物件互动/背景切换/穿透/拖拽/旧配置迁移 → 写 `smoke-report.json` → 自动 `app.exit(0)`。

```powershell
$env:TIMEDEMO_APP_CONFIG_DIR = "$env:TEMP\timedemo-smoke"   # 可选：把配置/报告写到临时目录，避免污染真实配置
desktop\src-tauri\target\release\timedemo-desktop.exe --smoke-test
Get-Content "$env:TEMP\timedemo-smoke\smoke-report.json" -Raw
```

`smoke-report.json` 记录：主/桌宠窗口句柄与可见性、`trayReady`、`trayIconAvailable`、`hitLoopStarted`、`hostAdapterReady`、`petOverlayReady`、`alarmDeliveredToMainJs`、`prefs`（含 `backgroundId` 的 `desktop-pet.json` 内容）、`menuBackgrounds`、`hitDebug`（含背景阶梯 `regionList` 与 Region 签名缓存计数）与关键事件日志等。

## 7. 行为与实现要点

- **无边框透明（原版紧凑宽幅比例）**：`decorations: false`、`transparent: true`、`shadow: false`、`alwaysOnTop`、`skipTaskbar`、`resizable: false`，逻辑视口 **`260×152`**；Canvas 逻辑网格 **`116×36`**、固定 CSS **`232×72`**（每逻辑像素 2 CSS px）、宠物视觉 **`48×48`**；水平跑道 `walkBounds [4..88]` = **84 逻辑 px（168 CSS px = 3.5× 身宽）**；脚底基准 `FOOT_BOTTOM_CSS = 76`（footRow 28），1080p 任务栏磁吸默认位 **`(1636, 928)`**；台词气泡紧凑 `top:4/min-height:22/max-height:30`，完成气泡作为模态卡片覆盖场景。
- **可扩展像素场景背景 + 15 个可交互物件**：默认开启「奶油迷你书桌（`creamDesk`）」；5 档免费（奶油迷你书桌 / 暖阳窗台小窝 / 星空夜灯露台 / 抹茶竹林小院 / 纯净无背景）+ 第 6 档商店 120 金币永久解锁的「晴雨观景台（`skyHorizon`）」（116×36，9 关键帧连续昼夜 + 8 秒 smootherstep 四天气 `clear/cloudy/rain/snow` 平滑 crossfade，3 个气象联动 `props`：`weatherChime/skyLantern/rainSaucerPlant`），4 款免费场景各 3 个 `props`（`deskLamp/teaCup/miniPlant`、`sunWindow/yarnBasket/succulent`、`warmLantern/moonRail/starJar`、`bambooGrove/teaPot/stoneLantern`）；右键原生菜单与系统托盘均有「切换桌面背景 ▶」子菜单（`CheckMenuItem` id `background_<id>`），未解锁时显示 `🔒 晴雨观景台（商店 120 金币）` 且禁用，`set_pet_background` 校验未解锁返回 `locked-background`，主窗通过 `shell_set_background` 秒切换；通过 `desktop-pet.json` 的 `backgroundId` 持久化；背景解锁与天气氛围独立存储在主窗 `timeDemo.backgrounds.v1`（严禁污染 `timeDemo.shop.v1` 精确 6 键结构）。
- **场景 AI（`pet-scene-ai.js`）**：`idle` / `shortBreak` 下在 `walkBounds` 宽跑道自主散步/停坐/转向；每 **10–18s** 按权重随机挑一个 `prop`，小跑到 `standX` → 面向 `facing` → 播放 `poses` + `propAnimKind` 微动画 + 10×10 像素表情气泡（0 金币、0 好感、0 音效、0 localStorage）；用户轻点物件（≤4px）通过 `summonToProp` 立即召唤小宠小跑去互动；`focus`/`longBreak` 严格禁扰（取消阶段/表情/微动画）；`reducedMotion` 全量静态降级。
- **命中区与手势分流**：桌宠页把 `background:0..4`（5 块阶梯 `hitRects`，竹林顶部 `x=36..77` 超宽透明缺口）、`pet`、`capsule`、`controls:*`、`bubble`/`speech` 以 0.01px 精度上报；`none` 背景无背景 Region，仅按宠物当前位置动态计算紧凑命中框。Rust 侧 60Hz `GetCursorPos` 判定 hover 并在窗口内应用 `SetWindowRgn` 命中区域裁剪，透明区点击直接落到下层桌面/应用；Rust 按物理矩形签名缓存，400ms 心跳 Region 未变时跳过重复 `SetWindowRgn`。`pointerdown` 命中优先级 `pet > prop > background`：轻点 `pet` 摸头/3 连击；轻点 `prop` 召唤物件互动（不误触摸头）；轻点纯背景空白静默；按住宠物/物件/背景任一处拖动 `>4 CSS px` 均拖动整窗并任务栏磁吸（受锁定位置保护）。
  - M0 Spike 实测（本机 WebView2 159）：对透明窗使用 `setIgnoreCursorEvents(true/false)` 或切换 WebView2 子 HWND 的 `WS_EX_TRANSPARENT`（尤其 `Chrome_RenderWidgetHostHWND` / `Intermediate D3D Window` 原生自带该位）会导致交互态内容停止合成/不可见；因此最终方案保持普通透明窗 + `SetWindowRgn` 裁剪，同时保留子 HWND 原生 `WS_EX_TRANSPARENT` 位的保护逻辑（不再增删原生透明位），两个状态渲染与点击穿透均正常。
- **4px 阈值拖拽**：`pointerdown` 记录起点，移动 `>4 CSS px` 调 `pet_set_dragging(true)`，Rust 以物理光标 delta 实时 `set_position`；松手触发 120ms 缓动磁吸（任务栏顶边 `workArea.bottom`，同时保证窗口底部不越出物理屏幕下缘，避免 1080p 任务栏下控件被裁切）、写回 `desktop-pet.json`。轻点 `≤4px` 走 `petTap`（主窗唯一维护 3 连击与好感事件）。
- **位置持久化与旧坐标迁移**：`%APPDATA%\com.vyunqi.timedemo.desktop\desktop-pet.json`（或 `TIMEDEMO_APP_CONFIG_DIR` 覆盖），含 `x/y/monitorName/scaleFactor/dockedEdge/displayMode/backgroundId/alwaysOnTop/positionLocked/visible/layoutVersion`；旧文件缺少 `backgroundId` 自动回退 `creamDesk`，缺少 `layoutVersion` 按 `1` 读取；启动时若 `layoutVersion < 2` 且有旧坐标，按“保留旧窗口到屏幕右/下缘边距”迁移（旧 `(1700,860)` → 新 `(1636,928)`），再用新 `260×152 / FOOT_BOTTOM_CSS=76` 钳制到 `workArea`/屏幕并写回 `layoutVersion=2`；`backgroundId`、`displayMode`、`alwaysOnTop`、`positionLocked` 等全部保留；副屏拔掉回退主屏右下角任务栏上方安全位。
- **形态 A / B**：`displayMode = "capsule"`（默认）脚下常显极简胶囊；`"hover"`（形态 B）仅悬停 `160ms` 展开胶囊+微控，离开 `1400ms` 收起；右键/托盘「计时胶囊常显」可实时切换并落盘。
- **双窗单源**：桌宠窗只加载 `pet-core.js` / `pet-pixels.js` / `audio.js`，绝不加载 `app.js` / 视图 / `*-storage.js`，不读写 `timeDemo.*` localStorage；主窗唯一计时/发奖/存储权威。Rust `timer_alarm.rs` 只做准点唤醒（tokio sleep → `host:alarm` → 主窗 `PomodoroDesktopBridge.tickNow()`），主窗隐藏到托盘也能按时结算一次。
- **音频单源**：主窗适配器包装 `PomodoroAudio` 的 `playCompletionChime / playTreatFeedback / playLevelUpCheer`：主窗可见且已激活→主窗直接播；主窗隐藏在托盘/未激活，或用户从桌宠发起摸头/投喂→转发 `host:audio:play`（带唯一 `id`）由桌宠只播一次；主窗不重复播放。
- **固定视觉大小 + 整数超采样 DPI**：`shared/dpi-canvas.js` 采用与原版 PiP 一致的固定 CSS 画布 `232×72` + `S = max(2, round(2*dpr))`（100/125/150/175/200% = **2/3/3/4/4**），backing `116×S × 36×S`、宠物视觉恒 `48×48 CSS`，窗口/命中/磁吸跨屏不漂移；`imageSmoothingEnabled=false` + `image-rendering: crisp-edges/pixelated`；显式 `footRow` 计算画布 top（`76 - 28*2 = 20`），不再写死 `shadowRows=4`。监听 `onScaleChanged`、`matchMedia(resolution)` 与 resize 重新测量。
- **右键与托盘**：右键走 OS 原生 `MenuBuilder.popup()`（不被 `260×152` 裁切）；托盘/右键菜单含打开主窗、显示/隐藏桌宠、开始/暂停、切换 4 物种、切换桌面背景（6 档带实时勾选；未解锁 `skyHorizon` 显示 🔒 禁用态，主窗商店解锁后 ≤0.5s 自动刷新为可勾选）、计时胶囊常显、始终置顶、锁定位置、重置位置、退出；托盘 Tooltip 实时显示 `timeDemo · 专注中 24:59`。
- **主窗注入零根改**：Rust 创建主窗时用 `initialization_script` 注入 `contract.js + pet-backgrounds.js + pet-scene-ai.js + host-adapter.js`；`shell_update_menu_state` 自动上报背景目录；页面脚本前挂载 `window.PomodoroNativeBridge = { isNative: () => true, platform: 'desktop-tauri' }`，自动隐藏 Web 安装条与旧 Document PiP 按钮。
- **PR #8 宠物 V2 兼容**：帧缓存上限读 `Pixels.FRAME_CACHE_LIMIT || 512`，帧存在性用 `Pixels.hasPoseFrame(species, pose)`，并在渲染时应用快照 `pet.play.overlayPose/overlayY/facing` 支持 48 帧 V2 亲密动作；`prepare-assets.mjs` 同步 `pet-play.css` 与 `pet-play.js`，根目录测试维持 218/218。
- **动态昼夜与天气背景（`skyHorizon`）**：共享纯函数引擎追加在 `src/pet-pixels.js`（`PomodoroPetPixels.WeatherEngine`，零新增脚本，保护 18 脚本基线与 SW 预缓存）；昼夜 9 关键帧 RGB 连续插值（1440 分钟相邻分钟通道差 ≤2、最低通道 `>=0x1A`、0 纯黑）、太阳/月亮弧线、12 星与暖灯 alpha 渐变；4 天气 8 秒 C² smootherstep 权重守恒 crossfade；同日同时刻确定性渲染与 `prefers-reduced-motion` 静态降级；桌宠页 `bg.dynamic === true` 旁路 12 格缓存，改用 1 张复用离屏 Canvas 12–15fps 节流（`hitRects` 静态不变，`SetWindowRgn` 零抖动）；网页主窗书桌用 `drawWebDynamicDesk`（12–15fps 节流）同步呈现 `Web-A` 宽幅动态皮肤；商店抽屉新增「限定场景 (1)」页签（实时预览画布、120 金币解锁/还差 X 金币/立即应用/使用中 ✓/切回奶油书桌、天气氛围 自动流转/晴/云/雨/雪）；`sw.js` 缓存版本升至 `timedemo-shell-v7`。
- **reduced-motion**：命中 `prefers-reduced-motion: reduce` 时停止 rAF，改 1s 静态步进与代表帧，取消位移/粒子/控件过渡。

## 8. 已知边界

- 右键原生菜单在打开期间是 OS 模态菜单（选择项/按 Esc 后关闭），属于 Windows 原生行为；
- 当前交付未做代码签名，首次运行可能触发 SmartScreen 提示；
- 桌宠页首次显示时 WebView2 需要短暂冷启动渲染（代码已先显示窗口再等待首帧；正常使用中桌宠窗在启动时已后台加载，最小化唤出无感）；
- 旧 Web 版 Document PiP 仍保留在浏览器入口；桌面壳内通过 `PomodoroNativeBridge.isNative()` 隐藏旧入口。

## 9. 如何 3 步新增一款桌面背景

品牌扩展只改一个文件，Rust 菜单与持久化零改动：

1. 在 `desktop/shared/pet-backgrounds.js` 的 `BACKGROUND_ORDER` 与 `PET_BACKGROUNDS` 追加新对象（复制一个 `scene` 定义，填写 `id`、`name`、`subtitle`、`tags`、`unlockSource`、`priceCoins`、`unlockLabel`、`defaultUnlocked`、`canvasSize: 116×36`、`footRow: 28`、`walkBounds: {minX:4,maxX:88,footRow:28}`、`hitPadding: 0..2` 与 3–6 块逻辑阶梯 `hitRects`）。
2. 在 `drawBackdrop(ctx, state)`（宠物后层）与 `drawForeground(ctx, state)`（宠物前层）里用整数 `ctx.fillRect` 绘制 116×36 网格；颜色只取自 `palette.focus/shortBreak/longBreak`（6 位 hex、禁止 `#000000`），`state.reducedMotion` 为真时输出静态帧，并让所有绘制像素与物件动画像素 100% 落在 `hitRects` 并集内。
3. 运行 `node --test desktop/tests/pet-backgrounds.test.js` 与 `node --test desktop/tests/*.test.js`（自动扫描 6 档 × 3 态 × 15 物件微动画像素越界、纯黑、hitRects 覆盖、reducedMotion 确定性、扩展字段与热区）；随后 `node desktop/scripts/prepare-assets.mjs` 并重建 Tauri 应用，主窗 `host-adapter.js` 会自动把新背景上报到托盘/右键菜单，无需修改任何 Rust 文件。

## 10. 如何声明 `props[]` 新增可交互场景物件

在任意 `scene` 背景的 `props` 数组中追加对象（`freezeProps` 会自动深冻结并补齐默认值），`pet-backgrounds.js` 的校验与 `pet-scene-ai.js` 会自动接管漫游、随机互动与点击召唤：

1. **填写逻辑热区与站位**：`id`（唯一）、`name`、`x/y/width/height`（116×36 逻辑坐标，整个矩形必须 100% 落在该背景的 `hitRects` 并集内）、`standX`（宠物 sprite 左缘站立点，必须在 `walkBounds.minX..maxX` 内）、`facing`（`1` 面向右 / `-1` 面向左）。
2. **配置互动表现**：`poses: ['peekL','petHappy']`（有效像素姿势序列）、`emote: 'star' | 'note' | 'heart' | 'exclaim'`（10×10 像素表情）、`lines: ['……']`（用户点击时轻显短句）、`durationSec`（建议 2–3s）、`propAnimKind`（`lampGlow / steamRise / plantWiggle / cloudDrift / basketBounce / lanternSway / starTwinkle / jarGlow / bambooRustle`）、`allowedModes: ['idle','shortBreak']`（禁止写入 `focus`/`longBreak`）、可选 `cooldownSec` / `weight` / `clickable`。
3. **绘制物件与微动画**：在 `drawBackdrop/drawForeground` 中把物件画在热区内；需要微动画时读取 `state.propAnim`（`{propId, kind, elapsed, duration, progress}`）与 `state.reducedMotion`（静态降级）做整数像素分支；最后运行 `node --test desktop/tests/pet-backgrounds.test.js desktop/tests/pet-scene-ai.test.js` 与全量门禁即可，无需改 Rust、`pet-scene-ai.js` 或根目录 Web。
