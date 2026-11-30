<p align="center">
  <img src="./docs/assets/icon.png" width="96" alt="Hone" />
</p>

<h1 align="center">Hone</h1>

<p align="center">Words shape worlds.</p>

<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="./docs/assets/desktop-ui-preview.png" width="840" alt="Hone on macOS" />
</p>

Hone is a small desktop app for people who write in English but don't think in it.

Select a sentence anywhere, press a shortcut, get a better one back in place. Hone keeps what you changed, so over time you need it less.

macOS and Windows. Bring your own model.

## How it works

1. Select text in any app — mail, chat, docs, a browser.
2. Press `⌘⇧R` (Windows: `Ctrl+Shift+R`).
3. Pick a version. Press `↵` to replace the original.

Press `⌘⇧T` (`Ctrl+Shift+T`) instead to summarize or translate. Both shortcuts can be changed.

## What it does

**Polish.** Rewrites your sentence so it sounds like you meant it. You get a natural version first. Polite, Formal and Concise are a keypress away (`1`–`4`), generated only when you ask.

**Explain.** Shows what changed, word by word, and why — grammar, word choice, structure, tone. Each note ends with a pattern you can reuse.

**Summarize and translate.** Turns a long email into a one-line takeaway, key points and to-dos. Translates between English and Chinese, leaving the terms you've pinned untouched.

**Keep.** Save any result with one click. Saved sentences sit on a timeline, filtered by polish, translate or summarize.

**Review.** Hone reads back through what you've kept, points out the mistakes you repeat, and gives you a short phrasebook of better ways to say them.

## Models

Use the one you already have: DeepSeek, OpenAI, Claude, Gemini, Kimi, MiniMax, GitHub Copilot, a local Ollama model, or any OpenAI-compatible endpoint. Each task can use a different model.

No key yet? Hone opens in demo mode so you can look around first.

## Privacy

Your corpus and settings stay on your machine. API keys are encrypted with the system keychain. Text is sent only to the model you choose. Sensitive-info masking is available in Settings.

## Install

Download the latest build from [Releases](../../releases).

- **macOS** — `Hone-x.y.z-mac-arm64.dmg` (Apple silicon) or `Hone-x.y.z-mac-x64.dmg` (Intel). Drag Hone into Applications.
- **Windows** — `Hone-x.y.z-win-x64-setup.exe`.

**macOS says Hone is "damaged" or from an "unidentified developer"?**

The macOS build isn't notarized by Apple yet, so Gatekeeper may block it on first launch. Use either method below:

- **Method 1 (Recommended — clear the quarantine flag in Terminal)**:
  1. Make sure you have dragged `Hone.app` into the **Applications** folder.
  2. Open macOS's built-in **Terminal** app: press `⌘ + Space` to open Spotlight, type `Terminal`, and press Enter (or open **Finder → Applications → Utilities → Terminal**).
  3. Paste and run the following command in Terminal:
     ```bash
     xattr -cr /Applications/Hone.app
     ```
  4. Launch Hone normally.

- **Method 2 (Right-click Open in Finder)**:
  1. Open **Finder** and go to **Applications** in the sidebar.
  2. Locate `Hone.app`, right-click (or `Control`-click) it, choose **Open**, and click **Open** again in the dialog.
  3. If macOS still blocks it, go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**, or use Method 1 above.

To replace text in other apps, allow Hone under System Settings → Privacy & Security → Accessibility.

Hone checks for updates on launch and installs them in one click.

Coming from Retouch? Hone picks up your corpus and settings on first launch. You may need to enter your API keys again.

## Develop

```bash
npm install
npm run dev         # run the desktop app
npm run typecheck
npm run build
npm run dist:mac    # .dmg
npm run dist:win    # .exe
```

Electron · React · TypeScript · Vite · Tailwind CSS

[Changelog](./CHANGELOG.md)
