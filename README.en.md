<p align="center">
  <img src="./docs/assets/icon.png" width="96" alt="Hone" />
</p>

<h1 align="center">Hone</h1>

<p align="center">Words shape worlds.</p>

<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong> · <a href="https://beepony.github.io/hone/">Website</a>
</p>

<p align="center">
  <img src="./docs/assets/desktop-ui-preview.png" width="840" alt="Hone on macOS" />
</p>

Hone is a lightweight desktop tool for polishing English writing on macOS and Windows.

Select text in any app, press a shortcut, and replace it in place with clearer, more natural phrasing. Saved rewrites stay on your machine so you can review recurring patterns and build your own reference over time. Bring your own model.

## How it works

1. Select text in any app — email, chat, docs, or a browser.
2. Press `⌘⇧R` (Windows: `Ctrl+Shift+R`).
3. Choose a version and press `↵` to replace the original in place.

Press `⌘⇧T` (Windows: `Ctrl+Shift+T`) to summarize or translate instead. Both shortcuts can be customized in Settings.

## Features

**Polish** — Refines wording and sentence structure while keeping your original intent. Generates a Natural version first; press `1`–`4` to generate Polite, Formal, or Concise variants on demand.

**Explain** — Highlights word-by-word changes and explains the reasoning across grammar, word choice, structure, and tone, paired with a reusable phrasing pattern.

**Summarize & Translate** — Condenses long emails or passages into a takeaway, key points, and action items. Translates between English and Chinese while preserving pinned terminology verbatim.

**Corpus** — Save any output in one click. Saved entries live on a local timeline, filterable by polish, translate, or summarize.

**Review** — Looks back over your saved entries, surfaces recurring habits, and compiles a concise phrasebook of stronger alternatives.

## Models

Connect the provider you already use: DeepSeek, OpenAI, Claude, Gemini, Kimi, MiniMax, GitHub Copilot, local Ollama, or any OpenAI-compatible endpoint. You can assign different models to different tasks.

No API key configured yet? Hone launches in demo mode so you can try the workflow first.

## Privacy

Your corpus and settings stay on your machine. API keys are stored locally in a file only your user account can read, without additional encryption. Selected text is sent only to the model endpoint you configure. Sensitive-info masking is available in Settings.

## Install

Download the latest build from the [Website](https://beepony.github.io/hone/) or [Releases](../../releases):

- **macOS** — `Hone-x.y.z-mac-arm64.dmg` (Apple silicon) or `Hone-x.y.z-mac-x64.dmg` (Intel). Drag Hone into **Applications**.
- **Windows** — Run `Hone-x.y.z-win-x64-setup.exe`.

**macOS says Hone is "damaged" or from an "unidentified developer"?**

Because the macOS build isn't notarized by Apple yet, Gatekeeper may block it on first launch. Use either method below:

- **Method 1 (Recommended — clear the quarantine flag in Terminal)**:
  1. Confirm `Hone.app` has been dragged into **Applications**.
  2. Open **Terminal**: press `⌘ + Space`, type `Terminal`, and press Enter (or open **Finder → Applications → Utilities → Terminal**).
  3. Run:
     ```bash
     xattr -cr /Applications/Hone.app
     ```
  4. Launch Hone normally.

- **Method 2 (Right-click Open in Finder)**:
  1. Open **Finder** and select **Applications** in the sidebar.
  2. Right-click (or `Control`-click) `Hone.app`, choose **Open**, then click **Open** again in the prompt.
  3. If macOS still blocks it, open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**, or use Method 1.

To replace text directly in other apps, enable Hone under **System Settings → Privacy & Security → Accessibility**.

Hone checks for updates on launch and supports one-click installation. Upgrading from Retouch? Your existing corpus and settings migrate automatically on first launch (you may need to re-enter your API keys).

## Development

```bash
npm install
npm run dev         # run the desktop app
npm run typecheck
npm run build
npm run dist:mac    # build .dmg
npm run dist:win    # build .exe
```

Electron · React · TypeScript · Vite · Tailwind CSS

[Changelog](./CHANGELOG.md)
