# Hone v0.2.4 测试与 Windows 11 适配报告

- **日期**：2026-11-29
- **测试版本**：`v0.2.3`（基线）→ `v0.2.4`（修复与复测）
- **覆盖维度**：功能测试 · 界面与多端适配（macOS / Windows 11）· 性能与构建产物

---

## 1. 功能测试结果

| 模块 | 测试项 | 结果 | 说明 |
| :--- | :--- | :--- | :--- |
| **工作台 · 润色** | 默认示例渲染 + 词级 Diff | ✅ 通过 | 四种口吻（Natural / Polite / Formal / Concise）按需生成与切换正常 |
| **工作台 · 二次微调** | 「更短一点」「更委婉一点」 | ✅ 通过 | 实时重新生成并更新 Diff 对比 |
| **工作台 · 润色解析** | 展开「润色分析和解释」+ 可复用句型 | ✅ 通过 | 四维度解析与句型卡片正常渲染 |
| **工作台 · 清空与撤销** | 点击「清空」→ 4.5s 内点击「撤销」 | ✅ 通过 | 原文精确清空并完整恢复 |
| **工作台 · 总结 / 翻译** | 切换总结与翻译模式 | ✅ 通过 | 结论/要点/待办与译文正常展示 |
| **工作台 · 语料沉淀** | 点击「加入语料库」 | ✅ 通过 | 底部计数实时递增（2 → 3），主窗口同步刷新 |
| **语料库** | 时间线分组、分类筛选、搜索清除、收藏 | ✅ 通过 | 全部 / 润色 / 翻译 / 总结切换与空态无异常 |
| **复盘** | 生成个人复盘报告 | ✅ 通过 | 高频问题、专属句式库与下一步建议渲染完整 |
| **设置面板** | 快捷键打开（`⌘,` / `Ctrl+,`）、`Esc` 关闭、供应商/术语表/版本检查 | ✅ 通过 | 交互流畅，无报错 |
| **划词浮窗** | `/?view=popover` 透明背景、胶囊三按钮、`×` 关闭 | ✅ 通过 | 透明底无白边，无横向溢出 |

---

## 2. 界面与 Windows 11 适配检查

### 图标与多 DPI 资产验证
- `build/icon.png`：`1024×1024` RGBA（纯啄木鸟视觉居中版）。
- `build/icon.icns`：macOS 标准多分辨率 TOC 图标（`198 KB`）。
- `build/icon.ico`：包含 7 档 32-bit RGBA 尺寸（`256 / 128 / 64 / 48 / 32 / 24 / 16`），适配 Windows 11 100%–200% DPI 缩放。
- `build/trayTemplate.png`（`18×18`）与 `build/trayTemplate@2x.png`（`36×36`）：macOS 菜单栏模板图标；Windows 11 托盘直接使用 `build/icon.ico`。

### 视口与响应式检查
- **默认窗口（`1020×740`）**：无横向滚动条（`scrollWidth = 1020`），导航居中不遮挡品牌区。
- **最小窗口（`820×600`）**：无横向溢出，左上角品牌区（`right = 176px`）与居中导航（`left = 303px`）间距充裕（`127px`）。
- **Windows 11 平台模拟（`navigator.platform = 'Win32'`）**：界面完全显示 `Ctrl+,`、`Ctrl+Shift+R`、`Ctrl+V`，无残留 `⌘` 符号。

---

## 3. 性能与构建产物指标（生产包 `vite preview`）

| 指标 | 实测结果 | 评价 |
| :--- | :--- | :--- |
| TypeScript 类型检查 | `0 errors` | 正常 |
| 前端生产构建耗时 | `731 ms` | 极快 |
| 主 JS 产物（`dist/assets/index-*.js`） | `345.49 kB`（gzip `103.50 kB`） | 轻量 |
| 样式产物（`dist/assets/index-*.css`） | `43 kB` | 轻量 |
| Electron 主进程产物（`dist-electron/main.cjs`） | `78.3 kB`（较 v0.2.3 减少 `5.3 kB`） | 移除内联 SVG 后更精简 |
| `DOMContentLoaded` / `Load` | `27 ms` / `27 ms` | 瞬开 |
| `First Paint` / `FCP` | `64 ms` / `96 ms` | 极快 |
| 渲染进程 JS 堆内存占用 | `2.23 MB`（总分配 `2.65 MB`） | 极低 |
| 首屏 DOM 节点数 | `210` | 极简 |
| 控制台错误 / 警告 / 无障碍告警 | `0 / 0 / 0` | 零告警 |

---

## 4. 本轮发现并已自动修复的问题（已纳入 v0.2.4）

1. **修复 Windows 11 托盘图标不显示问题**（`electron/main.ts`、`package.json`）：原实现使用 `data:image/svg+xml` 构造 `Tray` 图标，Electron 在 Windows 下不支持 SVG Data URL 会导致托盘空白；已改为 macOS 使用 `build/trayTemplate.png`（含 `@2x`），Windows 11 使用多尺寸 `build/icon.ico` 并纳入安装包 `files`，同时新增 Windows 左键点击托盘图标唤起主窗口。
2. **修复 Windows 11 顶部默认菜单栏与单实例问题**（`electron/main.ts`）：在 Windows 下隐藏 Electron 默认 `File/Edit/View` 菜单栏；设置 `app.setAppUserModelId('com.hone.desktop')` 保证任务栏图标分组正确；增加 `requestSingleInstanceLock()` 防止最小化到托盘后双击桌面图标重复多开。
3. **修复 Windows 11 划词抓取与原地回填体验**（`electron/osBridge.ts`）：
   - 所有 `powershell.exe` 调用补齐 `-WindowStyle Hidden` 与 `{ windowsHide: true }`，彻底消除黑框闪烁；
   - `getFrontmostAppName` 过滤 `hone` 进程并记录前台窗口句柄 `HWND`，在原地回填前通过 `SetForegroundWindow` 精确恢复焦点再粘贴；
   - 抓取前增加 `60ms` 防修饰键冲突延时，避免 `Ctrl+Shift+R` 未松手导致误触发 `Ctrl+Shift+C`。
4. **修复 Windows 11 快捷键提示与字体栈**（`src/constants/presets.ts`、`src/App.tsx`、`src/components/HonePanel.tsx`、`electron/main.ts`、`src/index.css`）：托盘菜单、设置按钮提示、底部栏与粘贴提示全面按系统区分 `Ctrl` / `⌘`；补充 `Segoe UI Variable Text` / `Microsoft YaHei UI` 字体栈。
5. **完善 Windows NSIS 安装包图标与卸载保留数据**（`package.json`）：配置 `installerIcon` / `uninstallerIcon` / `installerHeaderIcon` 为新版 `build/icon.ico`，设置 `deleteAppDataOnUninstall: false` 避免覆盖升级时清空语料。
6. **消除无障碍告警**（`src/components/HonePanel.tsx`）：为原文输入框补齐 `id` 与 `name`，生产环境 DevTools 零告警。

---

## 5. 待确认事项（暂未改动，留待验收决定）

1. **默认个人背景与术语表**（`src/constants/presets.ts`）：当前默认值仍为 `Tech / IT / Operations engineer at a Fortune 500 fast-fashion company` 与 `POS / Store Ops / P1 Incident / ERP`；如希望新用户开箱即面向更广泛人群，可在确认后改为通用英文写作背景或默认留空。
2. **Windows 11 主窗口标题栏风格**：当前在 Windows 11 保留原生标题栏（已隐藏 Electron 菜单栏，保留系统原生圆角与 Snap 分屏能力）；如希望做成类似 macOS 的一体化无边框自定义标题栏（`titleBarOverlay`），确认后再改。
3. **应用代码签名**：当前 macOS `.dmg` 与 Windows `.exe` 均为未签名构建，首次安装可能触发 Gatekeeper / SmartScreen 提示，需配置签名证书后消除。
