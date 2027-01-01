# Changelog

## v0.5.2 (2027-01-01)

**English**
- **Website**: Removed the Privacy toggle from the demo to match the app, where text is saved to the corpus only when you choose to.
- **Docs**: Corrected how API keys are stored. They stay on your machine in a file only your user account can read; they are not encrypted in the system keychain.

**中文**
- **官网**：移除演示中的「隐私」开关，与应用保持一致：只有主动点击才会加入语料库。
- **文档**：更正 API Key 的存储说明。Key 保存在本机仅当前用户可读的文件中，并未使用系统钥匙串加密。

## v0.5.1 (2027-01-01)

**English**
- **Changed**: Polished text is added to the corpus only when you click **Save to Library**. Copying a result, replacing the original, or pressing Enter no longer saves it.
- **Removed**: The Privacy toggle in the panel, which only existed to turn that automatic saving off.
- **Testing**: Added `tests/features/manual-corpus-save.test.tsx`.

**中文**
- **调整**：只有点击「加入语料库」才会保存润色结果。复制、替换原文或按回车不再自动写入语料库。
- **移除**：面板上的「隐私」开关，它原本只用来关闭上述自动保存。
- **测试**：新增 `tests/features/manual-corpus-save.test.tsx`。

## v0.5.0 (2027-01-01)

**English**
- **Performance**: Rebuilt the corpus list so only entries near the viewport are mounted. Opening it, searching, starring, and saving no longer slow down as the corpus grows, and memory after heavy use is far lower. The installed app is also smaller.
- **Changed**: State is now owned by the main process and sent to windows as small differences, so a window holding old data can no longer overwrite newer entries.
- **Changed**: A new request cancels the one it replaces. Cancelled requests are not reported as provider errors.
- **Fixed**: A damaged data file is backed up before it is replaced, instead of being silently overwritten.
- **Improved**: Quieter header, corpus list, and dialogs; shorter copy in all four languages; dialogs keep keyboard focus inside and return it on close; animations respect Reduce Motion.
- **Testing**: Added tests for storage durability, state synchronization, request cancellation, and large corpora.

**中文**
- **性能**：重写语料库列表，只渲染视口附近的条目。打开、搜索、收藏和保存不再随语料增多而变慢，长时间使用后的内存占用大幅下降，安装体积也更小。
- **调整**：数据统一由主进程管理，窗口只接收差异，持有旧数据的窗口不会再覆盖新记录。
- **调整**：发起新请求会取消被替换的旧请求，取消不会被记为服务商故障。
- **修复**：数据文件损坏时先备份再重建，不再直接覆盖。
- **优化**：顶栏、语料库和弹窗更简洁，四种语言的文案更短；弹窗内键盘焦点不外泄，关闭后回到原处；动画遵循系统「减弱动态效果」设置。
- **测试**：新增存储可靠性、状态同步、请求取消和大语料量测试。

## v0.4.14 (2027-01-01)

**English**
- **Added**: Automatically sync the shortcut popover workspace snapshot (captured text, active mode, generated polish/reply/summarize/translate results, selected tone, and explanations) to the main app playground whenever the popover processes content or is dismissed via `Esc` / close / replace—so returning to the main app immediately displays the exact shortcut result without re-running the model.
- **Improved**: Protected existing main-window drafts from being overwritten when a shortcut capture is empty, and automatically switched the main dashboard back to the Playground tab when a new shortcut snapshot arrives.
- **Testing**: Added `tests/features/popover-to-dashboard-sync.test.tsx` and expanded `tests/regression/core-utils.test.ts` to verify `Esc` dismissal sync, multi-mode state handoff, empty-capture protection, late-mount hydration, and tab switching.

**中文**
- **新增**：快捷键浮窗处理内容或按 `Esc` / 关闭 / 替换退出时，自动将当前工作区快照（原文、模式、已生成的润色/快回/总结/翻译结果、当前语气及解析内容）同步至主应用工作台；切回主 App 后直接展示刚才快捷键处理的内容，无需重新请求模型。
- **优化**：误触快捷键未捕获到文字时默认保护主窗口原有内容不被覆盖；当主窗口停留在其他页面时，收到新的快捷键同步内容会自动切回工作台。
- **测试**：新增 `tests/features/popover-to-dashboard-sync.test.tsx` 并补充 `tests/regression/core-utils.test.ts`，覆盖按 `Esc` 取消同步、多模式结果接力、空捕获保护、主窗口后打开自动恢复以及标签页自动切换。

## v0.4.13 (2026-12-06)

**English**
- **Added**: Integrated **Supabase Auth & Offline-First Cloud Sync** (`Header → Cloud` icon)—supports Email + Password Sign Up / Sign In, passwordless Email Verification Code (OTP), automatic session token refresh, debounced background auto-sync, and manual **Sync Now** across multiple devices.
- **Added**: Shipped a ready-to-run Postgres + Row Level Security schema (`supabase/schema.sql`) with one-click **Copy SQL Schema** and **Test Connection** inside the Cloud Sync modal, synchronizing corpus records, historical review snapshots, and the Personal Expression Bank via Last-Write-Wins + deletion tombstones while preserving local explanations and mastery counts.
- **Security**: Enforced strict local-only isolation for LLM provider API keys (never uploaded to Supabase), stored auth sessions exclusively in a restricted `0o600` main-process file (`hone-auth.json`), and rejected `service_role` / secret Supabase keys on configuration.
- **Testing**: Added `tests/features/supabase-cloud-sync.test.tsx`, updated `tests/regression/dashboard-navigation.test.tsx`, and expanded `tests/e2e/electron-e2e.cjs` to verify header geometry and portrait Cloud Sync dialog layout with zero overflow.

**中文**
- **新增**：正式接入 **Supabase 账号注册登录与离线优先双向云同步**（顶栏右侧云同步入口），支持邮箱密码注册/登录、免密邮箱验证码（OTP）登录、登录态自动刷新、改动防抖后台自动同步以及手动「立即同步」。
- **新增**：提供开箱即用的 Postgres 建表与行级权限隔离脚本（`supabase/schema.sql`），弹窗内支持一键「复制建表 SQL」与「测试连接」，实现语料库、历史复盘快照与长期表达库的跨端双向同步（基于更新时间冲突合并与删除墓碑传播，智能保留解析内容与复现次数）。
- **安全**：严格坚守模型 API Key 仅存本机受限目录、永不上传云端的安全边界；登录会话凭证仅由主进程隔离保存于 `0o600` 权限文件（`hone-auth.json`），并在配置层直接拦截 `service_role` / `sb_secret_` 高危密钥。
- **测试**：新增 `tests/features/supabase-cloud-sync.test.tsx`，更新 `tests/regression/dashboard-navigation.test.tsx`，并在 `tests/e2e/electron-e2e.cjs` 中补充窄竖屏下顶栏与云同步弹窗零溢出实机端到端校验。

## v0.4.12 (2026-12-06)

**English**
- **Added**: Upgraded the Review module with **Historical Report Snapshots** and **Review Scope** selection (`All Entries`, `Last 7 Days`, `Last 30 Days`, `Since Last Review`)—switch freely across past reports or delete individual snapshots without losing earlier insights.
- **Added**: Introduced the persistent **Personal Expression Bank** (`Review → Expression Bank`) that automatically distills and deduplicates idiomatic phrases, vocabulary, and reusable sentence patterns across review reports (tracking recurrence counts while preserving mastery progress), plus one-click **Save to Bank** from polish analysis cards, manual entry, search, and mastery status filters (`New`, `Practicing`, `Mastered`).
- **Testing**: Added `tests/features/review-history-and-expression-bank.test.tsx`, updated `tests/regression/dashboard-navigation.test.tsx`, and expanded `tests/e2e/electron-e2e.cjs` to verify multi-snapshot switching, Expression Bank auto-accumulation, mastery filtering, and zero-overflow layout across resolutions.

**中文**
- **新增**：复盘模块升级支持 **历史期数切换** 与 **复盘范围选择**（`全部语料` / `近 7 天` / `近 30 天` / `自上次复盘以来`），可随时翻阅不同时期的复盘快照并按需删除单期报告。
- **新增**：推出持久化的 **长期表达库**（`复盘 → 长期表达库`），每次生成复盘报告会自动跨期沉淀并去重地道表达、核心词汇与句式模板（累计复现次数并保留掌握状态）；同时支持在润色解析卡片中一键「收入表达库」、手动记录、关键词搜索以及按掌握进度（`待学习` / `练习中` / `已掌握`）与类型筛选。
- **测试**：新增 `tests/features/review-history-and-expression-bank.test.tsx`，更新 `tests/regression/dashboard-navigation.test.tsx`，并在 `tests/e2e/electron-e2e.cjs` 中补充多期快照切换、表达库自动沉淀、掌握状态筛选与零溢出实机端到端验证。

## v0.4.11 (2026-12-06)

**English**
- **Changed**: Standardized the default dashboard window across macOS and Windows to the balanced `1612:1866` (`≈ 0.864`) upright aspect ratio (`806×933` baseline, centered on launch) with dynamic resolution-aware scaling (`88%` of work-area height, capped at `960px` tall and safely bounded inside smaller or narrow screens from `518×600` upward).
- **Testing**: Updated `tests/features/portrait-golden-window.test.tsx` to cover 8 cross-platform macOS/Windows display resolutions and expanded `tests/e2e/electron-e2e.cjs` to verify both `806×933` and `620×718` layouts with zero overflow.

**中文**
- **变更**：全平台（macOS 与 Windows）统一采用均衡的 `1612:1866`（约 `0.864`）竖向比例作为主窗口默认尺寸（基准 `806×933` 并居中打开），并按不同屏幕分辨率自动等比适配（按可用工作区高度的 `88%` 自适应，上限 `960px` 高，最小支持 `518×600`，在小屏或窄屏下保持等比不裁切）。
- **测试**：更新 `tests/features/portrait-golden-window.test.tsx` 覆盖 8 种 macOS/Windows 常见分辨率适配，并在 `tests/e2e/electron-e2e.cjs` 中补充 `806×933` 与 `620×718` 双分辨率实机零溢出校验。

## v0.4.10 (2026-12-06)

**English**
- **Changed**: Switched the default dashboard window from widescreen (`1040×740`) to a portrait **0.618 golden ratio** layout (`532×860` on macOS / `519×840` on Windows, proportionally clamped to smaller displays while preserving `width / height ≈ 0.618` and allowing manual resizing from `460×680` up to widescreen/fullscreen).
- **Improved**: Refined responsive header and padding breakpoints in `src/App.tsx` so portrait mode keeps the top navigation bar, controls, and Settings sheet clean with zero horizontal overflow.
- **Testing**: Added `tests/features/portrait-golden-window.test.tsx`, updated `tests/features/macos-hig-scaling.test.tsx`, and added a `532×860` portrait golden-ratio verification pass to `tests/e2e/electron-e2e.cjs`.

**中文**
- **变更**：将主窗口默认尺寸从宽屏（`1040×740`）调整为 **竖屏 0.618 黄金分割比例**（macOS 默认 `532×860`、Windows 默认 `519×840`，在较矮屏幕上按 `0.618` 等比自适应缩放，最小支持 `460×680`，仍可随时拖拽调整为宽屏或全屏）。
- **优化**：优化 `src/App.tsx` 在竖屏窄宽下的顶栏与设置弹窗响应式布局，确保导航栏、按钮与设置页在竖屏模式下零溢出、无遮挡。
- **测试**：新增 `tests/features/portrait-golden-window.test.tsx`，更新 `tests/features/macos-hig-scaling.test.tsx`，并在 `tests/e2e/electron-e2e.cjs` 中新增 `532×860` 竖屏黄金比例几何与零溢出端到端校验。

## v0.4.9 (2026-12-06)

**English**
- **Fixed**: Clicking **Fetch Latest Models** now immediately saves and syncs all fetched models to **Task Model Routing** dropdowns without requiring an extra **Save Config** click, while preserving valid existing route selections and updating stale route models to the first available fetched model.
- **Added**: Configurable **Fallback Priority Order** under **Task Model Routing** for configured & active providers—reorder providers via up/down controls or drag-and-drop, optionally apply `#1` as the primary provider for all tasks in one click, and automatically fall back strictly in your configured order when the primary provider fails or is blocked.
- **Testing**: Added `tests/features/model-fetch-and-priority.test.tsx` and expanded `tests/e2e/electron-e2e.cjs` to verify immediate fetched-model routing sync, fallback priority UI ordering, and candidate fallback resolution.

**中文**
- **修复**：点击「拉取最新模型」成功后，拉取到的全部模型会立即自动保存并同步到下方「分场景模型路由」下拉框，无需再手动补点「保存配置」；同时保留当前仍然有效的路由模型，若原模型不在新列表中则自动切换为首个可用模型。
- **新增**：在「分场景模型路由」下方新增 **降级优先级顺序** 配置，仅展示已配置且生效的服务商，支持上下移动或拖拽排序，并支持一键「将 #1 设为全部场景首选」；当首选模型失败或被拦截时，将严格按照自定义优先级依次降级切换。
- **测试**：新增 `tests/features/model-fetch-and-priority.test.tsx` 并更新 `tests/e2e/electron-e2e.cjs`，覆盖模型拉取即时同步路由、降级优先级排序交互以及底层候选降级顺序校验。

## v0.4.8 (2026-12-05)

**English**
- **Fixed**: Translation mode no longer echoes standalone English proper nouns, personal names, brand/product names, or acronyms (such as `Dragos`) back verbatim in English—updated translation prompts in `electron/prompts.ts` to forbid unchanged echoing and instruct models to return the target-language transliteration/common name with a concise explanation when translating standalone terms.
- **Improved**: Omitted `Protected Terms` prompt instructions when the glossary is empty and simplified translation direction labels across all 4 locales (e.g., `English → Simplified Chinese` / `英文 → 简体中文`).
- **Testing**: Added `tests/features/translate-proper-noun.test.tsx` covering proper-noun translation prompt constraints, empty-glossary handling, and localized direction labels.

**中文**
- **修复**：修复翻译模式下划选单个英文专有名词、人名、品牌名或缩写（如 `Dragos`）时模型原样返回英文的问题——在 `electron/prompts.ts` 中新增翻译规则，禁止原样复读原文，针对无单一对应直译词的专有名词输出目标语言常见译名/音译及简短释义。
- **优化**：术语表为空时不再向翻译 Prompt 拼接 `Protected Terms` 冗余指令，并将 4 种界面语言的翻译方向标签精简为更通用的表述（如 `英文 → 简体中文`）。
- **测试**：新增 `tests/features/translate-proper-noun.test.tsx`，覆盖专有名词翻译 Prompt 约束、空术语表逻辑及多语言方向标签。

## v0.4.7 (2026-12-05)

**English**
- **Fixed**: Automatically redeploy the official GitHub Pages website whenever **Build & Release Desktop Installers** completes via `workflow_run` (working around GitHub Actions' `GITHUB_TOKEN` release-event suppression that previously prevented `pages.yml` from firing after automated releases).
- **Improved**: Added `scripts/sync-website-release.mjs` to stamp the latest release version and direct macOS/Windows installer URLs into `website/latest.json`, `website/index.html`, and `website/app.js` during every GitHub Pages build, and updated `website/app.js` to query both `./latest.json` and the live GitHub Releases API in parallel with semver comparison so visitors always receive the newest version.
- **Testing**: Expanded `tests/features/website.test.ts` to verify `workflow_run` Pages trigger configuration, build-time release metadata stamping, and frontend semver upgrade logic.

**中文**
- **修复**：在 GitHub Pages 工作流 `.github/workflows/pages.yml` 中接入 `workflow_run`（监听 `Build & Release Desktop Installers` 完成事件），彻底解决此前由 `GITHUB_TOKEN` 自动发布 Release 时不会触发 `on: release`、导致官网版本停留在旧版的问题。
- **优化**：新增 `scripts/sync-website-release.mjs`，每次构建官网时自动将最新版本号与 macOS / Windows 安装包直链同步写入 `website/latest.json`、`website/index.html` 与 `website/app.js`；同时升级前端版本检测逻辑，并行请求 `./latest.json` 与 GitHub Releases 实时接口并按语义化版本择优展示，确保每次发版都能即时同步到官网。
- **测试**：扩展 `tests/features/website.test.ts`，覆盖 `workflow_run` 自动触发配置、构建期版本号/直链同步脚本与前端版本比较逻辑校验。

## v0.4.6 (2026-12-05)

**English**
- **Improved**: Unified typography and contrast across all five Settings sections so **Shortcuts & General Preferences** matches **Model Providers**, **Task Model Routing**, **Work Context**, and **Version & Updates** (`15px` semibold headings, `13.5px` row titles, `12.5px` WCAG AA `#6E6E73` descriptions, `12.5px` form labels, human-readable localized protocol badges, accessible `label`/`input` bindings, and improved dark-mode toast contrast).
- **Improved**: Replaced the standalone top privacy banner in Settings with contextual inline privacy notes—API key local-directory storage right beneath the API Key input in **Model Providers**, and local history/context storage inside **Work Context**.
- **Changed**: Simplified the **Work Context** card by removing the default **IT/Ops Protected Glossary** section and built-in IT/retail-ops sample terms (`P1 Incident`, `Change Window`, `Rollback`, `SLA`, `RCA`, `POS`, `Store Ops`, `ERP`), with a non-destructive one-time migration that cleans legacy default glossary entries without touching saved providers, API keys, or writing history.
- **Testing**: Added `tests/features/settings-redesign.test.tsx`, updated `tests/features/i18n-and-theme.test.tsx`, and expanded `tests/e2e/electron-e2e.cjs` to verify unified Settings heading typography, contextual privacy note placement, and clean Work Context layout across Light and Dark themes.

**中文**
- **优化**：统一设置页五个模块的排版层级与对比度，使 **全局快捷键与常规偏好** 与 **模型提供商管理**、**分场景模型路由**、**职业语境**、**版本与更新** 保持完全一致（`15px` 半粗体模块标题、`13.5px` 行标题、`12.5px` 高对比度 `#6E6E73` 说明文案、`12.5px` 表单标签、可读的本地化协议徽标、可访问性 `label`/`input` 关联，以及深色模式 Toast 对比度增强）。
- **优化**：移除设置页顶部独立的“保存在本机受限目录”提示行，将其拆分并前置到对应语境中：API Key 本地受限目录说明直接展示在 **模型提供商管理** 的 API Key 输入框下方，个人语境与语料本地保存说明展示在底部的 **职业语境** 卡片内。
- **变更**：精简 **职业语境** 卡片，移除默认版本中的 **IT/运维术语保护表** 及内置默认示例术语（`P1 Incident`、`Change Window`、`Rollback`、`SLA`、`RCA`、`POS`、`Store Ops`、`ERP`），并通过无损一次性迁移清理历史默认术语，完整保留用户已保存的模型配置、API Key 与语料记录。
- **测试**：新增 `tests/features/settings-redesign.test.tsx`，更新 `tests/features/i18n-and-theme.test.tsx`，并在 `tests/e2e/electron-e2e.cjs` 中补充设置页标题字号一致性、隐私说明归位及浅色/深色主题零溢出端到端校验。

## v0.4.5 (2026-12-05)

**English**
- **Improved**: Calibrated Hone's cross-platform UI to golden proportions (combining macOS HIG and Windows 11 Fluent ergonomics) so every screen—M1 MacBook Pro (`1440×900`), Mac mini portrait displays (`1080×1920`), and 13"/14" Windows 1080p/2K laptops—feels crisp without oversized chrome: default window `1040×740` (`1040×700` on Windows), `60px` macOS header (`56px` Windows) with traffic lights centered at `y: 24`, `34px` logo, `16px` brand title, `13.5–14px` navigation & mode tabs, `34px` right toolbar controls, `15px` draft input, `16px` polish output, `22px` Library/Review headings, and balanced Settings controls (`38×22px` switches).
- **Testing**: Updated `tests/features/macos-hig-scaling.test.tsx` and `tests/e2e/electron-e2e.cjs` to assert golden proportion ranges across both `1440×900` (MacBook Pro) and `1040×740` (default/portrait-fit) viewports with zero overlap and zero horizontal overflow.

**中文**
- **优化**：将界面全面校准为跨平台黄金比例（兼顾 macOS HIG 与 Windows 11 Fluent 规范），在 M1 MacBook Pro（`1440×900`）、Mac mini 竖屏显示器（`1080×1920`）以及 13/14 寸 1080P/2K Windows 笔记本上都清晰舒展且不显臃肿：默认窗口 `1040×740`（Windows `1040×700`），顶栏 `60px`（Windows `56px`，macOS 交通灯垂直居中于 `y: 24`），Logo `34px`、品牌名 `16px`、顶栏导航与模式切换 `13.5–14px`、右侧工具按钮 `34px`、草稿输入 `15px`、润色正文 `16px`、语料库与复盘标题 `22px`，并同步微调设置页控件与开关比例（`38×22px`）。
- **测试**：更新 `tests/features/macos-hig-scaling.test.tsx` 与 `tests/e2e/electron-e2e.cjs`，覆盖 `1440×900`（MacBook Pro）与 `1040×740`（默认/竖屏适配）双视口的黄金比例区间、零重叠及零横向溢出校验。

## v0.4.4 (2026-12-05)

**English**
- **Improved**: Re-proportioned Hone's macOS Retina UI hierarchy and default window geometry (`1160×780`, `72px` header with vertically centered traffic lights at `y: 30`) so brand lockup (`38px` logo, `18px` title), top navigation pill (`Playground` / `Library` / `Review`), right controls (`Settings`, language, theme, shortcut badge), mode tabs (`Polish` / `Translate` / `Quick Reply` / `Summarize`), tone selector, result cards, Library, Review, and Settings sheet feel crisp and balanced on M1 MacBook Pro displays while preserving compact popover density.
- **Testing**: Added `tests/features/macos-hig-scaling.test.tsx` and expanded `tests/e2e/electron-e2e.cjs` with `1512×982` M1 MacBook Pro computed typography, control-size, and header non-overlap verification.

**中文**
- **优化**：针对 M1 MacBook Pro 等 macOS Retina 屏幕全面重新调整了界面比例与默认窗口尺寸（默认 `1160×780`，顶栏高度 `72px`，交通灯垂直居中于 `y: 30`），放大并统一了品牌区（`38px` 啄木鸟 Logo 与 `18px` Hone 名称）、顶部导航胶囊（工作台 / 语料库 / 复盘）、右侧控件（快捷键提示、语言、主题、设置）、模式切换栏（润色 / 翻译 / 快回 / 总结）、语气选择器、结果与解析卡片、语料库、复盘及设置弹窗的字号与控件高度，更符合 Apple macOS HIG 排布规范，同时保持划词浮窗的紧凑度。
- **测试**：新增 `tests/features/macos-hig-scaling.test.tsx` 功能测试，并在 `tests/e2e/electron-e2e.cjs` 中补充 `1512×982` M1 MacBook Pro 视口下的实际字号、控件尺寸与顶栏零重叠端到端校验。

## v0.4.3 (2026-12-03)

**English**
- **Improved**: When a polished sentence has already been saved to the Library without an explanation and you later generate **Explain Changes**, the footer action now switches to **Update with Notes** (and re-copying/replacing also syncs it) so the explanation is merged into the existing Library record in place—preserving its timestamp and star status without creating duplicate entries or showing an "Already saved" blocker.
- **Testing**: Added `tests/features/corpus-explanation-sync.test.tsx` and expanded `tests/e2e/electron-e2e.cjs` to verify saving before explanation, generating notes, updating the Library entry in place without duplicates, and expanding the synced notes in History.

**中文**
- **优化**：当润色结果已在未生成解析时加入语料库，后续再点击 **润色分析和解释** 后，底部按钮会自动切换为 **连同解析更新**（再次复制或替换也会自动同步），点击即可将润色解析原地合并更新到原有语料记录中，保留原时间戳与收藏状态，不再错误拦截为“该条内容已在语料库中”，也不会产生重复记录。
- **测试**：新增 `tests/features/corpus-explanation-sync.test.tsx` 功能测试，并在 `tests/e2e/electron-e2e.cjs` 中补充“先入库 → 生成解析 → 原地更新 → 语料库展开查看解析”的端到端校验。

## v0.4.2 (2026-12-03)

**English**
- **Improved**: Widened the main dashboard content column cap (Playground, History, and Review) from `820px` to `1120px` with synchronized header alignment (`calc(50% - 560px)`) and widened the Settings sheet from `780px` to `880px`, giving maximized and fullscreen windows on Windows and macOS noticeably better screen utilization while keeping comfortable single-column readability and macOS traffic-light clearance.
- **Testing**: Added `tests/features/widescreen-layout.test.tsx` and expanded `tests/e2e/electron-e2e.cjs` with `1600×900` widescreen geometry & header-alignment verification.

**中文**
- **优化**：将主工作台内容区（工作台、语料库、复盘）最大宽度上限由 `820px` 放宽至 `1120px`，并同步调整顶部导航栏对齐计算（`calc(50% - 560px)`），同时将设置弹窗最大宽度由 `780px` 放宽至 `880px`，显著改善 Windows 与 macOS 全屏/最大化窗口下的宽屏利用率，兼顾单栏阅读舒适度与 macOS 交通灯避让。
- **测试**：新增 `tests/features/widescreen-layout.test.tsx` 功能测试，并在 `tests/e2e/electron-e2e.cjs` 中补充 `1600×900` 宽屏视口下的宽度与顶栏对齐校验。

## v0.4.1 (2026-12-02)

**English**
- **Fixed**: Completed end-to-end localization for **Writing Review (`ReviewView`)** across English, Japanese, and Korean—demo review reports (Top Issues, Phrasebook blue `scenario` badges & tips, Next Focus suggestions, period label, and model badge) now dynamically switch to the active UI language immediately, while historical real-AI reports generated in another language display a mismatch banner with a 1-click regenerate button.
- **Fixed**: Replaced `*Zh`-suffixed JSON keys (`diagnosisZh`, `tipZh`, `whyZh`, `usageZh`) in LLM prompts with language-neutral keys (`diagnosis`, `tip`, `why`, `usage`) plus explicit output-language rules while keeping backward-compatible parsing, preventing real LLMs from defaulting to Chinese when UI is set to English, Japanese, or Korean.
- **Fixed**: Completed full-app localization audit across History seed records, Settings built-in provider names & glossary notes, HonePanel quick-tweak instructions, latency suffixes, LLM/IPC/updater error & status diagnostics, and web-fallback messages.
- **Testing**: Expanded `tests/features/i18n-and-theme.test.tsx` and `tests/e2e/electron-e2e.cjs` to verify Review, History, Settings, prompts, and updater diagnostics across all 4 locales with zero stray Chinese in English/Korean modes.

**中文**
- **修复**：彻底补齐 **复盘页（`ReviewView`）** 在英语、日语、韩语下的完整本地化——体验模式复盘报告中的高频问题、个人常用句库（含蓝色场景标签 `scenario` 与使用提示）、下周重点改进建议、周期与模型标签均会随界面语言实时切换；若是历史真实 AI 生成的跨语言复盘报告，则会展示语言提示条并支持一键按当前语言重新生成。
- **修复**：将 AI 提示词中的 `*Zh` 后缀 JSON 字段（`diagnosisZh`、`tipZh`、`whyZh`、`usageZh`）升级为语言中性键名（`diagnosis`、`tip`、`why`、`usage`）并强化输出语言约束（同时向后兼容解析历史字段），避免真实大模型在非中文界面下仍倾向输出中文。
- **修复**：全面排查并补齐语料库内置示例记录、设置页内置模型商名称与默认术语表备注、快捷微调指令（更短/更柔和/更直接）、耗时标注、模型测速/拉取列表提示、IPC 与自动更新错误文案的多语言支持。
- **测试**：扩充 `tests/features/i18n-and-theme.test.tsx` 与 `tests/e2e/electron-e2e.cjs`，覆盖复盘/语料库/设置/Prompt/更新诊断的 4 语种校验，确保英语与韩语模式下无残留中文。

## v0.4.0 (2026-12-02)

**English**
- **Added**: Full multilingual support for **Simplified Chinese (`zh-CN`)**, **English (`en`)**, **Japanese (`ja`)**, and **Korean (`ko`)** with a compact language switcher right on the main header bar and a synchronized selector in Settings. Switching language instantly updates the workspace, floating selection capsule/popover, native Electron menus (tray, macOS app menu, context menu), static samples, and AI outputs (tips, explanations, summaries, reviews, and default translation target language) while strictly keeping same-language polishing intact.
- **Added**: Complete 3-way **Dark Mode** (`System` / `Light` / `Dark`) with a quick theme switcher on the main header and synchronized segmented control in Settings, updating Tailwind dark tokens, frosted glass surfaces, diff highlights, popover windows, Electron `nativeTheme.themeSource`, and native window `backgroundColor` without flicker.
- **Testing**: Added `tests/features/i18n-and-theme.test.tsx` and expanded `tests/e2e/electron-e2e.cjs` to verify zero header overlap and zero horizontal overflow across all 4 languages plus dark/light computed surfaces at both `1020×740` and `820×600`.

**中文**
- **新增**：完整多语言支持，覆盖 **简体中文**、**English（英语）**、**日本語（日语）** 与 **한국어（韩语）**，可在主界面顶栏右侧一键自由切换（并与设置页同步）。切换后实时同步主工作台、划词悬浮胶囊/面板、系统托盘与右键菜单、内置示例以及 AI 辅助输出（润色批注、纠错解析、长文总结、复盘报告及翻译默认目标语），同时严格保持“同语种润色”核心原则不变。
- **新增**：三态 **深色模式**（跟随系统 / 浅色 / 深色），支持在主界面顶栏与设置面板快捷切换，全面适配暗色画布、磨砂玻璃卡片、Diff 差异高亮、悬浮窗以及 Electron `nativeTheme` 与原生窗口底色，切换与启动均无白屏闪烁。
- **测试**：新增 `tests/features/i18n-and-theme.test.tsx` 功能测试，并在 `tests/e2e/electron-e2e.cjs` 中加入 4 语种布局防重叠/防溢出校验及深浅色计算样式校验（覆盖 `1020×740` 与 `820×600` 视口）。

## v0.3.21 (2026-12-02)

**English**
- **Fixed**: Resolved update check failures (`HTTP 403`) on both Windows and macOS caused by GitHub's unauthenticated REST API rate limit combined with Electron `net.fetch` returning an empty `res.url` in the web fallback. Update checks now prioritize rate-limit-free GitHub web endpoints (`releases/latest` JSON → `net.request` HEAD redirect → HTML `og:url` → `releases.atom` → REST API fallback) and resolve real platform installers via `expanded_assets`.
- **Fixed**: Switched Windows installer launch from raw `spawn` to `shell.openPath` (`ShellExecuteW`) for reliable UAC/SmartScreen handling, prevented `.blockmap` files from matching as `.exe` installers, added zero-byte download validation, and auto-retry update checks when opening Settings after an earlier check error.
- **Testing**: Added `tests/features/updater.test.tsx` and real Electron `net.fetch`/`net.request` updater checks in `tests/e2e/electron-e2e.cjs`.

**中文**
- **修复**：彻底修复 Windows 与 macOS 端检查更新报错 `HTTP 403` 且首页不显示更新提示的问题——原实现优先请求易触发 60 次/小时限流的 GitHub REST API，且降级逻辑依赖的 Electron `net.fetch` `res.url` 恒为空字符串导致降级必败；现改为优先走免 API 限流的多级通道（`releases/latest` JSON → `net.request` HEAD 重定向 → 页面 `og:url` → `releases.atom` → REST API 兜底），并通过 `expanded_assets` 精确匹配对应平台安装包。
- **修复**：Windows 安装包启动方式改为 `shell.openPath`（兼容 UAC 提权与 SmartScreen），避免 `.blockmap` 误匹配为安装包、新增空包校验，并在启动检查失败后打开设置时自动重试检查更新。
- **测试**：新增 `tests/features/updater.test.tsx` 功能测试并在 `tests/e2e/electron-e2e.cjs` 中加入真实 Electron `net` 模块重定向与版本解析测试。

## v0.3.20 (2026-12-02)

**English**
- **Added**: Built-in presets for four fast, direct-connect Chinese LLM providers—**SiliconFlow (硅基流动)**, **Volcengine Doubao Ark (火山引擎)**, **Alibaba Cloud DashScope (阿里云百炼)**, and **Zhipu BigModel (智谱)**—with automatic state migration so existing users receive the new providers without losing saved keys or custom endpoints.
- **Improved**: Redesigned the Settings provider manager into a balanced fixed-height (`388px`) scrollable list with **全部 / 国内直连 / 国际·本地** region filters, pinned **新增自定义模型** button, and uniform fixed-width task-routing dropdowns so 12+ providers stay cleanly aligned with zero overflow or height mismatch.
- **Testing**: Added `tests/features/domestic-providers.test.tsx` and real Electron E2E Settings geometry checks (`tests/e2e/electron-e2e.cjs`) verifying provider list/editor alignment and task-routing dropdown alignment at both `1020×740` and `820×600`.

**中文**
- **新增**：内置四家国内免代理高速模型提供商预设——**硅基流动 (SiliconFlow)**、**火山引擎 (豆包 Ark)**、**阿里云百炼 (DashScope)** 与 **智谱 BigModel**，并支持老用户配置自动无感合并，不丢失已有密钥与自定义模型。
- **优化**：重排「模型提供商管理」与「分场景模型路由」布局——左侧升级为与右侧编辑卡片等高（`388px`）的可滚动列表，新增「全部 / 国内直连 / 国际/本地」筛选与底部固定「新增自定义模型」按钮，并统一分场景路由下拉框宽度，避免提供商增多后出现高度错位或选项挤压。
- **测试**：新增 `tests/features/domestic-providers.test.tsx` 功能测试并在 `tests/e2e/electron-e2e.cjs` 中加入真实 Electron 设置页几何对齐校验（覆盖 `1020×740` 与 `820×600` 视口）。

## v0.3.19 (2026-12-01)

**English**
- **Improved**: Switching to the **翻译** (Translate) or **总结** (Summarize) tab no longer auto-triggers generation; both modes now wait in a clean ready state until you explicitly click the **翻译** or **总结** action button.
- **Testing**: Added `tests/features/manual-trigger-modes.test.tsx` and updated regression tests to cover manual-trigger translate/summarize behavior.

**中文**
- **优化**：切换至「翻译」或「总结」标签页时不再自动触发模型生成，等待你确认原文并手动点击对应的「翻译」或「总结」按钮后再开始处理。
- **测试**：新增 `tests/features/manual-trigger-modes.test.tsx` 新特性用例并更新回归测试，验证切换标签不自动触发、点击对应按钮后才生成。

## v0.3.18 (2026-12-01)

**English**
- **Improved**: Converted the default workspace sample sentence, all 4 tone variants (`Natural`, `Polite`, `Formal`, `Concise`), and its analysis explanations into local static presets (`SAMPLE_POLISH_RESULT` & `SAMPLE_POLISH_EXPLANATIONS`), eliminating automatic LLM API calls and token usage on app startup while preserving live polishing whenever you explicitly click **润色**.
- **Testing**: Added `tests/features/static-sample-preset.test.tsx` and expanded the Electron E2E suite to assert zero-API-call startup and instant 4-tone preset switching.

**中文**
- **优化**：将主窗口工作台默认示例句、对应的 4 种口吻（`Natural` / `Polite` / `Formal` / `Concise`）以及润色解析全部改为本地静态预置（`SAMPLE_POLISH_RESULT` 与 `SAMPLE_POLISH_EXPLANATIONS`），每次打开应用不再自动发起实时模型请求或消耗额度，切换 4 种口吻瞬间展示；仅在手动点击「润色」或输入新内容润色时才调用模型。
- **测试**：新增 `tests/features/static-sample-preset.test.tsx` 新特性用例并扩展 Electron E2E 用例，验证启动零请求与 4 种静态口吻瞬切。

## v0.3.17 (2026-12-01)

**English**
- **Fixed**: Decoupled the 4-tone polish output (`DiffView`, tone switching, secondary tweaks, explanations, and corpus saves) from live unsubmitted edits in the original draft box (`原文草稿`), so newly typed text never appears inside the 4-tone results until you explicitly click **润色**.
- **Fixed**: Replaced the competing flex-grow height on the playground draft input card with a fixed viewport-clamped `shrink-0` container (`h-[clamp(164px,22vh,220px)]`) and kept the 4-tone segmented bar continuously mounted during loading, eliminating the layout jump where the draft box suddenly expanded and pushed the 4-tone bar downward while polishing.
- **Improved**: Reordered the mode bar consistently across the workspace, popover, floating capsule, and history filters to **润色 → 翻译 → 快回 → 总结**.
- **Testing**: Added a permanent automated test suite covering new features (`tests/features`), full regressions (`tests/regression`), and real Electron layout/geometry E2E checks (`tests/e2e/electron-e2e.cjs`) runnable via `npm run test:all`.

**中文**
- **修复**：将四种口吻输出区（差异对比、口吻切换、二次微调、润色解析与入库保存）与「原文草稿」实时输入解耦，未点击「润色」前新输入的草稿内容不再自动出现在下方四种口吻结果中。
- **修复**：将工作台「原文草稿」卡片由弹性伸缩高度改为稳定的 `shrink-0` 视口自适应高度（`h-[clamp(164px,22vh,220px)]`），并在润色加载期间保持四种口吻切换栏常驻，彻底消除点击「润色」时草稿框突然变大把口吻栏向下挤、完成后又回弹的布局抖动问题。
- **优化**：统一调整工作台、浮窗、悬浮胶囊及语料库筛选栏的功能顺序为 **润色、翻译、快回、总结**。
- **测试**：沉淀长期自动化测试套件（`tests/features` 新特性测试、`tests/regression` 完整回归测试与 `tests/e2e/electron-e2e.cjs` 真实 Electron 布局与交互测试），支持通过 `npm run test:all` 一键执行。

## v0.3.16 (2026-12-01)

**English**
- **Fixed**: Replaced the absolutely-positioned top navigation bar with a 3-column responsive CSS grid (`minmax(max-content,1fr) auto minmax(max-content,1fr)`) and shortened the header update button label to `更新` (keeping the exact version in hover tooltip and Settings) so the update button never overlaps the `复盘` tab at any window size.

**中文**
- **修复**：将主窗口顶栏由绝对定位改为三列自适应 Grid 布局，并将顶部更新按钮文案精简为「更新」（具体版本号仍可通过悬停提示与设置页查看），彻底解决窗口缩放时更新按钮与「复盘」标签重叠的问题。

## v0.3.15 (2026-12-01)

**English**
- **Fixed**: Passed `skipTransformProcessType: true` to `setVisibleOnAllWorkspaces` on macOS so creating or showing the floating popover no longer transforms the app into a UIElement process and hides the Hone Dock icon.

**中文**
- **修复**：在 macOS 浮窗调用 `setVisibleOnAllWorkspaces` 时传入 `skipTransformProcessType: true`，修复打开应用约 1.5 秒后或唤起浮窗时 Hone 图标从 Dock 栏消失的问题。

## v0.3.14 (2026-12-01)

**English**
- **Fixed**: Auto-hide the popover in capsule mode on blur (with grace-window, text-replacement, and context-menu guards), enabled macOS floating visibility over fullscreen Spaces, and added `show: false` on the dashboard window to prevent startup flash.
- **Improved**: Added native right-click context menus (undo/redo/cut/copy/paste/select-all) to both dashboard and popover windows, and made the capsule "Polish" tone submenu toggleable via dedicated chevron click and `↓`/`↑` keyboard navigation.
- **Improved**: Enhanced desktop accessibility and cross-platform polish—upgraded secondary text contrast to `#71717A`, added settings modal ARIA semantics with focus trapping and restoration, unified global `:focus-visible` rings, removed the duplicate settings heading, scoped header `app-drag` to macOS, and aligned switch accent color to platform conventions (green on macOS, blue on Windows).

**中文**
- **修复**：补全胶囊态浮窗失焦自动收起（带防误触宽限、替换原文保护与右键菜单保护），支持 macOS 全屏 Space 场景下的浮窗置顶显示，并为主窗口补全 `show: false` 避免启动白屏闪烁。
- **优化**：为主窗口与浮窗补充原生中文右键上下文菜单（撤销/重做/剪切/复制/粘贴/全选），并将胶囊「润色」按钮拆分为主操作与独立下拉箭头，支持点击和 `↓`/`↑` 键盘切换 4 种口吻子菜单。
- **优化**：全面提升可访问性与跨平台一致性——强化弱文字对比度至 `#71717A`，为设置弹层补全 `dialog` ARIA 语义、焦点循环与关闭回焦，统一全局 `:focus-visible` 焦点环，去除设置页重复标题，仅在 macOS 启用顶部 `app-drag`，并按平台区分开关激活色（macOS 绿色 / Windows 蓝色）。

## v0.3.13 (2026-12-01)

**English**
- **Fixed**: Hardened "Replace Selected Text" (`替换原文` / `粘贴回复`) on macOS by tracking the exact source process PID and bundle ID (`System Events` `unix id` + bundle ID fallback) instead of `tell application "<processName>"`, fixing focus return and in-place replacement in apps like Microsoft Teams, VS Code, Slack, and Chrome.
- **Fixed**: Verified target window focus before pasting and extended clipboard restore timing on both macOS and Windows (`AttachThreadInput` + `FocusWindow` on Windows), preventing silent paste failures in rich-text and WebView editors.

**中文**
- **修复**：重构 macOS「替换原文 / 粘贴回复」切回机制，改为记录来源应用的精确进程 PID 与 Bundle ID（通过 `System Events` 按 `unix id` 置前并以 Bundle ID 兜底），修复 Microsoft Teams、VS Code、Slack、Chrome 等进程名与应用名不一致时无法切回输入框并替换选中文本的问题。
- **修复**：在 macOS 与 Windows（引入 `AttachThreadInput` + `FocusWindow`）粘贴前校验目标窗口已实际获得焦点，并延长富文本/WebView 编辑器的剪贴板恢复等待时间，确保在任意应用输入框内稳定完成原文替换。

## v0.3.12 (2026-12-01)

**English**
- **Improved**: Upgraded all 4 polish & quick-reply tone rules into a structured communication framework (Classic Style for `Natural`, Level 2 Politeness Theory + Softeners for `Polite`, Structured Business Register for `Formal`, and Smart Brevity 30–50% compression for `Concise`) so each tone produces a clearly distinct voice.
- **Improved**: Upgraded the secondary refinement action「更委婉一点」to Level 3 Deep Politeness (warm check-in/advance notice, light preventative apology, high-consideration phrasing, and proactive reassurance), and scoped the "no polish needed" passthrough strictly to `Natural` tone.

**中文**
- **优化**：基于经典沟通与写作框架重构 4 种口吻规则（`Natural` 对话式自然写作、`Polite` Level 2 礼貌理论与柔化器、`Formal` 专业书面语域、`Concise` Smart Brevity 压缩 30%–50%），明显拉开各口吻语气区分度。
- **优化**：将二次微调「更委婉一点」升级为 Level 3 深度委婉（增加温暖开场/提前报备、预防性致歉缓冲与主动承接安抚），并将「原文已自然则不改动」的判定限定在 `Natural` 档位，确保切换其他口吻时充分改写。

## v0.3.11 (2026-12-01)

**English**
- **Fixed**: Dynamically scaled `max_tokens` (up to `8192`) for long texts and reasoning models, and guarded against empty model outputs so long translations no longer render blank and polish no longer marks the entire original text as deleted.
- **Improved**: Added explicit "already natural — no polish needed" handling (`无需润色 · 原文已很自然`) when the polished text matches the original, with clearer prompt guidance and clean non-diff display.

**中文**
- **修复**：按输入长度动态提升长文本与思考模型的 `max_tokens`（最高 `8192`），并增加空输出拦截与明确错误提示，修复长文本翻译结果空白以及润色返回空串时全文被标红删除的问题。
- **优化**：润色结果与原文一致时自动显示「无需润色 · 原文已很自然」提示并直接展示原文，同时优化润色提示词引导模型对已流畅的句子不做冗余改写。

## v0.3.10 (2026-11-30)

**English**
- **Improved**: Upgraded Polish and Polish Explanation to automatic same-language polishing across all scenarios (everyday chat, social posts, notes, articles, emails, and workplace communication)—automatically detecting English, Chinese, Japanese, Korean, and other languages and polishing strictly in the original language without translating.
- **Improved**: Added CJK-aware multilingual tokenization (`Intl.Segmenter`) to `DiffView` so diff highlights work cleanly at the word/phrase level for Chinese, Japanese, Korean, and mixed-language text as well as English.
- **Improved**: Updated tone descriptions and demo-mode polish fallback to match all-scenario, same-language polishing.

**中文**
- **优化**：将「润色」与「润色分析解释」升级为全场景同语种自动润色（覆盖日常聊天、社媒、笔记、文章、邮件与职场沟通）——自动识别英文、中文、日文、韩文及其他语言，严格按原文语种润色而不再误翻成其他语言。
- **优化**：为对比差异视图（`DiffView`）新增基于 `Intl.Segmenter` 的多语种分词对比，中文、日文、韩文及中英混排也能精准按词/短语高亮差异。
- **优化**：同步更新口吻说明与体验模式兜底逻辑，全面适配全场景同语种润色体验。

## v0.3.9 (2026-11-30)

**English**
- **Improved**: Both the macOS install script (`scripts/install-latest-mac.sh`) and the in-app macOS updater now automatically re-sign `Hone.app` with a local `Hone Local Sign` code-signing identity when present, giving the app a stable Designated Requirement so macOS Accessibility permissions persist across updates without needing to re-toggle Hone.

**中文**
- **优化**：macOS 本地安装脚本（`scripts/install-latest-mac.sh`）与应用内一键更新流程现在会自动检测本机 `Hone Local Sign` 代码签名证书并在安装后自动重签，使 `Hone.app` 拥有稳定的签名标识，后续更新不再导致 macOS「辅助功能」权限失效。

## v0.3.8 (2026-11-30)

**English**
- **Improved**: Made the Workspace input editor and main output cards vertically responsive when the app window is stretched taller, eliminating the large empty gap above the footer bar.
- **Improved**: Pinned Settings save confirmation notices as a floating bottom-center toast inside the Settings sheet so feedback is always visible regardless of scroll position or window height.
- **Improved**: Added tactile press, brief saving spinner, and animated emerald `已保存` confirmation states to Settings save buttons so every save click gives immediate visual feedback.

**中文**
- **优化**：工作台原文输入框与主结果卡片支持随窗口拉高自适应纵向延展，消除拉长窗口后底部出现大块空白的问题。
- **优化**：将设置页保存提示改为固定悬浮在设置弹窗底部居中的 Toast，不再固定在滚动内容最顶部，滚动到任意位置点击保存都能清晰看到提示。
- **优化**：为设置页保存按钮新增按压反馈、短暂「保存中」加载态及绿色勾选「已保存」动效，每次点击保存均有明确动画与提示反馈。

## v0.3.7 (2026-11-30)

**English**
- **Changed**: Removed macOS Keychain (`safeStorage`) access completely so launching Hone or saving API keys never triggers system Keychain password prompts. API keys are stored locally in an owner-only (`0600`) file with write-only UI handling.

**中文**
- **调整**：彻底移除对系统钥匙串（`safeStorage`）的读取与写入，首次安装和每次启动都不会再弹出 macOS 钥匙串密码授权框；API Key 改由本机仅当前用户可读（`0600`）的独立文件保存，界面仍保持只写不回显。

## v0.3.6 (2026-11-30)

**English**
- **Fixed**: Disabled Electron's `EnableCookieEncryption` fuse and cached masked API key hints/decrypted keys in memory so macOS no longer prompts for Keychain password on startup (API keys remain encrypted at rest via `safeStorage`).

**中文**
- **修复**：关闭非必需的 `EnableCookieEncryption` 熔断，并将脱敏 Key 提示与会话内解密结果缓存，消除 macOS 每次启动弹出钥匙串密码授权框的问题（API Key 仍保持 `safeStorage` 加密存储）。

## v0.3.5 (2026-11-30)

**English**
- **Fixed**: Fixed macOS global-shortcut text capture failing silently on Chrome / Chinese IME (`key code 8` with modifier-release settle delay and retry, plus `key code 9` for paste).
- **Fixed**: Detected missing/stale macOS Accessibility permission after app updates and displayed an actionable banner in the popover with one-click **Open Accessibility Settings** and **Paste Clipboard** recovery buttons.
- **Fixed**: Fixed capsule bar `Polish` button click race (clicking now immediately runs the recommended tone instead of collapsing the hover submenu) and removed Electron's default macOS `Cmd+Shift+R` Force Reload menu binding that conflicted with Hone's global shortcut.

**中文**
- **修复**：修复 macOS 全局快捷键划词后原文为空、功能按钮置灰的问题：改用物理键码 `key code 8/9`（兼容中文输入法）、增加修饰键释放等待与自动重试，避免与 Chrome `Cmd+Shift+C` 冲突。
- **修复**：自动检测 macOS「辅助功能」权限未开启或更新后失效，在浮窗内明确提示并提供一键**打开辅助功能设置**与**粘贴剪贴板**恢复按钮。
- **修复**：修复胶囊条点击「润色」与悬停展开菜单冲突导致点击无反应的问题，并移除 macOS 默认菜单中与全局快捷键冲突的 `Cmd+Shift+R` 强制刷新绑定。

## v0.3.4 (2026-11-30)

**English**
- **Security**: Upgraded Electron runtime from `34.x` to `45.5.0` to pick up upstream Chromium/Node security fixes (`S3`).
- **Security**: Enabled `@electron/fuses` at package time (`RunAsNode=false`, `EnableNodeOptionsEnvironmentVariable=false`, `EnableNodeCliInspectArguments=false`, `EnableCookieEncryption=true`, `EnableEmbeddedAsarIntegrityValidation=true`, `OnlyLoadAppFromAsar=true`) on both macOS and Windows.

**中文**
- **安全**：将 Electron 运行时从 `34.x` 升级至最新稳定版 `45.5.0`，同步上游 Chromium 与 Node.js 安全修复（`S3`）。
- **安全**：接入 `@electron/fuses` 打包期安全熔断（关闭 `RunAsNode`、`NODE_OPTIONS` 与 CLI inspect 调试参数，开启 Cookie 加密、ASAR 完整性校验及仅从 ASAR 加载应用），同时覆盖 macOS 与 Windows。

## v0.3.3 (2026-11-30)

**English**
- **Security**: Hardened the auto-updater (`S1`): bound downloads to verified GitHub Release metadata, enforced HTTPS & GitHub host allowlists, strict asset filename validation, static `argv`-based macOS update script (eliminating shell interpolation), rollback-safe `.app` swap, and size/timeout/backpressure limits.
- **Security**: Hardened IPC & renderer boundaries (`S2`, `S5`, `S6`): validated IPC sender/frame identity, prevented saved API keys from being sent to modified `baseUrl` targets, restricted `openExternal` to `http(s):`, added CSP & navigation guards, enforced `0600` file permissions with atomic JSON writes, and refused silent plaintext API key fallback when OS encryption is unavailable.
- **Fixed**: Fixed privacy masking across all prompt fields including Weekly Review (`S4`) with a unified collision-free placeholder allocator (`F1`), prevented stale clipboard leaks and leftover markers (`F2`), prevented async Weekly Review from overwriting concurrent saves (`F3`), added request/stream timeouts (`F4`), and fixed Weekly Review sample count display (`F5`).

**中文**
- **安全**：全面加固自动更新器（`S1`）：主进程绑定已校验的官方 GitHub Release 元数据，强制 HTTPS 与域名白名单、严格校验文件名与路径、改用固定脚本 `argv` 传参（彻底消除 Shell 注入）、支持 macOS 回滚式替换，并增加下载体积上限、超时与背压控制。
- **安全**：加固 IPC 与存储边界（`S2`、`S5`、`S6`）：校验 IPC 发送方窗口与主 Frame 来源、禁止将已存 API Key 发送至非绑定 `baseUrl`、`openExternal` 仅放行 `http(s):`、添加 CSP 与导航拦截；状态与密钥文件改为 `0600` 权限与原子写入，加密不可用时拒绝静默明文落盘。
- **修复**：补齐复盘与全字段脱敏覆盖（`S4`）并统一防碰撞占位符分配器（`F1`）；修复选区捕获失败误发旧剪贴板与空剪贴板残留标记（`F2`）；修复异步复盘覆盖并发新增记录（`F3`）；为模型与流式请求补充总超时与空闲超时（`F4`）；修正复盘样本数展示（`F5`）。

## v0.3.2 (2026-11-30)

**English**
- **Improved**: Slimmed and restructured polish, reply, translate, and summarize system prompts by ~40–55% with 100% static prefixes to maximize DeepSeek / LLM Prompt Cache hits and lower Time-to-First-Token (TTFT).
- **Improved**: Detected translation language direction locally and removed the `DIR:` header line so translated tokens stream onto the screen from the very first token.
- **Added**: Displayed real-time TTFT and total latency (`首字 X.Xs · 共 X.Xs`) alongside the active model in the footer for transparent performance visibility.

**中文**
- **优化**：精简润色、回复、翻译与总结的系统提示词约 40–55%，并将动态上下文（应用来源、目标口吻）移出系统提示词，使 DeepSeek 等模型的前缀缓存命中率提升至 100%，降低首字延迟（TTFT）与 Token 消耗。
- **优化**：翻译改为本地瞬间判断中英方向并移除首行 `DIR:` 协议，首个 Token 返回即刻流式上屏。
- **新增**：在结果底部实时展示首字耗时与总耗时（如 `首字 0.7s · 共 1.5s`），直观区分模型速度与网络耗时。

## v0.3.1 (2026-11-30)

**English**
- **Docs**: Polished both Chinese (`README.md`) and English (`README.en.md`) documentation for clearer, more natural, and respectful product copy following Humanizer-zh editing principles.

**中文**
- **文档**：参考 Humanizer-zh 规范重新润色中英文 README（`README.md` 与 `README.en.md`），去除生硬的翻译腔与说教感，使产品介绍更自然、清晰、克制。

## v0.3.0 (2026-11-30)

**English**
- **Added**: Real-time SSE streaming output across Polish, Quick Reply, Summarize, and Translate for OpenAI-compatible (DeepSeek, OpenAI, Kimi, MiniMax, Ollama, Copilot), Anthropic, and Gemini providers—plus simulated streaming in Demo Mode—so results appear immediately from the first token.
- **Added**: **Quick Reply** mode (`快回`) accessible from the floating capsule bar (`R`), top segmented control, and Summarize action bar. Paste or capture an incoming message, type a short reply intent in Chinese or English (or tap one of 5 quick-intent presets), and stream a context-aware English reply across 4 tones (`1`–`4`) with one-click refinements and Corpus archiving.

**中文**
- **新增**：全模式实时流式输出（Streaming），支持润色、快回、总结、翻译四大场景，兼容 OpenAI 协议（DeepSeek / OpenAI / Kimi / MiniMax / Ollama / Copilot）、Anthropic 与 Gemini SSE 流式接口（体验模式亦同步支持），大幅降低首字等待感。
- **新增**：**语境快回（Quick Reply）** 模式，支持从划词胶囊条（快捷键 `R`）、顶部模式栏及长邮件总结底部一键进入；输入简短中文/英文回复意图或点选 5 个高频快捷意图，即可结合对方上下文实时生成 4 种口吻（`1`–`4`）的地道英文回复，支持二次微调、原地粘贴及存入语料库。

## v0.2.21 (2026-11-30)

**English**
- **Improved**: Unified the top bar and all three main views (Workspace, Corpus, and Review) onto a single `820px` centered grid so the brand lockup, right-side controls, and page content stay cleanly aligned with zero layout shift when switching tabs.

**中文**
- **优化**：将顶部栏与「工作台」「语料库」「复盘」三个主视图统一为 `820px` 居中单栏栅格，使左上角 Logo、右侧控件与下方内容卡片左右严格对齐，切换标签页时不再出现宽度跳动。

## v0.2.20 (2026-11-30)

**English**
- **Fixed**: Moved the reset-to-default button to the left of the shortcut recorder in Settings so customized and default shortcut boxes stay flush right-aligned with each other and with the preference toggles below.

**中文**
- **修复**：将设置页中的「恢复默认快捷键」按钮移至快捷键录制框左侧，确保修改快捷键后与下方默认快捷键框及开关控件保持右侧严格对齐。

## v0.2.19 (2026-11-30)

**English**
- **Improved**: Dramatically accelerated Windows shortcut capsule popup & text replacement (from 3–5s down to ~50–100ms) by pre-warming a single persistent Win32 helper process instead of spawning PowerShell and compiling `Add-Type` on every shortcut press, plus early-exit clipboard polling.

**中文**
- **优化**：大幅提升 Windows 快捷键呼出胶囊条与替换原文的响应速度（从 3–5 秒降至约 50–100 毫秒）：改为后台常驻预热单个 Win32 辅助进程并直接调用 `keybd_event`，彻底消除每次按快捷键重复冷启动 PowerShell 与编译 `Add-Type` 的开销，并改为剪贴板变更即刻返回。

## v0.2.18 (2026-11-30)

**English**
- **Docs**: Set Simplified Chinese as the default `README.md` and moved the English documentation to `README.en.md`.

**中文**
- **文档**：将默认 `README.md` 切换为简体中文介绍，并将英文文档迁移至 `README.en.md`。

## v0.2.17 (2026-11-30)

**English**
- **Fixed**: Added a rate-limit-free fallback to `github.com/releases/latest` redirect parsing when `api.github.com` returns HTTP 403 (e.g. shared corporate IP rate limits or proxy restrictions), keeping one-click update checks and downloads working reliably.

**中文**
- **修复**：当 `api.github.com` 因共享出口 IP 限流或代理策略返回 HTTP 403 时，检查更新自动降级走 `github.com/releases/latest` 网页跳转解析最新版本与安装包直链，不再受 API 限流影响。

## v0.2.16 (2026-11-30)

**English**
- **Added**: Automatic multi-provider fallback routing — when the primary model fails or is unreachable, Hone automatically prioritizes healthy providers and falls back to the next configured available model.
- **Improved**: Provider status indicators now reflect real connectivity: green for verified reachable, red for unreachable/failed, and amber for configured but untested. Passing a connection test also automatically promotes the working provider over broken/unconfigured default routes.

**中文**
- **新增**：多模型自动降级兜底机制——当首选模型不可用或请求失败时，自动优先选择已连通的模型并按序降级尝试其余已配置模型。
- **优化**：模型列表状态点真实反映连通性（绿色=连通正常、红色=无法连通、黄色=已配密钥待测试）；测试连通成功或保存可用密钥时，若默认路由指向不可用模型将自动切换至当前可用模型。

## v0.2.15 (2026-11-30)

**English**
- **Improved**: Hid the Windows installer Finish window immediately on click and delegated app launch via `explorer.exe` so clicking Finish exits instantly without stalling during AV/EDR scans.
- **Improved**: Brought the main window to the foreground on ready, eliminated redundant startup disk/DPAPI reads, and deferred the automatic update check by 2.5s for faster startup.

**中文**
- **优化**：点击 Windows 安装程序「完成」时立即隐藏安装窗口，并通过系统签名的 `explorer.exe` 异步拉起 Hone，避免杀软/EDR 扫描新程序时阻塞安装器关闭。
- **优化**：主窗口就绪后自动置顶聚焦，减少启动期重复读取配置与密钥解密，并将自动检查更新延后 2.5 秒执行以进一步加快冷启动。

## v0.2.14 (2026-11-30)

**English**
- **Fixed**: Switched LLM API requests and update checks in Electron's main process from Node's `fetch` to Electron's `net.fetch` so Windows system proxies, VPNs, and OS root certificates are automatically respected (fixes `fetch failed` errors when testing connections or fetching models on Windows).
- **Improved**: Included underlying network error causes when a request fails for clearer troubleshooting.

**中文**
- **修复**：将 Electron 主进程中的模型接口请求与更新检查从 Node 原生 `fetch` 切换为 Electron `net.fetch`，自动遵循 Windows 系统代理、VPN 与系统根证书，修复 Windows 上拉取模型与测试连通性报 `fetch failed` 的问题。
- **优化**：请求失败时附带底层网络错误原因，便于快速排查。

## v0.2.13 (2026-11-30)

**English**
- **Fixed**: Fixed a 60–90 second hang when clicking Finish / Run Hone at the end of the Windows installer by replacing the blocking `StdUtils.ExecShellAsUser` COM launch with an asynchronous launch in `build/installer.nsh`.
- **Improved**: Deferred hidden popover window pre-warming until after the main window is ready for faster cold startup on Windows.

**中文**
- **修复**：修复 Windows 安装程序最后一步点击「运行 Hone」时卡顿转圈 60–90 秒的问题（移除阻塞主线程的 `StdUtils.ExecShellAsUser` COM 调用，改为异步直接启动应用）。
- **优化**：延迟预热隐藏浮窗进程，待主窗口就绪后再初始化，加快 Windows 冷启动速度。

## v0.2.12 (2026-11-30)

**English**
- **Docs**: Expanded macOS first-launch installation instructions in `README.md` and `README.zh-CN.md` with step-by-step Terminal and Finder guidance for unnotarized builds.

**中文**
- **文档**：完善 `README.md` 与 `README.zh-CN.md` 中 macOS 首次打开未公证应用的详细图文步骤，补充终端（Terminal）打开方式与访达（Finder）操作路径。

## v0.2.11 (2026-11-30)

**English**
- **Security & Privacy**: Removed internal design, architecture, QA, and agent workflow documents from the repository and generalized the default role profile.

**中文**
- **安全与隐私**：从仓库中移除内部产品设计、架构、测试报告与 Agent 规范文档，并将默认职业背景调整为通用职场描述。

## v0.2.10 (2026-11-30)

**English**
- **Improved**: Redesigned the top-bar shortcut badge with clearer contrast, an active status indicator, and a `划词快捷键` label so the active global shortcut is immediately noticeable.
- **Fixed**: Replaced inconsistent Unicode modifier glyphs with optically matched SVG keycap icons (`⌘`, `⇧`, `⌥`, `⌃`) inside uniform-height keycaps across the header badge and Settings shortcut recorder for consistent sizing and crisp alignment.

**中文**
- **优化**：重设计顶部栏划词快捷键提示胶囊，增强边框与背景对比度、加入状态指示点与「划词快捷键」标签，让当前快捷键一目了然。
- **修复**：使用光学尺寸一致的矢量按键图标（`⌘`、`⇧`、`⌥`、`⌃`）配合统一高度的独立键帽，解决顶部提示与设置页中快捷键符号大小不一、基线未对齐的问题。

## v0.2.9 (2026-11-30)

**English**
- **Improved**: Unified the double-peck click animation across the macOS menu bar icon, Windows system tray icon, and in-app Hone logo for a consistent tactile experience everywhere.

**中文**
- **优化**：统一 macOS 菜单栏、Windows 系统托盘与 App 内 Logo 的点击交互动效，点击时均触发一致的轻啄两下动效。

## v0.2.8 (2026-11-30)

**English**
- **Added**: Interactive peck animation when clicking the menu bar / system tray icon on both macOS and Windows.
- **Improved**: Unified the new fuller, poised woodpecker logo across every surface—macOS app icon (`icon.icns`), Windows app & installer icon (`icon.ico`), in-app header logo (`WoodpeckerLogo`), web favicon, and GitHub README assets.

**中文**
- **新增**：点击 macOS 菜单栏与 Windows 系统托盘图标时触发啄木鸟轻啄交互动效。
- **优化**：全平台及 GitHub 统一替换为新版灵动饱满的啄木鸟 Logo，涵盖 macOS 应用图标（`icon.icns`）、Windows 应用与安装包图标（`icon.ico`）、App 内左上角 Logo、Favicon 及 README 展示图。

## v0.2.7 (2026-11-30)

**English**
- **Improved**: Refined the macOS menu bar tray icon to a livelier, fuller poised woodpecker silhouette optically centered within the `17pt` (`34px` @2x) Apple HIG live area on a `22pt` canvas, aligning cleanly with neighboring menu bar icons.

**中文**
- **优化**：将 macOS 菜单栏图标升级为更灵动、饱满的俯身轻啄剪影，并按 Apple HIG 规范收紧至 `17pt`（`@2x 34px`）视觉安全区居中对齐，解决此前图标偏低与姿态僵硬的问题。

## v0.2.6 (2026-11-30)

**English**
- **Fixed**: Prevented macOS window traffic-light buttons from overlapping the Hone logo, title, and slogan when resizing the window narrower, while keeping the top navigation pill centered and aligned on wide windows.

**中文**
- **修复**：修复缩小窗口时 macOS 左上角红黄绿窗口按钮与 Hone Logo、标题及 Slogan 重叠的问题，同时在大窗口下保持与工作台左对齐、导航胶囊始终居中。

## v0.2.5 (2026-11-30)

**English**
- **Improved**: Redesigned the macOS menu bar tray icon (`build/trayTemplate.png` at `22×22` and `build/trayTemplate@2x.png` at `44×44`) as a bolder, fuller woodpecker silhouette with high-contrast eye and wing cutouts so it reads crisply alongside native menu bar icons.

**中文**
- **优化**：重绘 macOS 菜单栏托盘图标（升级为标准 `22×22` / `@2x 44×44`），改用饱满的实心啄木鸟剪影搭配高对比度镂空眼睛与羽翼弧线，解决小尺寸下线条偏细、视觉偏小的问题。

## v0.2.4 (2026-11-29)

**English**
- **Windows 11**: Fixed invisible tray icon by switching to native `.ico` on Windows and `@2x` PNG template icon on macOS, added left-click tray toggle, hid the default Electron menu bar, set AppUserModelId (`com.hone.desktop`), and added single-instance lock.
- **Windows 11**: Prevented PowerShell console flashes (`windowsHide: true`), filtered out `Hone` from active app capture, and restored the previous window `HWND` via `SetForegroundWindow` before in-place paste.
- **Improved**: Platform-aware shortcut labels (`Ctrl` on Windows, `⌘` on macOS) across the tray menu, workbench footer, settings tooltip, and copy toast; added Windows 11 native font stack (`Segoe UI Variable Text` / `Microsoft YaHei UI`) and NSIS installer icons while preserving user data on upgrade.
- **Docs**: Added full QA & Windows 11 compatibility report (`docs/TEST_REPORT.md`).

**中文**
- **Windows 11 适配**：修复 Windows 托盘图标不显示问题（Windows 改用多尺寸 `icon.ico`，macOS 改用 `trayTemplate@2x.png`），支持左键点击托盘唤起窗口，隐藏默认 Electron 菜单栏，配置 `AppUserModelId` 与单实例防多开。
- **Windows 11 划词优化**：隐藏 PowerShell 后台调用窗口消除黑框闪烁，过滤 `Hone` 自身进程，并在原地回填前通过 `SetForegroundWindow` 恢复原窗口焦点。
- **体验优化**：托盘菜单、设置提示、底部栏与粘贴提示全面按系统显示 `Ctrl` / `⌘`；补充 Windows 11 原生字体栈与 NSIS 安装包新版图标，升级卸载不清理本地语料。
- **文档**：新增完整功能、界面与性能测试报告（`docs/TEST_REPORT.md`）。

## v0.2.3 (2026-11-29)

**English**
- **Improved**: Updated the Hone logo across the app icon (`.icns` / `.ico` / `.png`), menu bar tray icon, favicon, in-app header, and README preview — removed the right vertical bar and optically centered the woodpecker silhouette while keeping the click/hover pecking animation.

**中文**
- **优化**：全局更新 Hone Logo（含桌面端 `.icns` / `.ico` / `.png` 图标、系统托盘图标、Favicon、应用顶部栏与 README 预览图）：移除右侧竖线，对啄木鸟轮廓进行视觉中心校准，并保留左上角点击/悬停的啄击彩蛋动效。

## v0.2.2 (2026-11-29)

**English**
- **Improved**: Changed input label from "原始英文草稿" to language-neutral "原文草稿" (and updated placeholders) to support future multi-language input.
- **Added**: One-click Clear controls across all inputs — bottom-right subtle "清空" with 4.5s "撤销" (Undo) on multi-line textareas, and native inline `×` clear buttons on all single-line inputs.

**中文**
- **优化**：将输入框标题由「原始英文草稿」改为更通用的「原文草稿」（并去除了占位提示中的语言限定），便于后续支持多语言。
- **新增**：全量输入框支持一键清空——多行文本框右下角增加弱视觉「清空」按钮并支持 4.5 秒内「撤销」恢复，所有单行输入框右侧内嵌原生风格 `×` 清除按钮。

## v0.2.1 (2026-11-29)

**English**
- **Improved**: Replaced the built-in demo example and README preview screenshot with a reflective everyday question (`Do you ever feel we spend too much time to chase the future, and forget how to live in the present?`) under `Notes` to match Hone's minimalist tone.

**中文**
- **优化**：将内置体验示例与 README 界面预览图替换为更具生活感与哲思的日常提问（`Do you ever feel we spend too much time to chase the future, and forget how to live in the present?`），默认上下文改为 `Notes`，更贴合 Hone 克制、简洁的风格。

## v0.2.0 (2026-11-29)

**English**
- **Renamed**: Retouch is now **Hone**. App name, installer, bundle ID (`com.hone.desktop`) and GitHub repository (`beepony/hone`) are all updated.
- **Migration**: On first launch, Hone imports your corpus, reports and settings from Retouch. API keys may need to be entered again.
- **Updater**: Updating from an old `Retouch.app` installs `Hone.app` and removes the old bundle.
- **Docs**: Rewrote the README in a shorter, plainer voice for anyone who writes in English.

**中文**
- **更名**：Retouch 正式更名为 **Hone**，应用名、安装包、Bundle ID（`com.hone.desktop`）与 GitHub 仓库（`beepony/hone`）同步更新。
- **迁移**：首次启动时自动导入 Retouch 的语料、复盘报告与设置；API Key 可能需要重新填写。
- **更新**：从旧版 `Retouch.app` 更新时会安装为 `Hone.app` 并移除旧应用。
- **文档**：重写中英文 README，语言更简洁，面向所有用英文写作的人。

## v0.1.8 (2026-11-29)

**English**
- **Added**: Close (`×`) button in the top-right corner of the shortcut popover window alongside `Esc` support.
- **Fixed**: Popover footer buttons wrapping and distorting when status toasts appeared after saving to Corpus; unified single-line button height and alignment.

**中文**
- **新增**：划词快捷键浮窗右上角增加 `×` 关闭按钮，支持点击关闭或按 `Esc` 退出。
- **修复**：修复加入语料库后浮窗底部提示挤压导致按钮换行变形与排列错乱的问题，统一按钮高度与单行对齐。

## v0.1.7 (2026-11-29)

**English**
- **Improved**: Separated secondary refinement controls ("Shorter", "More Polite") inside the polished text card from a dedicated "Polish Analysis" card below it.
- **Improved**: Renamed explanation controls to "润色分析和解释" (Polish Analysis & Explanation) and moved detected issue tags (word choice, grammar, sentence structure, tone) into the standalone analysis card.

**中文**
- **优化**：将二次微调（「更短一点」「更委婉一点」）与解析能力拆分：微调与复制保留在润色文本卡片内，下方新增独立的「润色解析」卡片。
- **优化**：将原句问题标签（用词、语法、句式、语气等）与核心批注归入独立「润色解析」区，并将详细解析入口更名为「润色分析和解释」。

## v0.1.6 (2026-11-29)

**English**
- **Improved**: Removed prototype demo buttons ("Teams Sample", "Long Email Sample", and "Preview Capsule Bar") from the workbench input header for a cleaner workspace.

**中文**
- **优化**：移除工作台输入框顶部的演示按钮（`Teams 示例`、`长邮件示例`、`预览胶囊条`），界面更简洁，避免误触消耗 Token。

## v0.1.5 (2026-11-29)

**English**
- **Improved**: Polish now generates only the Natural tone by default for faster response and lower token usage; Polite / Formal / Concise tones are generated on demand when selected and cached.
- **Added**: "Add to Corpus" button in both the shortcut popover and workbench across Polish, Translate, and Summarize modes, with live sync to the main window.
- **Improved**: Redesigned Corpus with date-grouped timeline view and category filters (All / Polish / Translate / Summarize), replacing tone filters.

**中文**
- **优化**：润色默认仅生成「自然地道」口吻，大幅提升响应速度并节省 Token；点击委婉、正式、简明时再实时按需生成并缓存。
- **新增**：划词快捷键浮窗与工作台的润色、翻译、总结均支持一键「加入语料库」，并实时同步到主窗口。
- **优化**：语料库改为按加入时间线分组展示，去掉口吻筛选，改为按「全部 / 润色 / 翻译 / 总结」分类查看。

## v0.1.4 (2026-11-29)

**English**
- **Added**: Version & Updates section in Settings and a one-click Update button on the home top bar to download, install, and relaunch new releases automatically.
- **Fixed**: App failing to quit via `⌘Q`, menu bar, or Dock on macOS due to missing `before-quit` state handling.

**中文**
- **新增**：在设置中增加版本与更新信息，并在首页顶栏检测到新版本时显示「更新」按钮，支持一键下载、安装并重启。
- **修复**：修复打开应用后通过 `⌘Q`、菜单栏或程序坞点击退出时无法正常退出的问题。

## v0.1.3 (2026-11-29)

**English**
- **Security**: Enforced write-only API key storage — removed plaintext reveal IPC and UI; saved keys now only display a masked hint (`sk-••••1234`) with a Replace option.

**中文**
- **安全加固**：API Key 升级为严格只写模式，移除明文读取通道与查看按钮；已保存密钥仅显示掩码（`sk-••••1234`）并提供「更换」入口。

## v0.1.2 (2026-11-29)

**English**
- **Improved**: Preserved workbench state when switching tabs (Corpus / Review / Workbench) and cached results per input to avoid unnecessary token usage.
- **Improved**: Moved the Copy button directly inside Polish, Summarize, and Translate result cards with instant copied feedback.
- **Improved**: Moved "+ Add Custom Model" to a compact button at the bottom of the provider list and added masked API key display.
- **Fixed**: Migrated legacy configs so "Auto-mask before sending" defaults to Off as labeled.

**中文**
- **优化**：切换「语料库 / 复盘 / 工作台」时保留已有润色、总结与翻译结果，避免重复生成浪费 Token。
- **优化**：将「复制」按钮移入润色、总结、翻译各自的结果卡片内，并增加即时「已复制」反馈。
- **优化**：将「新增自定义模型」移至提供商列表底部并改为紧凑样式；已保存 API Key 默认显示掩码。
- **修复**：修正旧版本配置升级后「发送前自动脱敏」仍默认开启的问题。

## v0.1.1 (2026-11-29)

**English**
- **Added**: Live model list fetching from provider APIs in Settings.
- **Fixed**: Automatically exit Demo Mode after saving a real API key (or Ollama config) and updated default DeepSeek models.

**中文**
- **新增**：模型设置支持一键实时拉取各厂商最新可用模型列表。
- **修复**：保存真实 API Key 后自动退出体验模式，并更新 DeepSeek 默认模型配置。

## v0.1.0 (2026-11-28)

**English**
- **Added**: Initial cross-platform desktop release (macOS & Windows) with 4-tone English polishing, diff highlighting, grammar/idiom explanations, email summarization, and bidirectional translation.
- **Added**: Global shortcut popover capsule bar, personal writing corpus & periodic review, customizable shortcuts, and multi-provider model routing with OS keychain encryption.

**中文**
- **新增**：首个跨平台桌面版（macOS & Windows），支持 4 种职场口吻润色、词级 Diff、地道表达解析、长邮件总结与双向翻译。
- **新增**：划词悬浮胶囊条、个人写作语料库与复盘报告、自定义全局快捷键、多模型路由及系统钥匙串加密存储。
