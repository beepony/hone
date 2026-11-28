# Retouch 项目迭代与沟通决策记录

## 2026-11-28 — Phase 1 MVP 规划、原型落地与体验打磨

### 1. 需求梳理与 PRD 定稿（`PRD.md`）
- **核心定位**：面向世界五百强快时尚企业 IT / Tech / 运维场景的跨平台（Windows + macOS）英文沟通助手与个人表达成长工具。
- **同类工具借鉴**：参考 RewriteBar / Raycast AI（极速悬浮替换）、DeepL Write / Wordtune（词级 Diff 高亮与快捷微调）、Grammarly Desktop（周期性写作洞察）、Apple Writing Tools（克制口吻）与 Bob / Easydict（剪贴板无痕保护）。
- **功能范围扩展**：
  - 支持**多口吻润色**（Natural / Polite / Formal / Concise）与一键替换。
  - 增加**分层式纠错与地道表达解析**（语法与时态、用词与搭配、句式与结构、语气与得体度 + 可复用句式模板），讲清“为什么这么改才正确且地道”。
  - 增加**长邮件总结（TL;DR + 要点 + Action Items）与一键双向翻译**，并与个人写作复盘语料库严格隔离。
  - 支持**可扩展多模型接入与分场景路由**：内置 DeepSeek、GitHub Copilot、Kimi、MiniMax、OpenAI (ChatGPT)、Claude、Gemini、Ollama 预设，并支持自由新增自定义 Provider。

### 2. 技术架构与 Phase 1 桌面端原型落地（`ARCHITECTURE.md`、`electron/`、`src/`）
- 基于当前开发环境与 Windows/macOS 双端快速验证需求，采用 **Electron + React 19 + TypeScript + Tailwind CSS v4** 完成可运行桌面端原型。
- 实现系统托盘常驻、无痕剪贴板取词与一键粘贴回填、本地持久化存储、`safeStorage` 系统钥匙串密钥加密，以及零门槛「体验模式（内置 IT/运维示例）」。

### 3. 交互与视觉专项优化（基于实机体验反馈）
- **自定义全局快捷键**：新增 `ShortcutRecorder.tsx`，支持在「模型与设置」中点击录制并实时重新注册全局快捷键，同步更新侧边栏、工作台与系统托盘菜单显示。
- **去“AI 模板感”，升级苹果极简视觉**：
  - 润色区从 4 张厚重堆叠卡片改为「顶部 4 档轻量分段条 + 单一留白输出主舞台」（参考 Apple Writing Tools / Raycast）。
  - 去掉界面中生硬的 Emoji，采用浅瓷白微光背景、macOS 系统设置风分组列表、原生绿灰开关与微立体按键帽。
- **自动脱敏默认关闭**：将 `enablePrivacyMasking` 默认值改为 `false`（保留设置开关按需开启），避免日常分享邮箱、IP 时被误替换。
- **中文 / 东亚非母语者专项优化**：在 `electron/prompts.ts` 与标签体系中内置 6 大东亚母语负迁移（L1 Interference）专项纠偏维度（中式客套、动词搭配、BLUF 结论前置、时态延续性、祈使句生硬感、冠词/不可数名词）。
- **极简透底悬浮胶囊条（PopClip 风格）**：
  - 新增 `CapsuleBar.tsx`，划词触发快捷键后先浮出单行极简胶囊（`润色 ▾ ｜ 总结 ｜ 翻译 ｜ ×`），悬停/点击「润色」展开 4 口吻子菜单，点选口吻（或按 `1`–`4`）直接平滑展开对应改写结果。
  - 移除 macOS 悬浮窗原生 `vibrancy` 外框与矩形阴影，实现完全透底、仅保留悬浮胶囊本身的极简视觉效果。
- **主窗口重构为「Editorial Liquid Glass」单画布设计（2026 桌面端范式）**：
  - 彻底移除传统左侧边栏、大号 Logo 与 Slogan，改为 **顶部居中液态玻璃悬浮胶囊导航**（`工作台` · `语料` · `复盘`）+ 暖瓷白（`#FAF9F7`）单画布编辑室。
  - 设置页升级为 `⌘,` 快捷键或右上角按钮触发的毛玻璃居中浮层（Settings Sheet），主画面 90% 空间留给文字本身。
  - 统一使用更克制的黑曜石墨黑主按钮与高级莫兰迪红绿 Diff 配色，呈现快时尚 × Tech 融合的现代极简审美。
