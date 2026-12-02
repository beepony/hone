import type {
  AppSettings,
  ExplanationResult,
  GlossaryTerm,
  ModelRoute,
  PolishRecord,
  PolishResult,
  ProviderConfig,
  TaskType,
  ToneKey,
} from '../types';

export const TONE_META: Record<
  ToneKey,
  { label: string; zh: string; desc: string; shortcut: string }
> = {
  natural: {
    label: 'Natural',
    zh: '自然地道',
    desc: '自然流畅的母语日常表达',
    shortcut: '1',
  },
  polite: {
    label: 'Polite',
    zh: '委婉礼貌',
    desc: '温和得体，适合请求、沟通与委婉表达',
    shortcut: '2',
  },
  formal: {
    label: 'Formal',
    zh: '正式专业',
    desc: '严谨专业，适合正式邮件、公告与书面表达',
    shortcut: '3',
  },
  concise: {
    label: 'Concise',
    zh: '简明直接',
    desc: '去冗余抓重点，干练清晰、直奔主题',
    shortcut: '4',
  },
};

export const ISSUE_TAG_LABELS: Record<string, string> = {
  chinglish: '中式直译',
  chinglish_politeness: '中式客套 / 过度礼貌',
  collocation: '词语搭配',
  grammar_tense: '语法与时态',
  article_plural: '冠词 / 单复数',
  sentence_structure: '句式与语序优化',
  tone_harsh: '语气偏硬',
  word_choice: '用词精准度',
  wordiness: '表达冗余',
};

export const QUICK_REPLY_INTENT_PRESETS: Array<{ label: string; intent: string }> = [
  { label: '收到确认', intent: '收到，我会跟进并在有进展后同步' },
  { label: '同意并推进', intent: '同意这个方案，可以按计划推进' },
  { label: '委婉推迟', intent: '当前排期较紧，建议推迟到下周再处理' },
  { label: '询问进展', intent: '礼貌跟进一下目前进展和预计完成时间' },
  { label: '请求补充信息', intent: '需要更多上下文或报错细节以便继续排查' },
];

export function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && navigator.platform.toLowerCase().includes('mac');
}

export function formatPrimaryShortcut(key: string): string {
  return isMacPlatform() ? `⌘${key}` : `Ctrl+${key}`;
}

export function formatShortcutKeys(accelerator: string): string[] {
  const isMac = isMacPlatform();
  return accelerator
    .split('+')
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === 'commandorcontrol' || lower === 'cmdorctrl') return isMac ? '⌘' : 'Ctrl';
      if (lower === 'command' || lower === 'cmd' || lower === 'meta') return isMac ? '⌘' : 'Win';
      if (lower === 'control' || lower === 'ctrl') return isMac ? '⌃' : 'Ctrl';
      if (lower === 'shift') return isMac ? '⇧' : 'Shift';
      if (lower === 'alt' || lower === 'option') return isMac ? '⌥' : 'Alt';
      if (lower === 'space') return 'Space';
      return part.toUpperCase();
    });
}

export const EXPLANATION_CATEGORY_LABELS: Record<string, { label: string; color: string }> = {
  grammar_tense: { label: '语法与时态', color: 'bg-rose-50 text-rose-700 border-rose-200/70' },
  word_choice: { label: '用词与搭配', color: 'bg-blue-50 text-blue-700 border-blue-200/70' },
  sentence_structure: { label: '句式与结构', color: 'bg-violet-50 text-violet-700 border-violet-200/70' },
  tone_pragmatics: { label: '语气与得体度', color: 'bg-amber-50 text-amber-700 border-amber-200/70' },
};

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'],
    enabled: true,
    note: '响应快、成本低，对中式英语问题诊断精准',
  },
  {
    id: 'siliconflow',
    name: '硅基流动 (SiliconFlow)',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: [
      'Qwen/Qwen2.5-7B-Instruct',
      'Qwen/Qwen2.5-72B-Instruct',
      'deepseek-ai/DeepSeek-V3',
      'THUDM/glm-4-9b-chat',
    ],
    enabled: true,
    note: '国内免代理高速推理节点，内置 Qwen 与加速版 DeepSeek 模型',
  },
  {
    id: 'volcengine',
    name: '火山引擎 (豆包 Ark)',
    protocol: 'openai_compatible',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    models: [
      'doubao-1-5-lite-32k-250115',
      'doubao-1-5-pro-32k-250115',
      'deepseek-v3-250324',
    ],
    enabled: true,
    note: '国内直连低延迟，支持豆包系列与方舟推理接入点（Endpoint ID）',
  },
  {
    id: 'dashscope',
    name: '阿里云百炼 (DashScope)',
    protocol: 'openai_compatible',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-turbo', 'qwen-plus', 'qwen-max', 'qwen-long'],
    enabled: true,
    note: '国内直连稳定，qwen-turbo 响应极快且新用户享免费额度',
  },
  {
    id: 'zhipu',
    name: '智谱 BigModel',
    protocol: 'openai_compatible',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4-flash', 'glm-4-air', 'glm-4-plus'],
    enabled: true,
    note: '国内免代理直连，glm-4-flash 免费高速，适合高频划词润色',
  },
  {
    id: 'github_copilot',
    name: 'GitHub Copilot',
    protocol: 'github_copilot',
    baseUrl: 'http://127.0.0.1:4141/v1',
    models: ['claude-opus-4', 'claude-sonnet-4', 'gpt-4o'],
    enabled: true,
    note: '支持填写本地合规 Copilot Bridge 端点或企业代理，使用 Copilot 订阅内模型',
  },
  {
    id: 'kimi',
    name: 'Kimi (Moonshot)',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['moonshot-v1-auto', 'kimi-latest'],
    enabled: true,
    note: '长上下文表现优秀，适合超长英文邮件总结',
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.minimax.chat/v1',
    models: ['MiniMax-Text-01', 'abab6.5s-chat'],
    enabled: true,
    note: '中文总结与自然翻译流畅',
  },
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    protocol: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o-mini', 'gpt-4o', 'o3-mini'],
    enabled: true,
    note: '通用英文职场润色与邮件写作标杆',
  },
  {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    models: ['claude-sonnet-4-20250514', 'claude-opus-4-20250514'],
    enabled: true,
    note: '母语级地道表达与细腻语气把控',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    enabled: true,
    note: '极速流式响应与超长邮件上下文处理',
  },
  {
    id: 'ollama',
    name: 'Ollama (本地开源)',
    protocol: 'openai_compatible',
    baseUrl: 'http://127.0.0.1:11434/v1',
    models: ['qwen2.5:14b', 'llama3.1:8b'],
    enabled: true,
    note: '完全离线本地运行，无需 API Key',
  },
];

export const DOMESTIC_PROVIDER_IDS = new Set<string>([
  'deepseek',
  'siliconflow',
  'volcengine',
  'dashscope',
  'zhipu',
  'kimi',
  'minimax',
]);

export function mergeBuiltInProviders(
  savedProviders?: ProviderConfig[]
): { providers: ProviderConfig[]; added: boolean } {
  if (!savedProviders || savedProviders.length === 0) {
    return { providers: DEFAULT_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })), added: false };
  }
  const existingIds = new Set(savedProviders.map((p) => p.id));
  const missing = DEFAULT_PROVIDERS.filter((p) => !existingIds.has(p.id)).map((p) => ({
    ...p,
    models: [...p.models],
  }));
  if (missing.length === 0) {
    return { providers: savedProviders, added: false };
  }
  return { providers: [...savedProviders, ...missing], added: true };
}

export const DEFAULT_ROUTES: Record<TaskType, ModelRoute> = {
  polish_fast: {
    taskType: 'polish_fast',
    providerId: 'deepseek',
    modelId: 'deepseek-chat',
    temperature: 0.35,
  },
  polish_explain: {
    taskType: 'polish_explain',
    providerId: 'deepseek',
    modelId: 'deepseek-chat',
    temperature: 0.25,
  },
  summarize_translate: {
    taskType: 'summarize_translate',
    providerId: 'deepseek',
    modelId: 'deepseek-chat',
    temperature: 0.2,
  },
  weekly_review: {
    taskType: 'weekly_review',
    providerId: 'deepseek',
    modelId: 'deepseek-reasoner',
    temperature: 0.3,
  },
};

export const DEFAULT_GLOSSARY: GlossaryTerm[] = [
  { id: 'g1', term: 'P1 Incident', note: '保留英文原词', enabled: true },
  { id: 'g2', term: 'Change Window', note: '变更窗口，保持英文', enabled: true },
  { id: 'g3', term: 'Rollback', note: '回滚操作，保持英文', enabled: true },
  { id: 'g4', term: 'SLA', note: '服务等级协议', enabled: true },
  { id: 'g5', term: 'RCA', note: '根因分析', enabled: true },
  { id: 'g6', term: 'POS', note: '门店收银系统', enabled: true },
  { id: 'g7', term: 'Store Ops', note: '门店运营团队', enabled: true },
  { id: 'g8', term: 'ERP', note: '核心业务系统', enabled: true },
];

export const DEFAULT_SETTINGS: AppSettings = {
  roleProfile:
    'Workplace professional communicating daily with global cross-functional teams, stakeholders, and partners via chat and email.',
  polishShortcut: 'CommandOrControl+Shift+R',
  summarizeShortcut: 'CommandOrControl+Shift+T',
  enablePrivacyMasking: false,
  privacyMaskingDefaultMigrated: true,
  demoMode: true,
  proxyUrl: '',
  language: 'zh-CN',
  theme: 'system',
};

export const SAMPLE_POLISH_INPUT =
  'Do you ever feel we spend too much time to chase the future, and forget how to live in the present?';

export const SAMPLE_POLISH_RESULT: PolishResult = {
  modelUsed: '本地静态示例',
  recommendedTone: 'natural',
  issueTags: ['chinglish', 'grammar_tense', 'word_choice'],
  variants: [
    {
      tone: 'natural',
      text: 'Do you ever feel like we spend so much time chasing the future that we forget to live in the present?',
      tipZh: '修正 "spend time doing" 搭配，并用 "so ... that" 替代中式并列结构，语气更轻盈自然。',
    },
    {
      tone: 'polite',
      text: 'I was just wondering—do you ever feel like we get so caught up chasing the future that we forget to enjoy the present?',
      tipZh: '用 "I was just wondering" 柔化开场，适合与朋友聊天或温和地开启一段深谈。',
    },
    {
      tone: 'formal',
      text: 'Do you ever reflect on how much of our time is spent pursuing the future, at the expense of living in the present?',
      tipZh: '使用 "reflect on" 与 "at the expense of"，表达更克制书面，适合随笔或演讲。',
    },
    {
      tone: 'concise',
      text: 'Do we spend so much time chasing tomorrow that we forget to live today?',
      tipZh: '收束字句，用 "tomorrow / today" 形成对称，更有留白感。',
    },
  ],
};

function buildSampleExplanation(revisedOpening: string): ExplanationResult {
  return {
    modelUsed: '本地静态示例',
    items: [
      {
        category: 'grammar_tense',
        originalSpan: 'spend too much time to chase',
        revisedSpan: 'spend so much time chasing',
        whyZh:
          '英语中 "spend time" 后固定接动名词（doing），而非不定式（to do）；用 "chasing" 更符合母语习惯。',
      },
      {
        category: 'sentence_structure',
        originalSpan: 'too much time ..., and forget how to live',
        revisedSpan: 'so much time ... that we forget to live',
        whyZh:
          '中文习惯用逗号和“并且”并列两层意思，英文用 "so ... that ..." 点出因果，句式更紧凑，也省去了冗余的 "how"。',
      },
      {
        category: 'tone_pragmatics',
        originalSpan: 'Do you ever feel',
        revisedSpan: revisedOpening,
        whyZh:
          '根据沟通对象调整开场语气：日常聊天加 "like" 更柔和，正式书面用 "reflect on" 更克制。',
      },
    ],
    reusablePatterns: [
      {
        pattern: 'Do you ever feel like we spend so much time [doing A] that we forget to [do B]?',
        usageZh: '日常聊天或随笔中，引出一个温和的反思式提问',
      },
      {
        pattern: 'I was just wondering—do you ever [verb] ...?',
        usageZh: '想自然开启一段走心对话时，用来轻巧铺垫',
      },
    ],
  };
}

export const SAMPLE_POLISH_EXPLANATIONS: Record<ToneKey, ExplanationResult> = {
  natural: buildSampleExplanation('Do you ever feel like'),
  polite: buildSampleExplanation('I was just wondering—do you ever feel like'),
  formal: buildSampleExplanation('Do you ever reflect on'),
  concise: buildSampleExplanation('Do we spend so much time'),
};

export const SAMPLE_LONG_EMAIL = `Subject: Urgent: EU Store POS Sync Latency & Upcoming Change Window (INC-20491)

Hi Tech Ops & Store Support teams,

Following up on the P1 Incident reported yesterday evening regarding intermittent POS transaction sync delays across 14 flagship stores in Western Europe.

Our database engineering team isolated the root cause to an unindexed batch query introduced in the ERP inventory sync job during Tuesday's release. While store checkout itself remained operational in offline-resilient mode, real-time stock visibility and click-and-collect order confirmations experienced a 15–25 minute lag.

Immediate mitigation:
- We throttled the batch sync interval from 2 minutes to 10 minutes at 22:40 CET, which reduced DB CPU load from 94% to 52%.
- No data loss occurred; all queued POS receipts have been reconciled as of 06:00 CET this morning.

Next steps & Action Items:
1. Infra / Ops Team: Please prepare the rollback plan and confirm our emergency Change Window for tonight 23:00–00:30 CET to deploy hotfix v4.12.3.
2. Store Ops Lead: Please notify regional store managers before 16:00 CET today and share any lingering discrepancies in the ServiceNow ticket INC-20491.
3. Engineering: Deliver the formal RCA document by Friday 12:00 CET for the weekly SLA review.

Please let us know by 14:00 CET if there are any blockers for tonight's deployment.

Best regards,
Marcus`;

export const SEED_RECORDS: PolishRecord[] = [
  {
    id: 'seed-1',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    sourceApp: 'Microsoft Teams',
    originalText: 'Hi Alex, please help to check if the rollback is finished, thanks.',
    adoptedText: 'Hi Alex, could you check if the rollback is complete? Thanks!',
    adoptedTone: 'natural',
    oneLineTip: '用 "could you check" 替代中式直译 "please help to check"',
    issueTags: ['chinglish', 'word_choice'],
    modelUsed: 'demo-preview',
    isStarred: true,
    explanation: {
      modelUsed: 'demo-preview',
      items: [
        {
          category: 'word_choice',
          originalSpan: 'please help to check',
          revisedSpan: 'could you check',
          whyZh: '"help to do" 是典型的中文“帮忙做某事”直译，英语母语者在 Teams 中更常直接用 "Could you check..." 或 "Could you take a look at..."。',
        },
        {
          category: 'word_choice',
          originalSpan: 'is finished',
          revisedSpan: 'is complete',
          whyZh: '在运维发布与变更场景中，形容 rollback 或 deployment 完成，用 "is complete" 比 "is finished" 更地道专业。',
        },
      ],
      reusablePatterns: [
        {
          pattern: 'Could you check if [task/change] is complete?',
          usageZh: '在 Teams 上确认变更、发布或排查是否完成时直接复用',
        },
      ],
    },
  },
  {
    id: 'seed-2',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    sourceApp: 'Microsoft Outlook',
    originalText: 'Because the change window is tight, so we suggest to postpone the ERP upgrade to next week.',
    adoptedText: 'Given the tight Change Window, we recommend postponing the ERP upgrade to next week.',
    adoptedTone: 'formal',
    oneLineTip: '去掉中式 "Because...so..." 连用，改用 "Given..." + "recommend doing"',
    issueTags: ['grammar_tense', 'chinglish', 'sentence_structure'],
    modelUsed: 'demo-preview',
    isStarred: true,
    explanation: {
      modelUsed: 'demo-preview',
      items: [
        {
          category: 'grammar_tense',
          originalSpan: 'Because ..., so ...',
          revisedSpan: 'Given the tight Change Window, ...',
          whyZh: '英语中 because 和 so 不能同时出现在同一个句子里。正式邮件用 "Given + 名词短语" 引出背景更干练。',
        },
        {
          category: 'grammar_tense',
          originalSpan: 'suggest to postpone',
          revisedSpan: 'recommend postponing',
          whyZh: 'suggest / recommend 后面不能直接接 to do，应接动名词（-ing）或 that 从句。',
        },
      ],
      reusablePatterns: [
        {
          pattern: 'Given [constraint], we recommend [verb-ing] ...',
          usageZh: '在邮件中因时间/资源限制提出延期或替代方案时复用',
        },
      ],
    },
  },
];
