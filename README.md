<p align="center">
  <img src="./docs/assets/icon.png" width="96" alt="Hone" />
</p>

<h1 align="center">Hone</h1>

<p align="center">Words shape worlds.</p>

<p align="center">
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

<p align="center">
  <img src="./docs/assets/desktop-ui-preview.png" width="840" alt="Hone 界面" />
</p>

Hone 是一个小小的桌面工具，写给用英文写字、但不用英文思考的人。

在任何地方选中一句话，按下快捷键，换回一句更好的。Hone 会记下你改过什么，用得越久，你越不需要它。

支持 macOS 和 Windows，模型自己选。

## 怎么用

1. 在任意应用里选中文字：邮件、聊天、文档、网页都行。
2. 按 `⌘⇧R`（Windows：`Ctrl+Shift+R`）。
3. 选一个版本，按 `↵` 替换原文。

想总结或翻译，就按 `⌘⇧T`（`Ctrl+Shift+T`）。两个快捷键都可以改。

## 能做什么

**润色。** 把你的句子改成你本来想说的样子。默认先给自然的版本，委婉、正式、简洁按 `1`–`4` 切换，需要时才生成。

**解释。** 逐词标出改了哪里，再讲清为什么：语法、用词、句式、语气。每条解释都附一个可以直接复用的句型。

**总结与翻译。** 长邮件压成一句结论、几条要点和待办。中英互译时，你固定过的术语保持原样。

**收藏。** 任何结果都能一键存下，按时间排开，可按润色、翻译、总结筛选。

**复盘。** Hone 回看你存下的句子，指出反复出现的问题，再给你一份更好的说法清单。

## 模型

用你手上已有的就行：DeepSeek、OpenAI、Claude、Gemini、Kimi、MiniMax、GitHub Copilot、本地 Ollama，或任意 OpenAI 兼容接口。不同任务可以用不同模型。

还没有 Key？Hone 会先以体验模式打开，可以先看看。

## 隐私

语料和设置只存在你的电脑上。API Key 由系统钥匙串加密。文本只发给你选的模型。设置里可以开启敏感信息脱敏。

## 安装

从 [Releases](../../releases) 下载最新版本。

- **macOS**：`Hone-x.y.z-mac-arm64.dmg`（Apple 芯片）或 `Hone-x.y.z-mac-x64.dmg`（Intel），把 Hone 拖进「应用程序」。
- **Windows**：`Hone-x.y.z-win-x64-setup.exe`。

**macOS 首次打开提示「无法验证开发者」或「已损坏」？**

由于 macOS 版本尚未经过 Apple 公证，首次打开可能会被系统拦截。可用以下任一方法解决：

- **方法一（推荐，使用终端解除隔离属性）**：
  1. 确认已将 `Hone.app` 拖入「应用程序」文件夹。
  2. 打开 macOS 自带的「终端（Terminal）」应用：按 `⌘ + 空格` 打开聚焦搜索，输入 `终端` 或 `Terminal` 并按回车（也可以在「访达 → 应用程序 → 实用工具 → 终端」中打开）。
  3. 在终端窗口中粘贴以下命令并按回车执行：
     ```bash
     xattr -cr /Applications/Hone.app
     ```
  4. 执行完成后，重新双击打开 Hone 即可。

- **方法二（通过访达右键打开）**：
  1. 打开「访达（Finder）」，在左侧栏点击进入「应用程序（Applications）」。
  2. 找到 `Hone.app`，右键（或按住 `Control` 点击）选择「打开」，在弹窗中再次点击「打开」。
  3. 如果仍提示无法打开，请打开「系统设置 → 隐私与安全性」，滑到底部点击「仍要打开」，或改用上面的方法一。

要在其他应用里直接替换文字，请在「系统设置 → 隐私与安全性 → 辅助功能」里允许 Hone。

Hone 启动时会检查更新，一键安装。

从 Retouch 升级？首次打开 Hone 会自动带上原来的语料和设置，API Key 可能需要重新填一次。

## 开发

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
