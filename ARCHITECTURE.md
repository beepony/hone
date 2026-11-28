# Retouch 技术架构与数据 / Prompt 设计方案

本文档对应 [PRD.md](./PRD.md)，面向 **Windows + macOS 双平台**、**可扩展多模型接入** 与 **本地隐私优先** 原则，给出可直接指导 Phase 1~3 开发的工程设计方案。

---

## 1. 整体技术选型

| 层级 | 选型 | 理由 |
| :--- | :--- | :--- |
| **桌面框架** | **Electron 34**（Node 22 主进程 + React WebView） | 无需安装 Rust 工具链即可在 macOS / Windows 双端直接运行与打包；原生支持全局快捷键、系统托盘、完全透明无外框胶囊浮窗与跨平台剪贴板/按键桥接。 |
| **前端栈** | **React 19 + TypeScript + Vite + Tailwind CSS v4** | 组件生态成熟，悬浮窗动效、词级 Diff 高亮（`diff` 库）、苹果风格分组设置页与快捷键录制器实现高效。 |
| **本地存储** | **本机持久化存储**（Electron `userData/retouch-state.json`，后续可平滑升级 SQLite） | 零原生 C++ 编译依赖、纯本地不上传云端，跨 macOS / Windows 稳定运行且易于备份导出。 |
| **密钥安全** | **Electron `safeStorage`**（底层调用 macOS Keychain / Windows DPAPI） | API Key 加密后独立存盘，不明文泄露，满足企业办公环境基线。 |
| **网络请求** | **Electron 主进程原生 `fetch`**（经 IPC 与前端通信） | 绕开浏览器 CORS 限制，统一适配 OpenAI-Compatible / Anthropic / Gemini / GitHub Copilot 桥接协议。 |

---

## 2. 总体模块架构

```text
┌───────────────────────────────────────────────────────────────────┐
│                    Frontend (React + TypeScript)                  │
│  ┌─────────────────┐  ┌──────────────────┐  ┌──────────────────┐  │
│  │ 悬浮窗 (Popover) │  │ 主窗口 (History / │  │ 设置页 (Models / │  │
│  │ 润色/总结/翻译    │  │ Phrasebook/复盘) │  │ 术语表/隐私/代理) │  │
│  └────────┬────────┘  └────────┬─────────┘  └────────┬─────────┘  │
└───────────┼────────────────────┼─────────────────────┼────────────┘
            │ Tauri Commands (Invoke) & Stream Events  │
┌───────────▼────────────────────▼─────────────────────▼────────────┐
│                       Rust Core (Tauri v2)                        │
│  ┌──────────────────┐  ┌───────────────────┐  ┌────────────────┐  │
│  │ OS Bridge        │  │ Privacy & Masking │  │ SQLite Storage │  │
│  │ - 全局快捷键      │  │ - 邮箱/IP/Token   │  │ - 语料库/解析   │  │
│  │ - 活跃应用识别    │  │   正则脱敏与还原   │  │ - 复盘报告/术语 │  │
│  │ - 剪贴板无痕取词  │  │ - 单次不入库控制   │  │ - FTS5 全文检索 │  │
│  │ - 模拟粘贴回填    │  └─────────┬─────────┘  └────────────────┘  │
│  └──────────────────┘            │                                │
│  ┌───────────────────────────────▼──────────────────────────────┐ │
│  │            Provider-Agnostic LLM Adapter Layer               │ │
│  │  ┌──────────────┐ ┌────────────┐ ┌────────┐ ┌─────────────┐  │ │
│  │  │ OpenAI-Compat│ │ Anthropic  │ │ Gemini │ │ GitHub      │  │ │
│  │  │ (DeepSeek/   │ │ Messages   │ │ Native │ │ Copilot     │  │ │
│  │  │  Kimi/MiniMax│ │ (Claude)   │ │ API    │ │ Bridge      │  │ │
│  │  │  OpenAI/     │ └────────────┘ └────────┘ └─────────────┘  │ │
│  │  │  Ollama/网关) │                                            │ │
│  │  └──────────────┘                                            │ │
│  └──────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────┘
```

---

## 3. Windows / macOS 双端核心交互实现

### 3.1 跨应用取词与一键替换时序（通用主路径）

为确保在 **Teams、Outlook（桌面版/网页版）、浏览器、Notion、VS Code、工单系统** 等所有应用中都稳定工作，采用「剪贴板无痕备份 + 模拟按键」作为双端统一基线方案：

1. **记录现场**：捕获用户按下全局快捷键（如 `Cmd/Ctrl + Shift + R`）时的：
   - 前台活跃应用名称与窗口句柄（macOS：`NSWorkspace.frontmostApplication`；Windows：`GetForegroundWindow` + 进程名）。
   - 当前鼠标/光标大致坐标，用于定位悬浮窗。
   - 备份当前系统剪贴板内容（文本/富文本快照）。
2. **无痕取词**：
   - 向当前前台应用模拟发送复制快捷键（macOS：`Cmd+C` via `CGEvent`；Windows：`Ctrl+C` via `SendInput`），等待约 60~120ms 读取新剪贴板文本。
   - 读取完成后立即恢复原剪贴板内容（或待替换完成后统一恢复）。
   - 若选区为空，悬浮窗进入「手动粘贴/输入模式」，不报错打断。
3. **呼出悬浮窗**：
   - 在光标附近（自动避开屏幕边缘溢出）无抢占式/轻量弹出悬浮窗，同时根据来源应用自动高亮默认口吻（如 `Teams` → `Natural & Native`，`Outlook` → `Formal & Executive`）。
4. **一键替换写回**：
   - 用户按 `Enter` 或点击「替换」：
     1. 隐藏悬浮窗，将焦点归还给步骤 1 记录的原前台窗口。
     2. 将采纳后的英文写入剪贴板。
     3. 模拟发送粘贴快捷键（macOS：`Cmd+V`；Windows：`Ctrl+V`）。
     4. 延迟 150~250ms 后恢复用户原有的剪贴板内容。
5. **异常兜底**：
   - Windows 上若原窗口以管理员权限运行（UIPI 限制导致普通进程无法注入按键），或 macOS 未授予辅助功能权限时，自动降级为「保留结果在剪贴板 + 系统轻提示：已复制，按 Ctrl/Cmd+V 粘贴」。

### 3.2 双端权限与兼容清单

- **macOS**：首次启动检测 `AXIsProcessTrusted()`，未授权时弹出简洁引导页跳转至「系统设置 → 隐私与安全性 → 辅助功能」。
- **Windows**：无需管理员权限即可在绝大多数办公软件（Teams/Outlook/Chrome/Edge）中工作；开机自启通过标准注册表 `HKCU\...\Run` 或 Tauri Autostart 插件实现。

---

## 4. 可扩展多模型适配层设计

### 4.1 统一抽象接口（Rust Trait）

所有模型厂商统一收敛到 `LlmProvider` Trait，屏蔽协议差异，前端完全不感知底层厂商格式：

```rust
pub enum ProtocolType {
    OpenAiCompatible, // DeepSeek, Kimi, MiniMax, OpenAI, OpenRouter, Ollama, vLLM, 企业网关
    Anthropic,        // Claude 原生 Messages API
    Gemini,           // Google Gemini 原生 generateContent / streamGenerateContent
    GitHubCopilot,    // Copilot OAuth / 本地授权桥接
}

pub struct ChatRequest {
    pub model: String,
    pub system_prompt: String,
    pub user_prompt: String,
    pub temperature: f32,
    pub response_format: ResponseFormat, // Text | JsonObject
    pub stream: bool,
}
```

### 4.2 内置预设厂商模板

用户在设置页选择预设模板后，只需填 Key（或授权）即可使用，也可以随时新增自定义 Provider：

| 预设名称 | 协议类型 | 默认 Base URL | 推荐模型示例 |
| :--- | :--- | :--- | :--- |
| **DeepSeek** | `OpenAiCompatible` | `https://api.deepseek.com/v1` | `deepseek-chat`, `deepseek-reasoner` |
| **Kimi (Moonshot)** | `OpenAiCompatible` | `https://api.moonshot.cn/v1` | `moonshot-v1-auto`, `kimi-latest` |
| **MiniMax** | `OpenAiCompatible` | `https://api.minimax.chat/v1` | `MiniMax-Text-01`, `abab6.5s-chat` |
| **OpenAI (ChatGPT)** | `OpenAiCompatible` | `https://api.openai.com/v1` | `gpt-4o-mini`, `gpt-4o` |
| **Claude (Anthropic)** | `Anthropic` | `https://api.anthropic.com/v1` | `claude-sonnet-4-20250514`, `claude-opus-4-20250514` |
| **Google Gemini** | `Gemini` | `https://generativelanguage.googleapis.com/v1beta` | `gemini-2.5-flash`, `gemini-2.5-pro` |
| **Ollama (本地开源)** | `OpenAiCompatible` | `http://127.0.0.1:11434/v1` | `qwen2.5:14b`, `llama3.1:8b` |
| **GitHub Copilot** | `GitHubCopilot` | OAuth Device Flow / 本地桥接 | Copilot 账号可用模型（如 Claude Opus / Sonnet / GPT） |
| **Custom / 企业网关** | 可选 | 用户自定义 | 用户自定义模型 ID 列表 |

### 4.3 GitHub Copilot 接入设计说明

- **Phase 1**：优先完整跑通标准 API 协议（DeepSeek + 所有 OpenAI 兼容 + Anthropic + Gemini），保证零合规风险、开箱即用。
- **Phase 2**：增加 `GitHubCopilot` 适配通道，支持两种模式：
  1. **标准 GitHub OAuth Device Flow** 获取 Copilot 会话 Token 并自动刷新，动态拉取账号当前可用模型列表（含 Claude Opus 等）。
  2. **兼容本地代理端点模式**：若用户已在公司环境运行合规的本地 Copilot Bridge/Gateway，可直接作为 `OpenAiCompatible` 自定义端点接入。
- **合规提示**：在设置页启用 GitHub Copilot 通道时展示明确提示，提醒用户确认符合所在企业的 IT 安全与 Copilot 使用规范。

### 4.4 分场景模型路由表

系统内置 4 个逻辑任务槽位（支持「全局统一模型」或「按场景分别指定」）：
- `polish_fast`：实时多口吻润色（低延迟优先）
- `polish_explain`：详细纠错解析（可与 `polish_fast` 共用，或指定中文解释更好的模型）
- `summarize_translate`：长邮件总结与翻译（长上下文优先，如 Kimi / Gemini / DeepSeek）
- `weekly_review`：周期性英文复盘报告（高推理洞察优先，如 Claude Opus / DeepSeek Reasoner）

---

## 5. 本地 SQLite 数据库设计

所有数据仅保存在本地应用数据目录（`retouch.db`），API Key 仅存 `key_ref` 引用名，实际密钥存于系统钥匙串。

```sql
-- 1. 模型提供商配置
CREATE TABLE providers (
    id TEXT PRIMARY KEY,              -- e.g. 'deepseek', 'custom_1'
    name TEXT NOT NULL,               -- 显示名称
    protocol TEXT NOT NULL,           -- 'openai_compatible' | 'anthropic' | 'gemini' | 'github_copilot'
    base_url TEXT NOT NULL,
    api_key_ref TEXT,                 -- 系统钥匙串 key 标识
    custom_headers_json TEXT,         -- 可选自定义 Header JSON
    models_json TEXT NOT NULL,        -- 可用模型 ID 列表 JSON
    enabled INTEGER DEFAULT 1,
    created_at TEXT NOT NULL
);

-- 2. 分场景模型路由配置
CREATE TABLE model_routes (
    task_type TEXT PRIMARY KEY,       -- 'polish_fast' | 'polish_explain' | 'summarize_translate' | 'weekly_review'
    provider_id TEXT NOT NULL,
    model_id TEXT NOT NULL,
    temperature REAL DEFAULT 0.3,
    FOREIGN KEY (provider_id) REFERENCES providers(id)
);

-- 3. IT/Tech/运维 术语保护表
CREATE TABLE glossary_terms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    term TEXT NOT NULL UNIQUE,        -- 如 'P1 Incident', 'Change Window', 'POS'
    note TEXT,                        -- 可选说明，如 '保留英文原词，不要直译'
    enabled INTEGER DEFAULT 1
);

-- 4. 个人写作润色语料库（仅润色入库，总结/翻译不入此表）
CREATE TABLE polish_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    source_app TEXT,                  -- 如 'Microsoft Teams', 'Microsoft Outlook'
    original_text TEXT NOT NULL,
    adopted_text TEXT NOT NULL,
    adopted_tone TEXT NOT NULL,       -- 'natural' | 'polite' | 'formal' | 'concise'
    one_line_tip TEXT,                -- 一句话核心批注
    explanation_json TEXT,            -- 结构化详细纠错解析（语法/时态/用词/句式/语气）
    issue_tags_json TEXT,             -- JSON 数组，如 ["chinglish", "tense", "tone_too_direct"]
    model_used TEXT,                  -- 记录本次使用的模型
    is_starred INTEGER DEFAULT 0
);

-- 全文检索虚拟表，支持历史记录毫秒级搜索
CREATE VIRTUAL TABLE polish_records_fts USING fts5(
    original_text, adopted_text, one_line_tip,
    content='polish_records', content_rowid='id'
);

-- 5. 周期性英文表达复盘报告
CREATE TABLE review_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    record_count INTEGER NOT NULL,
    model_used TEXT NOT NULL,
    stats_json TEXT NOT NULL,         -- 问题分布、口吻分布、来源应用统计
    report_markdown TEXT NOT NULL,    -- 完整复盘报告 Markdown
    phrasebook_json TEXT              -- 提取的个人高频地道句式库 JSON
);

-- 6. 应用通用设置（职业背景、快捷键、脱敏开关、代理地址等）
CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
);
```

---

## 6. 核心 Prompt 与流式输出策略

### 6.1 性能与深度兼顾：润色「两阶段」策略

如果单次请求同时让模型生成 4 种口吻 + 长篇语法/句式详细解析，输出 Token 会膨胀到 1000+，拖慢「一键替换」速度。因此采用**分层两阶段设计**：

- **阶段 A（实时极速流式，目标首字 ≤ 1.5s）**：
  - 仅生成 4 种口吻的润色结果 + 每版 1 句 ≤ 25 字的中文核心批注 + 简洁 `issue_tags`。
  - 悬浮窗实时渲染，用户扫一眼 Diff 高亮和一句话批注，3 秒内即可按 `Enter` 完成替换。
- **阶段 B（详细纠错解析，后台静默补全 / 点击展开即看）**：
  - 用户点击「查看详细解析」时即时流式生成（或用户完成替换入库后，后台静默异步补全并写入 `polish_records.explanation_json`，完全不阻塞主流程）。
  - 即使工作忙没当场看，晚上或周末打开历史记录也能随时回看完整的“为什么这么改”解析。

### 6.2 阶段 A：多口吻润色 Prompt 模板

```text
[System]
You are an expert native-English workplace communication coach specializing in IT, Tech, and Operations communication within a Fortune 500 fast-fashion company.

User Profile: {{user_role_profile}}
Protected Terms (MUST preserve exactly, do not translate or alter): {{glossary_terms}}
Active Application Context: {{source_app}}

Task:
Polish the user's English draft into 4 distinct workplace tones while preserving the exact technical meaning:
1. natural: Idiomatic, natural native-speaker tone for daily collaboration.
2. polite: Diplomatic, warm, and softened for requests, follow-ups, or pushbacks.
3. formal: Structured, executive-ready, professional for emails and leadership updates.
4. concise: Crisp, direct, and scannable for incident updates or ticket replies.

Output strictly valid JSON matching this schema:
{
  "variants": [
    {
      "tone": "natural|polite|formal|concise",
      "text": "polished English text",
      "tip_zh": "一句话简短中文批注（≤25字），指出最核心的改动原因"
    }
  ],
  "issue_tags": ["chinglish" | "grammar_tense" | "word_choice" | "sentence_structure" | "tone_harsh" | "wordiness"]
}
```

### 6.3 阶段 B：详细纠错与地道表达解析 Prompt 模板

```text
[System]
You are a patient, practical native-English writing coach helping a Chinese-speaking IT/Tech professional understand WHY their draft was revised so they can gradually write like a native speaker.

Compare the Original Draft and the Adopted Polished Version ({{adopted_tone}} tone).
Provide clear, concise explanations in Chinese (with English examples inline) grouped into only the applicable categories:
1. grammar_tense（语法与时态纠错）：指出具体错误与正确规则。
2. word_choice（用词与地道搭配）：解释原词为何偏中式/生硬，新词为何更地道。
3. sentence_structure（句式与表达重构）：解释语序、信息前置或思维差异。
4. tone_pragmatics（语气与职场得体度）：解释为何在当前场景选用这种语气和句式。
5. reusable_pattern（可复用模板）：提炼 1~2 个可直接复用到其他邮件/Teams 消息的万能句式骨架。

Output strictly valid JSON:
{
  "items": [
    {
      "category": "grammar_tense|word_choice|sentence_structure|tone_pragmatics",
      "original_span": "...",
      "revised_span": "...",
      "why_zh": "通俗易懂的中文原因说明"
    }
  ],
  "reusable_patterns": [
    { "pattern": "...", "usage_zh": "适用场景说明" }
  ]
}
```

### 6.4 长邮件总结与一键翻译 Prompt 模板

- **结构化总结（Summarize）**：
  - 要求模型使用简体中文输出固定 3 段 Markdown：`一句话结论（TL;DR）`、`关键信息要点（3~6 条）`、`行动项与时间点（Action Items & Deadlines，若无明确待办则写“暂无需你方直接跟进的明确待办”）`。
  - 注入 `{{glossary_terms}}`，要求保留核心 IT/业务英文术语不强行意译。
- **一键翻译（Translate）**：
  - 自动检测语种（英文 → 自然流畅的职场中文；中文 → 自然地道的职场英文），保留原有段落层级与专业术语，直接流式输出译文。

### 6.5 周期性英文表达复盘报告 Prompt 模板

- 输入：本周期内的 `polish_records`（原文、采纳文、口吻、问题标签、详细解析摘要）+ SQL 预先聚合的统计数据（避免让模型自己数数出错）。
- 输出：
  1. **Top 3~5 高频写作问题深度诊断**（每条必须引用用户真实的历史 `原文 → 优化后` 案例）。
  2. **按场景分类的个人地道句式库（Phrasebook）**（催进度 / 故障同步 / 变更通知 / 请求协助 / 礼貌拒绝）。
  3. **下周 2~3 条可落地微习惯建议**（如“把所有 `please help to` 替换为 `Could you...`”）。

---

## 7. 企业级隐私与发送前脱敏机制

在 `Privacy & Masking` 模块中，用户可开启「发送前自动脱敏」（默认提供一键开关）：

1. **正则占位替换**：发送给外部模型前，将文本中命中的敏感片段临时替换为确定性占位符：
   - 邮箱：`alice.wang@company.com` → `[EMAIL_1]`
   - IPv4/内网地址：`10.24.18.92` → `[IP_1]`
   - 疑似密钥/Token（长随机串、`Bearer ...`、`sk-...`）→ `[SECRET_1]`
   - 自定义脱敏规则（如内部系统/项目代号正则）
2. **Prompt 约束**：明确指示模型原样保留 `[EMAIL_1]` 等占位符，不得修改或翻译。
3. **返回后自动还原**：收到模型响应后，Rust 层将占位符无损还原为原始内容再呈现给用户或写回输入框。

---

## 8. 推荐仓库目录结构

```text
retouch_your_sentence/
├── PRD.md
├── ARCHITECTURE.md
├── CHANGELOG.md                  # 迭代与产品决策记录
├── package.json
├── src/                          # React + TypeScript 前端
│   ├── App.tsx                   # 主窗口（macOS 侧边栏工作台）与悬浮窗路由
│   ├── constants/presets.ts      # 多模型预设、IT/运维术语、L1 专项标签与快捷键格式化
│   ├── services/bridge.ts        # Electron IPC 与浏览器预览统一桥接层
│   ├── components/
│   │   ├── CapsuleBar.tsx        # 极简透底悬浮胶囊条 + 4 口吻子菜单
│   │   ├── RetouchPanel.tsx      # 苹果风核心面板（分段口吻条 + 主舞台 + 总结/翻译）
│   │   ├── DiffView.tsx          # 词级差异高亮组件
│   │   ├── ExplanationCard.tsx   # 分层式纠错解析卡片
│   │   ├── HistoryView.tsx       # 历史语料库（搜索、筛选、收藏、回看解析）
│   │   ├── ReviewView.tsx        # 个人英文表达复盘报告与句式库
│   │   ├── SettingsView.tsx      # macOS 系统设置风（快捷键/模型/路由/术语）
│   │   └── ShortcutRecorder.tsx  # 自定义全局快捷键录制器
└── electron/                     # Electron 主进程（Windows / macOS 双端）
    ├── main.ts                   # 托盘、动态快捷键注册、透明无框胶囊浮窗与 IPC
    ├── preload.ts                # 安全上下文桥接（window.retouchApi）
    ├── osBridge.ts               # 双端前台应用识别、无痕剪贴板取词与一键替换
    ├── llm.ts                    # 统一多模型适配层 + 体验模式引擎
    ├── prompts.ts                # 东亚/中文母语专项润色、解析、总结翻译与复盘 Prompt
    ├── privacy.ts                # 可选脱敏与还原（默认关闭）
    └── storage.ts                # 本地状态持久化与 safeStorage 密钥加密
```

---

## 9. Phase 1 开发落地顺序（MVP 最小闭环）

1. **骨架与托盘**：初始化 Tauri v2 + React + Tailwind，实现系统托盘常驻、设置主窗口与无边框悬浮窗。
2. **双端取词与回填**：实现 `os_bridge`（macOS / Windows 全局快捷键、无痕剪贴板取词、一键粘贴写回与兜底提示）。
3. **统一模型适配层**：先实现 `OpenAiCompatible`（覆盖 DeepSeek / Kimi / MiniMax / OpenAI / Ollama / 企业网关）、`Anthropic` 与 `Gemini` 的流式请求与连通性测试。
4. **悬浮窗核心体验**：实现 `润色（4口吻 + Diff 高亮 + 一句话批注 + 展开详细纠错解析）` 与 `长邮件总结 / 一键翻译` 三个 Tab。
5. **配置持久化**：接入 SQLite + 系统钥匙串，支持职业背景、术语表与自定义 Provider 管理。
