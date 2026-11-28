<p align="center">
  <img src="./docs/assets/icon.png" width="110" alt="Retouch Logo" />
</p>

<h1 align="center">Retouch</h1>

<p align="center">
  <strong>Words shape worlds.</strong><br/>
  面向 macOS 与 Windows 的轻量级苹果风英文润色、长邮件总结、一键翻译与个人表达成长助手。
</p>

<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <img src="./docs/assets/desktop-ui-preview.png" width="840" alt="Retouch 桌面端界面预览" />
</p>

---

## 为什么做 Retouch？

在跨国企业（尤其是 Tech / IT / 运维团队）日常办公中，我们每天要在 Teams、Outlook、工单系统和英文文档里写大量英文，常常需要反复复制粘贴给 AI 润色，既打断心流，又很难真正沉淀下来提升自己的英文表达。

**Retouch** 把高频的英文润色压缩成一次顺手的快捷键操作，同时自动把你的「原始草稿 + 采纳后的地道表达」沉淀为本地语料库，通过周期复盘帮你彻底摆脱中式英文（Chinglish），逐步达到接近母语者的自然职场表达。

---

## 核心功能与特色

- **全局划词与极简胶囊浮窗**：在 Teams、Outlook、浏览器或任意输入框选中文字，按下自定义快捷键（默认 `⌘⇧R` / `Ctrl+Shift+R`），立即呼出极简悬浮胶囊条（`润色 ▾ | 总结 | 翻译`）。
- **四种职场口吻 + 一键替换**：支持按数字键 `1`–`4` 瞬切 **Natural（自然地道）**、**Polite（委婉礼貌）**、**Formal（正式专业）**、**Concise（简明直接）** 四种版本，针对 IT / Tech / 运维沟通场景专项优化，按回车即可一键回填替换原文。
- **词级 Diff 与「为什么这样改更地道」教学解析**：高亮展示改动前后对比，并针对**中文及东亚非母语者常见直译习惯**，从「语法与时态、用词与搭配、句式与重点前置（BLUF）、语气与礼貌度」四个维度拆解修改原因，同时提供可复用的地道句型模板。
- **长邮件结构化总结与一键翻译**：遇到超长英文邮件可一键提炼 `一句话结论（TL;DR）+ 核心要点 + 待办事项（Action Items）`，支持中英互译并保留 IT / 运维专业术语（总结与翻译数据与个人写作复盘语料库完全隔离）。
- **个人写作语料库与成长复盘**：本地自动沉淀每一次真实改写记录，定期生成成长复盘报告，统计高频中式表达习惯与进步趋势，并可收藏常用句式建立个人 **Phrasebook**。
- **可扩展多模型路由架构**：内置支持 **DeepSeek**、**GitHub Copilot（Claude / GPT 通道）**、**Kimi**、**MiniMax**、**OpenAI（ChatGPT）**、**Anthropic Claude**、**Google Gemini**、**Ollama（本地模型）** 及任意自定义 OpenAI 兼容模型，支持按任务分别指定模型。
- **本地优先与安全可控**：语料记录、配置与加密后的 API Key（基于系统钥匙串 / DPAPI `safeStorage`）全部保存在本机；支持在设置中按需开启敏感信息脱敏（默认关闭）。
- **克制的苹果风极简界面与啄木鸟动效**：暖瓷白单画布 + 顶部居中液态玻璃悬浮导航，支持自定义全局快捷键；左上角黑白啄木鸟 Logo 在鼠标悬停或点击时会轻啄右侧竖线光标。

---

## 下载与安装

前往 [GitHub Releases](../../releases) 直接下载对应系统的安装包：

- **macOS（Apple Silicon / Intel）**：下载 `Retouch-x.x.x-mac-arm64.dmg` 或 `Retouch-x.x.x-mac-x64.dmg`，双击打开后将 **Retouch** 拖入「应用程序」文件夹即可使用。
- **Windows（x64）**：下载 `Retouch-x.x.x-win-x64-setup.exe`，双击按引导安装，自动创建桌面与开始菜单快捷方式。

> **macOS 首次打开提示**：未签名的个人构建版本首次打开可能被系统安全拦截，右键点击 `Retouch.app` 选择「打开」，或在终端执行 `xattr -cr /Applications/Retouch.app` 即可正常启动。
> **macOS 全局划词权限**：如需跨应用一键抓取并回填文本，请在「系统设置 → 隐私与安全性 → 辅助功能」中勾选 Retouch。

---

## 本地开发与打包

```bash
# 安装依赖
npm install

# 启动桌面端开发模式
npm run dev

# 类型检查与生产构建
npm run typecheck
npm run build

# 打包桌面端安装包
npm run dist:mac   # 生成 macOS .dmg
npm run dist:win   # 生成 Windows NSIS .exe
npm run dist:all   # 同时构建 macOS 与 Windows 安装包
```

---

## 技术栈

- **桌面端壳层**：Electron 34（全局快捷键、系统托盘、`safeStorage` 密钥加密、无边框透明悬浮窗）
- **前端界面**：React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- **安装包构建**：`electron-builder`（macOS `.dmg` 与 Windows NSIS `.exe`）

## 项目文档

- [产品需求文档（`PRD.md`）](./PRD.md)
- [系统架构设计（`ARCHITECTURE.md`）](./ARCHITECTURE.md)
- [迭代变更记录（`CHANGELOG.md`）](./CHANGELOG.md)
