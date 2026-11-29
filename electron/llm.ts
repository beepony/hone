import type {
  ExplanationResult,
  GlossaryTerm,
  PolishRecord,
  PolishResult,
  ProviderConfig,
  ReviewReport,
  SummarizeResult,
  ToneKey,
  TranslateResult,
} from '../src/types';
import { maskSensitiveText, restoreSensitiveText } from './privacy';
import {
  buildExplanationPrompts,
  buildPolishPrompts,
  buildReviewPrompts,
  buildSummarizePrompts,
  buildTranslatePrompts,
} from './prompts';

interface LlmCallParams {
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  temperature?: number;
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

async function callProviderJson<T>(params: LlmCallParams): Promise<T> {
  const { provider, apiKey, model, system, user, temperature = 0.3 } = params;
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };

  let responseText = '';

  if (provider.protocol === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    const res = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        max_tokens: 2400,
        temperature,
        system,
        messages: [{ role: 'user', content: user }],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Anthropic API (${res.status}): ${errBody.slice(0, 240)}`);
    }
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    responseText = data.content?.map((c) => c.text || '').join('') || '';
  } else if (provider.protocol === 'gemini') {
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          temperature,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API (${res.status}): ${errBody.slice(0, 240)}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    responseText = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  } else {
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`${provider.name} API (${res.status}): ${errBody.slice(0, 240)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    responseText = data.choices?.[0]?.message?.content || '';
  }

  const jsonStr = extractJsonString(responseText);
  return JSON.parse(jsonStr) as T;
}

export function inferRecommendedTone(sourceApp: string): ToneKey {
  const lower = (sourceApp || '').toLowerCase();
  if (lower.includes('outlook') || lower.includes('mail')) return 'formal';
  if (lower.includes('jira') || lower.includes('servicenow') || lower.includes('linear')) return 'concise';
  return 'natural';
}

export function generateDemoPolish(
  text: string,
  sourceApp: string,
  tweak?: string,
  tone: ToneKey = 'natural'
): PolishResult {
  const clean = text.trim();
  const isSample = clean.toLowerCase().includes('pos server issue');
  const suffix = tweak ? ` (${tweak})` : '';

  if (isSample) {
    const allSampleVariants: PolishResult['variants'] = [
      {
        tone: 'natural',
        text:
          tweak === '更短一点'
            ? 'Hi team, could you look into the POS server issue? It started last night and is impacting Store Ops.'
            : 'Hi team, could you take a quick look at the POS server issue? It started last night and has been impacting Store Ops.',
        tipZh: '用 "could you take a quick look" 替代中式 "please help to check"，修正过去时与现在完成进行时。',
      },
      {
        tone: 'polite',
        text: 'Hi team, would you mind looking into the POS server issue when you have a moment? It began last night and is currently affecting Store Ops. Thanks so much!',
        tipZh: '用 "would you mind... when you have a moment" 柔和催办语气，比 "asap" 更有协作感。',
      },
      {
        tone: 'formal',
        text: 'Hello team, please prioritize investigating the POS server issue. It has been ongoing since last evening and is currently impacting Store Ops. Any update would be appreciated.',
        tipZh: '改为正式邮件结构，用 "has been ongoing since last evening" 替代中式 "already happened since yesterday night"。',
      },
      {
        tone: 'concise',
        text: 'Hi team — POS server issue active since last night and impacting Store Ops. Could you investigate ASAP?',
        tipZh: '压缩冗余字词，故障状态前置，适合 Teams 紧急群或工单同步。',
      },
    ];
    const matched = allSampleVariants.find((v) => v.tone === tone) || allSampleVariants[0];
    return {
      modelUsed: '体验模式（内置示例）',
      recommendedTone: inferRecommendedTone(sourceApp),
      issueTags: ['chinglish', 'grammar_tense', 'word_choice', 'tone_harsh'],
      variants: [matched],
    };
  }

  const allGenericVariants: PolishResult['variants'] = [
    {
      tone: 'natural',
      text: `Hi team, could you take a look at this? ${clean}${suffix}`,
      tipZh: '配置 DeepSeek 等任意模型 API Key 后，即可对任意输入生成真实母语级润色。',
    },
    {
      tone: 'polite',
      text: `Hi team, would you mind helping check on this when you get a chance? ${clean}${suffix}`,
      tipZh: '柔和请求语气，适合跨团队协作与跟进。',
    },
    {
      tone: 'formal',
      text: `Hello team, I am writing to follow up on the following item: ${clean}${suffix}`,
      tipZh: '正式邮件句式结构，适合 Outlook 跨部门或向上沟通。',
    },
    {
      tone: 'concise',
      text: `Quick update / request: ${clean}${suffix}`,
      tipZh: '精简表达，突出重点。',
    },
  ];
  const matched = allGenericVariants.find((v) => v.tone === tone) || allGenericVariants[0];
  return {
    modelUsed: '体验模式（内置示例）',
    recommendedTone: inferRecommendedTone(sourceApp),
    issueTags: ['chinglish', 'word_choice'],
    variants: [matched],
  };
}

export function generateDemoExplanation(
  originalText: string,
  adoptedText: string,
  adoptedTone: ToneKey
): ExplanationResult {
  return {
    modelUsed: '体验模式（内置示例）',
    items: [
      {
        category: 'word_choice',
        originalSpan: 'please help to check',
        revisedSpan: 'could you take a quick look at',
        whyZh: '中文习惯说“请帮忙检查一下”，直译成 "please help to check" 会显得生硬且不地道。英语母语者在 Teams 中更自然地用 "Could you take a look at..." 或 "Could you check..."。',
      },
      {
        category: 'grammar_tense',
        originalSpan: 'already happened since yesterday night and affect',
        revisedSpan: 'started last night and has been impacting',
        whyZh: '1) 昨晚用 "last night" 而非 "yesterday night"；2) "happen" 是瞬间动词，不能接 "since" 表示持续；3) 故障从昨晚持续到现在并对门店有影响，用 "started ... and has been impacting" 时态最精准，同时补齐了第三人称单数/进行时一致。',
      },
      {
        category: 'tone_pragmatics',
        originalSpan: 'asap',
        revisedSpan: adoptedTone === 'polite' ? 'when you have a moment' : 'prioritize / take a quick look',
        whyZh: '在跨团队协作中，直接对平级同事写 "asap" 容易显得催促和施压；改用具体业务影响（impacting Store Ops）来传递紧迫性，对方会更愿意优先响应。',
      },
    ],
    reusablePatterns: [
      {
        pattern: 'Could you take a quick look at [issue]? It started [time] and is currently impacting [team/system].',
        usageZh: '在 Teams 上请求其他技术团队紧急排查故障时直接套用',
      },
      {
        pattern: 'Would you mind prioritizing [task] when you have a moment? Thanks so much!',
        usageZh: '需要礼貌催进度、又不想显得生硬时使用',
      },
    ],
  };
}

export function generateDemoSummarize(text: string): SummarizeResult {
  if (text.includes('INC-20491') || text.toLowerCase().includes('pos')) {
    return {
      modelUsed: '体验模式（内置示例）',
      tldr: '西欧 14 家旗舰店昨晚出现 POS 同步延迟（P1 Incident），根因已定位为 ERP 批量查询缺少索引；目前已通过限流缓解且无数据丢失，需今晚安排紧急 Change Window 发布热修复。',
      keyPoints: [
        '影响范围：门店正常离线结账未中断，但实时库存可见性与线上下单自提确认延迟约 15–25 分钟。',
        '根因定位：周二发布的 ERP 库存同步任务引入了未加索引的批量查询，导致数据库 CPU 飙升至 94%。',
        '当前状态：22:40 CET 将同步间隔调至 10 分钟后 CPU 降至 52%；今早 06:00 CET 已完成所有排队 POS 小票对账，无数据丢失。',
      ],
      actionItems: [
        'Infra / Ops 团队：准备 Rollback 方案，并确认今晚 23:00–00:30 CET 的紧急 Change Window 以部署 hotfix v4.12.3（如有阻塞需在今天 14:00 CET 前反馈）。',
        'Store Ops 负责人：今天 16:00 CET 前通知区域店长，并在工单 INC-20491 中同步残留差异。',
        'Engineering 团队：本周五 12:00 CET 前提交正式 RCA 报告用于周度 SLA 复盘。',
      ],
    };
  }
  return {
    modelUsed: '体验模式（内置示例）',
    tldr: '已读取你的长文本内容。在「模型与设置」中填入 DeepSeek / Kimi / Claude / Gemini 等任意 API Key 后，即可实时生成结构化中文摘要。',
    keyPoints: [
      `当前文本约 ${text.trim().split(/\s+/).length} 词，支持数千词长邮件链一键提炼。`,
      '自动保留 POS、ERP、P1 Incident、SLA、Change Window 等 IT/运维专业术语。',
    ],
    actionItems: ['前往左侧「模型与设置」关闭体验模式并配置 API Key，即可解锁真实 AI 总结。'],
  };
}

export function generateDemoTranslate(text: string): TranslateResult {
  const hasChinese = /[\u4e00-\u9fa5]/.test(text);
  if (hasChinese) {
    return {
      modelUsed: '体验模式（内置示例）',
      detectedDirection: 'zh_to_en',
      translatedText:
        '[Demo Preview] Configured with any LLM API key in Settings, this will translate your Chinese draft into natural, idiomatic IT/Tech workplace English.',
    };
  }
  if (text.includes('INC-20491')) {
    return {
      modelUsed: '体验模式（内置示例）',
      detectedDirection: 'en_to_zh',
      translatedText: `主题：紧急：欧洲门店 POS 同步延迟与即将到来的 Change Window（INC-20491）

各位 Tech Ops 与门店支持团队：

现跟进昨晚报告的 P1 Incident：西欧 14 家旗舰店出现间歇性 POS 交易同步延迟。

数据库工程团队已将根因定位为周二发布中 ERP 库存同步任务引入的一条未加索引的批量查询。尽管门店收银本身在离线容灾模式下保持正常运行，但实时库存可见性与线上下单门店自提（click-and-collect）确认出现了 15–25 分钟的延迟。

临时缓解措施：
- 我们于 22:40 CET 将批量同步间隔从 2 分钟调整为 10 分钟，数据库 CPU 负载从 94% 降至 52%。
- 未发生任何数据丢失；截至今日 06:00 CET，所有排队的 POS 小票均已完成对账。

后续步骤与行动项：
1. Infra / Ops 团队：请准备 Rollback 方案，并确认今晚 23:00–00:30 CET 的紧急 Change Window，用于部署热修复 v4.12.3。
2. Store Ops 负责人：请于今日 16:00 CET 前通知区域店长，并在 ServiceNow 工单 INC-20491 中同步任何残留差异。
3. Engineering 团队：请于本周五 12:00 CET 前提交正式 RCA 文档，供周度 SLA 复盘使用。

如果今晚部署存在任何阻塞项，请于 14:00 CET 前告知我们。

祝好，
Marcus`,
    };
  }
  return {
    modelUsed: '体验模式（内置示例）',
    detectedDirection: 'en_to_zh',
    translatedText:
      '【体验模式预览】当前展示了翻译界面效果。前往「模型与设置」配置 DeepSeek / Kimi / Gemini / Claude 等模型 API Key 后，将自动保留你的专业术语并生成自然流畅的职场译文。',
  };
}

export async function runPolish(params: {
  text: string;
  sourceApp: string;
  tone?: ToneKey;
  tweakInstruction?: string;
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
  roleProfile: string;
  glossary: GlossaryTerm[];
  enableMasking: boolean;
  demoMode: boolean;
}): Promise<PolishResult> {
  const targetTone: ToneKey = params.tone || 'natural';
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 380));
    return generateDemoPolish(params.text, params.sourceApp, params.tweakInstruction, targetTone);
  }

  const { maskedText, replacements } = maskSensitiveText(params.text, params.enableMasking);
  const { system, user } = buildPolishPrompts({
    text: maskedText,
    roleProfile: params.roleProfile,
    glossary: params.glossary,
    sourceApp: params.sourceApp,
    tone: targetTone,
    tweakInstruction: params.tweakInstruction,
  });

  const raw = await callProviderJson<{
    variant?: PolishResult['variants'][number];
    variants?: PolishResult['variants'];
    issueTags?: string[];
  }>({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
  });

  const rawVariants = raw.variant
    ? [{ ...raw.variant, tone: raw.variant.tone || targetTone }]
    : raw.variants || [];

  return {
    variants: rawVariants.map((v) => ({
      ...v,
      tone: v.tone || targetTone,
      text: restoreSensitiveText(v.text, replacements),
    })),
    issueTags: raw.issueTags || [],
    modelUsed: `${params.provider.name} · ${params.model}`,
    recommendedTone: inferRecommendedTone(params.sourceApp),
  };
}

export async function runExplain(params: {
  originalText: string;
  adoptedText: string;
  adoptedTone: ToneKey;
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
  roleProfile: string;
  enableMasking: boolean;
  demoMode: boolean;
}): Promise<ExplanationResult> {
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 320));
    return generateDemoExplanation(params.originalText, params.adoptedText, params.adoptedTone);
  }

  const origMask = maskSensitiveText(params.originalText, params.enableMasking);
  const adoptedMask = maskSensitiveText(params.adoptedText, params.enableMasking);
  const allReplacements = [...origMask.replacements, ...adoptedMask.replacements];

  const { system, user } = buildExplanationPrompts({
    originalText: origMask.maskedText,
    adoptedText: adoptedMask.maskedText,
    adoptedTone: params.adoptedTone,
    roleProfile: params.roleProfile,
  });

  const raw = await callProviderJson<Omit<ExplanationResult, 'modelUsed'>>({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
  });

  return {
    items: (raw.items || []).map((item) => ({
      ...item,
      originalSpan: restoreSensitiveText(item.originalSpan, allReplacements),
      revisedSpan: restoreSensitiveText(item.revisedSpan, allReplacements),
      whyZh: restoreSensitiveText(item.whyZh, allReplacements),
    })),
    reusablePatterns: raw.reusablePatterns || [],
    modelUsed: `${params.provider.name} · ${params.model}`,
  };
}

export async function runSummarize(params: {
  text: string;
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
  roleProfile: string;
  glossary: GlossaryTerm[];
  enableMasking: boolean;
  demoMode: boolean;
}): Promise<SummarizeResult> {
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 420));
    return generateDemoSummarize(params.text);
  }

  const { maskedText, replacements } = maskSensitiveText(params.text, params.enableMasking);
  const { system, user } = buildSummarizePrompts({
    text: maskedText,
    glossary: params.glossary,
    roleProfile: params.roleProfile,
  });

  const raw = await callProviderJson<Omit<SummarizeResult, 'modelUsed'>>({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
  });

  return {
    tldr: restoreSensitiveText(raw.tldr || '', replacements),
    keyPoints: (raw.keyPoints || []).map((p) => restoreSensitiveText(p, replacements)),
    actionItems: (raw.actionItems || []).map((a) => restoreSensitiveText(a, replacements)),
    modelUsed: `${params.provider.name} · ${params.model}`,
  };
}

export async function runTranslate(params: {
  text: string;
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
  roleProfile: string;
  glossary: GlossaryTerm[];
  enableMasking: boolean;
  demoMode: boolean;
}): Promise<TranslateResult> {
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 380));
    return generateDemoTranslate(params.text);
  }

  const { maskedText, replacements } = maskSensitiveText(params.text, params.enableMasking);
  const { system, user } = buildTranslatePrompts({
    text: maskedText,
    glossary: params.glossary,
    roleProfile: params.roleProfile,
  });

  const raw = await callProviderJson<Omit<TranslateResult, 'modelUsed'>>({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
  });

  return {
    detectedDirection: raw.detectedDirection || 'en_to_zh',
    translatedText: restoreSensitiveText(raw.translatedText || '', replacements),
    modelUsed: `${params.provider.name} · ${params.model}`,
  };
}

export async function runWeeklyReview(params: {
  records: PolishRecord[];
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
  roleProfile: string;
  demoMode: boolean;
}): Promise<ReviewReport> {
  const polishOnlyRecords = params.records.filter(
    (r) => !r.recordType || r.recordType === 'polish'
  );
  const now = new Date();
  const periodLabel = `最近 ${polishOnlyRecords.length} 条润色语料复盘`;

  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 500));
    return {
      id: `report-${Date.now()}`,
      createdAt: now.toISOString(),
      periodLabel,
      recordCount: polishOnlyRecords.length,
      modelUsed: '体验模式（内置示例）',
      topIssues: [
        {
          title: '高频中式请求句式（"please help to..."）',
          count: Math.max(2, Math.ceil(params.records.length * 0.5)),
          diagnosisZh: '在中文里“请帮忙看下/处理下”很礼貌，但直译为 "please help to check" 在英文职场中偏中式。改用 "Could you take a look at..." 或 "Would you mind checking..." 会立刻自然很多。',
          examples: [
            {
              original: 'Hi Alex, please help to check if the rollback is finished.',
              revised: 'Hi Alex, could you check if the rollback is complete?',
            },
          ],
        },
        {
          title: '关联词冗余与动词搭配（Because...so / suggest to do）',
          count: Math.max(1, Math.floor(params.records.length * 0.3)),
          diagnosisZh: '受中文“因为……所以……”习惯影响，偶发在同一句中连用 because 和 so；此外 suggest / recommend 后应接动名词（-ing）而非 to do。',
          examples: [
            {
              original: 'Because the change window is tight, so we suggest to postpone...',
              revised: 'Given the tight Change Window, we recommend postponing...',
            },
          ],
        },
      ],
      phrasebook: [
        {
          scenario: 'Teams 请求排查',
          expression: 'Could you take a quick look at [issue] when you have a moment?',
          tipZh: '自然且不带压迫感，适合跨团队日常协作',
        },
        {
          scenario: '确认变更/发布完成',
          expression: 'Could you confirm once the [rollback/deployment] is complete?',
          tipZh: '用 complete 替代 finished 更贴合运维语境',
        },
        {
          scenario: '提议延期 / 调整窗口',
          expression: 'Given the tight Change Window, we recommend postponing [item] to [time].',
          tipZh: 'Outlook 正式邮件高分句式，简洁克制',
        },
      ],
      nextFocus: [
        '本周在 Teams 发消息时，刻意把所有 "please help to..." 替换为 "Could you..." 或 "Would you mind..."。',
        '写 Outlook 邮件解释原因时，尝试用 "Given [名词短语], ..." 开头，避免 because/so 连用。',
      ],
    };
  }

  const { system, user } = buildReviewPrompts({
    records: polishOnlyRecords,
    roleProfile: params.roleProfile,
  });

  const raw = await callProviderJson<{
    topIssues: ReviewReport['topIssues'];
    phrasebook: ReviewReport['phrasebook'];
    nextFocus: string[];
  }>({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
  });

  return {
    id: `report-${Date.now()}`,
    createdAt: now.toISOString(),
    periodLabel,
    recordCount: polishOnlyRecords.length,
    modelUsed: `${params.provider.name} · ${params.model}`,
    topIssues: raw.topIssues || [],
    phrasebook: raw.phrasebook || [],
    nextFocus: raw.nextFocus || [],
  };
}

export async function testProviderConnection(params: {
  provider: ProviderConfig;
  apiKey: string;
  model: string;
}): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  try {
    await callProviderJson<{ status: string }>({
      provider: params.provider,
      apiKey: params.apiKey,
      model: params.model,
      system: 'Return strictly {"status":"ok"}',
      user: 'ping',
      temperature: 0,
    });
    return {
      ok: true,
      latencyMs: Date.now() - start,
      message: `连接成功 · ${params.model} (${Date.now() - start}ms)`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchProviderModels(params: {
  provider: ProviderConfig;
  apiKey: string;
}): Promise<{ ok: boolean; models: string[]; message: string }> {
  const { provider, apiKey } = params;
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };

  try {
    if (provider.protocol === 'gemini') {
      const url = `${baseUrl}/models?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, { headers });
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 200)}`);
      }
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const models = (data.models || [])
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
      return { ok: true, models, message: `已拉取 ${models.length} 个可用模型` };
    }

    if (provider.protocol === 'anthropic') {
      if (apiKey) headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const res = await fetch(`${baseUrl}/models`, { headers });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ id?: string; name?: string }>;
    };
    const rawList = data.data || data.models || [];
    const models: string[] = rawList
      .map((item) => {
        if (typeof item.id === 'string' && item.id) return item.id;
        if ('name' in item && typeof item.name === 'string' && item.name) return item.name;
        return '';
      })
      .filter((id): id is string => Boolean(id));

    if (models.length === 0) {
      return { ok: false, models: [], message: '接口未返回模型列表，请手动填写模型 ID' };
    }
    return { ok: true, models, message: `已拉取 ${models.length} 个可用模型` };
  } catch (err) {
    return {
      ok: false,
      models: [],
      message: `拉取模型失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
