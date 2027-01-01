<p align="center">
  <img src="./docs/assets/icon.png" width="96" alt="Hone" />
</p>

<h1 align="center">Hone</h1>

<p align="center">Words shape worlds.</p>

<p align="center">
  <strong>简体中文</strong> · <a href="./README.en.md">English</a> · <a href="https://beepony.github.io/hone/">官网主页</a>
</p>

<p align="center">
  <img src="./docs/assets/desktop-ui-preview.png" width="840" alt="Hone 界面" />
</p>

Hone 是一款轻量级桌面英文写作与润色工具，支持 macOS 和 Windows。

在任意应用里选中句子、按下快捷键，就能就地替换成更清晰地道的表达。所有留存下来的修改记录都会沉淀在本地，方便随时回看和复盘，慢慢变成自己的常用表达。模型由你自行配置。

## 使用方式

1. 在邮件、聊天工具、文档或浏览器等任意应用中选中文字。
2. 按 `⌘⇧R`（Windows：`Ctrl+Shift+R`）。
3. 选定合适的版本，按 `↵` 直接替换原文。

需要总结或翻译时，按 `⌘⇧T`（Windows：`Ctrl+Shift+T`）。两组快捷键均可在设置中自定义。

## 核心功能

**润色**：在保留原意的前提下优化措辞与句式。默认优先生成自然（Natural）版本；需要委婉、正式或简洁语气时，按 `1`–`4` 按需切换生成。

**解析**：逐词标出修改差异，从语法、用词、句式和语气说明调整原因，并附带可直接复用的表达句型。

**总结与翻译**：将长邮件或长段落提炼为结论、要点与待办；支持中英互译，并严格保留你预设的专有术语。

**语料库**：任意结果均可一键收藏，按时间线沉淀，支持按润色、翻译、总结分类筛选。

**复盘**：定期回顾你收藏的句子，归纳高频表达习惯与易错点，整理成一份个人专属的进阶表达清单。

## 模型支持

可接入你已有的任意模型服务：DeepSeek、OpenAI、Claude、Gemini、Kimi、MiniMax、GitHub Copilot、本地 Ollama，或任意 OpenAI 兼容接口。润色、总结与翻译可分别指定不同模型。

暂未配置 API Key 时，Hone 会以体验模式启动，方便先熟悉界面与交互流程。

## 隐私与本地存储

语料与偏好设置全部保存在本地设备，API Key 以仅当前用户可读的文件存于本机，未额外加密。选中文本仅发送给你自行配置的模型接口；如需额外保护，可在设置中开启敏感信息脱敏。

## 安装

前往 [官网](https://beepony.github.io/hone/) 或 [Releases](../../releases) 下载最新版本：

- **macOS**：Apple 芯片选择 `Hone-x.y.z-mac-arm64.dmg`，Intel 芯片选择 `Hone-x.y.z-mac-x64.dmg`，将 Hone 拖入「应用程序」。
- **Windows**：下载并运行 `Hone-x.y.z-win-x64-setup.exe`。

**macOS 首次打开提示「无法验证开发者」或「已损坏」？**

由于 macOS 版本暂未进行 Apple 公证，首次启动可能会被系统拦截，可通过以下任一方式放行：

- **方法一（推荐，通过终端移除隔离属性）**：
  1. 确认已将 `Hone.app` 拖入「应用程序」文件夹。
  2. 打开 macOS 自带的「终端（Terminal）」：按 `⌘ + 空格` 唤出聚焦搜索，输入 `终端` 或 `Terminal` 后回车（也可在「访达 → 应用程序 → 实用工具 → 终端」中打开）。
  3. 粘贴以下命令并回车执行：
     ```bash
     xattr -cr /Applications/Hone.app
     ```
  4. 完成后正常双击打开 Hone 即可。

- **方法二（通过访达右键打开）**：
  1. 打开「访达（Finder）」，进入左侧栏的「应用程序（Applications）」。
  2. 找到 `Hone.app`，右键（或按住 `Control` 点击）选择「打开」，在弹窗中再次点击「打开」。
  3. 若仍提示无法打开，可前往「系统设置 → 隐私与安全性」，滑至底部点击「仍要打开」，或改用方法一。

如需在其他应用中直接替换选中文字，请在「系统设置 → 隐私与安全性 → 辅助功能」中授予 Hone 权限。

Hone 启动时会自动检查新版本，支持一键下载安装。从旧版 Retouch 升级时，首次启动会自动迁移原有语料与设置（API Key 可能需要重新填写）。

## 本地开发

```bash
npm install
npm run dev         # 启动桌面端
npm run typecheck
npm run build
npm run dist:mac    # 打包 .dmg
npm run dist:win    # 打包 .exe
```

Electron · React · TypeScript · Vite · Tailwind CSS

[更新日志](./CHANGELOG.md)
