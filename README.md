<p align="center">
  <img src="./docs/assets/icon.png" width="110" alt="Retouch Logo" />
</p>

<h1 align="center">Retouch</h1>

<p align="center">
  <strong>Words shape worlds.</strong><br/>
  A lightweight, Apple-style cross-platform desktop English polishing, summarization, translation &amp; personal writing growth assistant for macOS and Windows.
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="./docs/assets/desktop-ui-preview.png" width="840" alt="Retouch Desktop Preview" />
</p>

---

## Why Retouch?

Non-native English speakers in global Tech / IT / Operations teams spend hours every week copying drafts from Teams, Outlook, Slack, or Jira into AI chats just to make them sound natural and idiomatic.

**Retouch** turns that into a single, effortless keystroke—and quietly turns every everyday edit into a structured personal writing corpus so you genuinely improve toward native-level workplace English.

---

## Core Features & Highlights

- **System-Wide Selection & Floating Capsule**: Select text in any app (Teams, Outlook, Slack, browsers, editors) and press your custom global shortcut (`⌘⇧R` / `Ctrl+Shift+R`) to summon a minimalist floating capsule (`Polish ▾ | Summarize | Translate`).
- **4 Workplace Tones + One-Click Replace**: Switch instantly (`1`–`4`) between **Natural**, **Polite**, **Formal**, and **Concise** rewrites tailored for Tech / IT / Ops communication, and replace the original selection in one click (`↵`).
- **Word-Level Diff & "Why It's More Idiomatic" Coaching**: Every rewrite includes a clean inline Diff plus a 4-dimension Chinese coaching breakdown designed specifically for **Chinese / East Asian L1 interference** (Grammar & Tense, Word Choice & Collocation, Sentence Structure / BLUF, Tone & Pragmatics, plus reusable sentence templates).
- **Long-Email Summarization & One-Click Translation**: Distill lengthy English email threads into `TL;DR + Key Points + Action Items`, or translate EN ↔ ZH while preserving technical & domain terminology (isolated from your personal writing review corpus).
- **Personal Writing Corpus & Growth Review**: Automatically archives your original drafts alongside accepted rewrites locally, and generates periodic review reports highlighting recurring habits, Chinglish patterns, and a personal **Phrasebook**.
- **Extensible Multi-Model Architecture**: Built-in support for **DeepSeek**, **GitHub Copilot (Claude / GPT bridge)**, **Kimi**, **MiniMax**, **OpenAI (ChatGPT)**, **Anthropic Claude**, **Google Gemini**, **Ollama (local)**, and any custom OpenAI-compatible provider—with per-task model routing.
- **Local-First & Privacy-Aware**: Corpus, settings, and encrypted API keys (via OS Keychain / DPAPI `safeStorage`) stay 100% on your machine. Optional PII masking is available in Settings (off by default).
- **Minimalist 2026 Editorial UI & Interactive Woodpecker**: Warm porcelain single-canvas workspace, centered Liquid Glass floating navigation, customizable global shortcuts, and a minimalist black-and-white woodpecker logo that pecks the cursor line on hover/click.

---

## Download & Install

Download the latest ready-to-install desktop packages from [GitHub Releases](../../releases):

- **macOS (Apple Silicon / Intel)**: `Retouch-x.x.x-mac-arm64.dmg` or `Retouch-x.x.x-mac-x64.dmg` — open the `.dmg` and drag **Retouch** into `Applications`.
- **Windows (x64)**: `Retouch-x.x.x-win-x64-setup.exe` — double-click to install with desktop & Start Menu shortcuts.

> **macOS Tip**: Unsigned local builds may prompt Gatekeeper on first launch. Right-click `Retouch.app` → **Open**, or run `xattr -cr /Applications/Retouch.app` in Terminal.
> **macOS Selection Capture**: Grant Accessibility permission (`System Settings → Privacy & Security → Accessibility`) for seamless cross-app capture & replace.

---

## Local Development

```bash
# Install dependencies
npm install

# Run Electron desktop app in dev mode
npm run dev

# Typecheck & production build
npm run typecheck
npm run build

# Package installers
npm run dist:mac   # macOS .dmg
npm run dist:win   # Windows NSIS .exe
npm run dist:all   # Both macOS & Windows
```

---

## Tech Stack

- **Desktop Shell**: Electron 34 (`globalShortcut`, `Tray`, `safeStorage`, frameless transparent Popover)
- **Frontend**: React 19 + TypeScript + Vite 6 + Tailwind CSS v4
- **Packaging**: `electron-builder` (macOS `.dmg` & Windows NSIS `.exe`)

## Documentation

- [Product Requirements Document (`PRD.md`)](./PRD.md)
- [System Architecture (`ARCHITECTURE.md`)](./ARCHITECTURE.md)
- [Changelog (`CHANGELOG.md`)](./CHANGELOG.md)
