import type {
  AppLocale,
  ExplanationResult,
  PolishRecord,
  PolishResult,
  ReviewReport,
  ReviewScope,
  ThemeMode,
  ToneKey,
  TranslationDirection,
} from '../types';
import { MESSAGES, type MessageKey } from './messages';

export type { MessageKey };

export const DEFAULT_LOCALE: AppLocale = 'zh-CN';

export const LOCALE_OPTIONS: ReadonlyArray<{
  value: AppLocale;
  shortLabel: string;
  nativeLabel: string;
  aiLanguageName: string;
}> = [
  { value: 'zh-CN', shortLabel: '中', nativeLabel: '简体中文', aiLanguageName: 'Simplified Chinese' },
  { value: 'en', shortLabel: 'EN', nativeLabel: 'English', aiLanguageName: 'English' },
  { value: 'ja', shortLabel: '日', nativeLabel: '日本語', aiLanguageName: 'Japanese' },
  { value: 'ko', shortLabel: '한', nativeLabel: '한국어', aiLanguageName: 'Korean' },
];

export function normalizeLocale(locale?: string | null): AppLocale {
  if (locale === 'zh-CN' || locale === 'en' || locale === 'ja' || locale === 'ko') {
    return locale;
  }
  return DEFAULT_LOCALE;
}

export function getLocaleOption(locale?: string | null) {
  const normalized = normalizeLocale(locale);
  return LOCALE_OPTIONS.find((item) => item.value === normalized) || LOCALE_OPTIONS[0];
}

export function translate(
  locale: AppLocale | undefined,
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  const normalized = normalizeLocale(locale);
  const template = MESSAGES[normalized][key] ?? MESSAGES[DEFAULT_LOCALE][key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_match, token: string) =>
    token in params ? String(params[token]) : `{${token}}`
  );
}

const TONE_ENGLISH_LABELS: Record<ToneKey, { label: string; shortcut: string }> = {
  natural: { label: 'Natural', shortcut: '1' },
  polite: { label: 'Polite', shortcut: '2' },
  formal: { label: 'Formal', shortcut: '3' },
  concise: { label: 'Concise', shortcut: '4' },
};

export function getToneMeta(locale: AppLocale, tone: ToneKey) {
  const base = TONE_ENGLISH_LABELS[tone];
  const localizedLabel = translate(locale, `tone.${tone}.label` as MessageKey);
  const shortLabel = translate(locale, `tone.${tone}.short` as MessageKey);
  const desc = translate(locale, `tone.${tone}.desc` as MessageKey);
  const showSubLabel = locale !== 'en';
  return {
    label: base.label,
    localizedLabel,
    shortLabel,
    desc,
    shortcut: base.shortcut,
    showSubLabel,
    heading: showSubLabel ? `${base.label} · ${localizedLabel}` : base.label,
  };
}

export function getIssueTagLabel(locale: AppLocale, tag: string): string {
  const key = `tag.${tag}` as MessageKey;
  if (key in MESSAGES['zh-CN']) {
    return translate(locale, key);
  }
  return tag;
}

const EXPLANATION_CATEGORY_COLORS: Record<string, string> = {
  grammar_tense:
    'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  word_choice:
    'bg-blue-50 text-blue-700 border-blue-200/70 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  sentence_structure:
    'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
  tone_pragmatics:
    'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
};

export function getExplanationCategoryMeta(locale: AppLocale, category: string) {
  const key = `expCat.${category}` as MessageKey;
  const label =
    key in MESSAGES['zh-CN']
      ? translate(locale, key)
      : translate(locale, 'expCat.default');
  const color =
    EXPLANATION_CATEGORY_COLORS[category] ||
    'bg-slate-50 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700';
  return { label, color };
}

export function getQuickReplyPresets(locale: AppLocale): Array<{ label: string; intent: string }> {
  const keys = ['ack', 'agree', 'defer', 'followup', 'moreInfo'] as const;
  return keys.map((id) => ({
    label: translate(locale, `replyPreset.${id}.label` as MessageKey),
    intent: translate(locale, `replyPreset.${id}.intent` as MessageKey),
  }));
}

export function getDirectionLabel(
  locale: AppLocale,
  direction: TranslationDirection,
  compact = false
): string {
  const prefix = compact ? 'dirShort' : 'dir';
  const key = `${prefix}.${direction}` as MessageKey;
  if (key in MESSAGES['zh-CN']) {
    return translate(locale, key);
  }
  return translate(locale, compact ? 'dirShort.auto_to_en' : 'dir.auto_to_en');
}

export function getThemeLabel(locale: AppLocale, theme: ThemeMode): string {
  return translate(locale, `theme.${theme}` as MessageKey);
}

export function formatDateLocalized(locale: AppLocale, date: Date): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (locale === 'zh-CN' || locale === 'ja') {
    return `${year}年${month}月${day}日`;
  }
  if (locale === 'ko') {
    return `${year}년 ${month}월 ${day}일`;
  }
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTimeLocalized(locale: AppLocale, iso: string): string {
  const date = new Date(iso);
  const localeTag =
    locale === 'zh-CN' ? 'zh-CN' : locale === 'ja' ? 'ja-JP' : locale === 'ko' ? 'ko-KR' : 'en-US';
  return date.toLocaleString(localeTag);
}

const SAMPLE_TIPS: Record<AppLocale, Record<ToneKey, string>> = {
  'zh-CN': {
    natural: '修正 "spend time doing" 搭配，并用 "so ... that" 替代中式并列结构，语气更轻盈自然。',
    polite: '用 "I was just wondering" 柔化开场，适合与朋友聊天或温和地开启一段深谈。',
    formal: '使用 "reflect on" 与 "at the expense of"，表达更克制书面，适合随笔或演讲。',
    concise: '收束字句，用 "tomorrow / today" 形成对称，更有留白感。',
  },
  en: {
    natural: 'Uses "spend time doing" and "so ... that" for effortless native rhythm.',
    polite: 'Softens the opening with "I was just wondering" for a warm, thoughtful conversation.',
    formal: 'Elevates phrasing with "reflect on" and "at the expense of" for essays or speeches.',
    concise: 'Tightens the sentence with crisp "tomorrow / today" symmetry.',
  },
  ja: {
    natural: '「spend time doing」と「so ... that」に整え、自然で滑らかな英語表現にしました。',
    polite: '「I was just wondering」で柔らかく切り出し、会話になじむ丁寧な印象にします。',
    formal: '「reflect on」「at the expense of」を用い、落ち着いたフォーマルな文体に整えました。',
    concise: '「tomorrow / today」の対比で語数を絞り、余韻のある簡潔な表現にしました。',
  },
  ko: {
    natural: '"spend time doing"과 "so ... that" 구문으로 원어민처럼 자연스럽게 다듬었습니다.',
    polite: '"I was just wondering"으로 부드럽게 열어 대화나 공감 섞인 질문에 어울립니다.',
    formal: '"reflect on"과 "at the expense of"를 사용해 차분하고 격식 있는 문체로 높였습니다.',
    concise: '"tomorrow / today" 대조로 문장을 압축해 간결하고 여운 있게 표현했습니다.',
  },
};

export function getLocalizedSamplePolish(locale: AppLocale): PolishResult {
  const tips = SAMPLE_TIPS[normalizeLocale(locale)];
  return {
    modelUsed: translate(locale, 'sample.modelUsed'),
    recommendedTone: 'natural',
    issueTags: ['chinglish', 'grammar_tense', 'word_choice'],
    variants: [
      {
        tone: 'natural',
        text: 'Do you ever feel like we spend so much time chasing the future that we forget to live in the present?',
        tipZh: tips.natural,
      },
      {
        tone: 'polite',
        text: 'I was just wondering—do you ever feel like we get so caught up chasing the future that we forget to enjoy the present?',
        tipZh: tips.polite,
      },
      {
        tone: 'formal',
        text: 'Do you ever reflect on how much of our time is spent pursuing the future, at the expense of living in the present?',
        tipZh: tips.formal,
      },
      {
        tone: 'concise',
        text: 'Do we spend so much time chasing tomorrow that we forget to live today?',
        tipZh: tips.concise,
      },
    ],
  };
}

const SAMPLE_EXPLANATION_COPY: Record<
  AppLocale,
  {
    grammarWhy: string;
    structureWhy: string;
    toneWhy: string;
    pattern1Usage: string;
    pattern2Usage: string;
  }
> = {
  'zh-CN': {
    grammarWhy:
      '英语中 "spend time" 后固定接动名词（doing），而非不定式（to do）；用 "chasing" 更符合母语习惯。',
    structureWhy:
      '中文习惯用逗号和“并且”并列两层意思，英文用 "so ... that ..." 点出因果，句式更紧凑，也省去了冗余的 "how"。',
    toneWhy:
      '根据沟通对象调整开场语气：日常聊天加 "like" 更柔和，正式书面用 "reflect on" 更克制。',
    pattern1Usage: '日常聊天或随笔中，引出一个温和的反思式提问',
    pattern2Usage: '想自然开启一段走心对话时，用来轻巧铺垫',
  },
  en: {
    grammarWhy:
      '"Spend time" pairs with a gerund (doing) rather than an infinitive (to do), so "chasing" sounds much more natural.',
    structureWhy:
      'Connecting the two clauses with "so ... that ..." clarifies cause and effect and trims the redundant "how".',
    toneWhy:
      'Adjusts the opening to match the setting: "feel like" feels conversational, while "reflect on" fits formal writing.',
    pattern1Usage: 'Introduce a gentle reflective question in conversation or essays',
    pattern2Usage: 'Soften the opening when starting a thoughtful chat',
  },
  ja: {
    grammarWhy:
      '英語では「spend time」の後に不定詞（to do）ではなく動名詞（doing）が続くため、「chasing」が自然です。',
    structureWhy:
      '「so ... that ...」で因果関係をつなぐことで文が引き締まり、冗長な「how」も省けます。',
    toneWhy:
      '相手に合わせて冒頭を調整：日常会話なら「feel like」、フォーマルな文章なら「reflect on」が自然です。',
    pattern1Usage: '日常会話やエッセイで穏やかな問いかけを切り出すときに使えます',
    pattern2Usage: '深い話題を自然に切り出すときのクッション表現として便利です',
  },
  ko: {
    grammarWhy:
      '영어에서는 "spend time" 뒤에 to부정사가 아니라 동명사(-ing)가 오므로 "chasing"이 자연스럽습니다.',
    structureWhy:
      '"so ... that ..." 구문으로 인과를 연결하면 문장이 더 간결해지고 불필요한 "how"도 줄일 수 있습니다.',
    toneWhy:
      '상황에 맞게 도입 어조를 조절합니다. 일상 대화는 "feel like", 격식 있는 글은 "reflect on"이 어울립니다.',
    pattern1Usage: '일상 대화나 에세이에서 부드러운 성찰형 질문을 꺼낼 때 활용',
    pattern2Usage: '진지한 대화를 부담 없이 자연스럽게 시작할 때 사용',
  },
};

export function getLocalizedSampleExplanations(
  locale: AppLocale
): Record<ToneKey, ExplanationResult> {
  const copy = SAMPLE_EXPLANATION_COPY[normalizeLocale(locale)];
  const modelUsed = translate(locale, 'sample.modelUsed');
  const build = (revisedOpening: string): ExplanationResult => ({
    modelUsed,
    items: [
      {
        category: 'grammar_tense',
        originalSpan: 'spend too much time to chase',
        revisedSpan: 'spend so much time chasing',
        whyZh: copy.grammarWhy,
      },
      {
        category: 'sentence_structure',
        originalSpan: 'too much time ..., and forget how to live',
        revisedSpan: 'so much time ... that we forget to live',
        whyZh: copy.structureWhy,
      },
      {
        category: 'tone_pragmatics',
        originalSpan: 'Do you ever feel',
        revisedSpan: revisedOpening,
        whyZh: copy.toneWhy,
      },
    ],
    reusablePatterns: [
      {
        pattern: 'Do you ever feel like we spend so much time [doing A] that we forget to [do B]?',
        usageZh: copy.pattern1Usage,
      },
      {
        pattern: 'I was just wondering—do you ever [verb] ...?',
        usageZh: copy.pattern2Usage,
      },
    ],
  });
  return {
    natural: build('Do you ever feel like'),
    polite: build('I was just wondering—do you ever feel like'),
    formal: build('Do you ever reflect on'),
    concise: build('Do we spend so much time'),
  };
}

const PROVIDER_NOTES: Record<AppLocale, Record<string, string>> = {
  'zh-CN': {
    deepseek: '响应快、成本低，对中式英语问题诊断精准',
    siliconflow: '国内免代理高速推理节点，内置 Qwen 与加速版 DeepSeek 模型',
    volcengine: '国内直连低延迟，支持豆包系列与方舟推理接入点（Endpoint ID）',
    dashscope: '国内直连稳定，qwen-turbo 响应极快且新用户享免费额度',
    zhipu: '国内免代理直连，glm-4-flash 免费高速，适合高频划词润色',
    github_copilot: '支持填写本地合规 Copilot Bridge 端点或企业代理，使用 Copilot 订阅内模型',
    kimi: '长上下文表现优秀，适合超长英文邮件总结',
    minimax: '中文总结与自然翻译流畅',
    openai: '通用英文职场润色与邮件写作标杆',
    anthropic: '母语级地道表达与细腻语气把控',
    gemini: '极速流式响应与超长邮件上下文处理',
    ollama: '完全离线本地运行，无需 API Key',
  },
  en: {
    deepseek: 'Fast, cost-effective, and sharp on cross-language writing diagnostics',
    siliconflow: 'High-speed China direct endpoint hosting Qwen and accelerated DeepSeek models',
    volcengine: 'Low-latency China direct endpoint supporting Doubao and Ark Endpoint IDs',
    dashscope: 'Reliable Alibaba Cloud endpoint with fast qwen-turbo inference',
    zhipu: 'Direct BigModel endpoint with fast glm-4-flash for frequent quick edits',
    github_copilot: 'Connect to a local compliant Copilot Bridge or enterprise proxy',
    kimi: 'Strong long-context handling, ideal for lengthy email threads',
    minimax: 'Smooth summarization and natural bilingual translation',
    openai: 'Benchmark models for workplace polishing and email drafting',
    anthropic: 'Native-level phrasing and nuanced tone control',
    gemini: 'Ultra-fast streaming and huge context windows for long threads',
    ollama: 'Fully offline local models with no API key required',
  },
  ja: {
    deepseek: '高速かつ低コストで、表現の改善ポイントを的確に診断します',
    siliconflow: 'Qwen や高速版 DeepSeek を提供する中国直結の高速推論ノード',
    volcengine: '低遅延の中国直結ノード。Doubao 系や Ark Endpoint ID に対応',
    dashscope: '安定した接続と高速な qwen-turbo を備えた Alibaba Cloud サービス',
    zhipu: '高速な glm-4-flash を備え、頻繁な選択推敲に最適',
    github_copilot: 'ローカルの Copilot Bridge または社内プロキシ経由で接続可能',
    kimi: '長い文脈に強く、長文メールの要約に最適',
    minimax: '自然な要約と翻訳表現に強み',
    openai: 'ビジネス英語の推敲・メール作成の定番モデル',
    anthropic: 'ネイティブ水準の自然な言い回しと繊細なトーン調整',
    gemini: '高速ストリーミングと超長文メール処理に優れます',
    ollama: '完全オフラインのローカル実行。API キー不要',
  },
  ko: {
    deepseek: '빠르고 비용 효율적이며 어색한 표현 진단에 뛰어납니다',
    siliconflow: 'Qwen 및 가속 DeepSeek 모델을 제공하는 고속 추론 엔드포인트',
    volcengine: '저지연 직연결로 Doubao 시리즈와 Ark Endpoint ID를 지원합니다',
    dashscope: '안정적인 연결과 빠른 qwen-turbo 추론을 제공합니다',
    zhipu: '빠른 glm-4-flash로 잦은 실시간 문장 다듬기에 적합합니다',
    github_copilot: '로컬 Copilot Bridge 또는 사내 프록시 엔드포인트 연결 지원',
    kimi: '긴 컨텍스트 처리가 뛰어나 긴 이메일 요약에 적합합니다',
    minimax: '자연스러운 요약과 번역 품질을 제공합니다',
    openai: '비즈니스 영어 다듬기 및 이메일 작성의 표준 모델',
    anthropic: '원어민 수준의 자연스러운 표현과 섬세한 톤 조절',
    gemini: '초고속 스트리밍과 긴 이메일 스레드 처리에 강점',
    ollama: '완전 오프라인 로컬 실행, API 키 불필요',
  },
};

export function getLocalizedProviderNote(
  locale: AppLocale,
  providerId: string,
  fallbackNote?: string
): string {
  const normalized = normalizeLocale(locale);
  const mapped = PROVIDER_NOTES[normalized][providerId];
  if (mapped) return mapped;
  return fallbackNote || translate(normalized, 'settings.customProviderNote');
}

const BUILTIN_PROVIDER_NAMES: Record<AppLocale, Record<string, string>> = {
  'zh-CN': {
    siliconflow: '硅基流动 (SiliconFlow)',
    volcengine: '火山引擎 (豆包 Ark)',
    dashscope: '阿里云百炼 (DashScope)',
    zhipu: '智谱 BigModel',
    ollama: 'Ollama (本地开源)',
  },
  en: {
    siliconflow: 'SiliconFlow',
    volcengine: 'Volcengine (Doubao Ark)',
    dashscope: 'Alibaba Cloud DashScope',
    zhipu: 'Zhipu BigModel',
    ollama: 'Ollama (Local)',
  },
  ja: {
    siliconflow: 'SiliconFlow',
    volcengine: 'Volcengine (Doubao Ark)',
    dashscope: 'Alibaba Cloud DashScope',
    zhipu: 'Zhipu BigModel',
    ollama: 'Ollama (ローカル)',
  },
  ko: {
    siliconflow: 'SiliconFlow',
    volcengine: 'Volcengine (Doubao Ark)',
    dashscope: 'Alibaba Cloud DashScope',
    zhipu: 'Zhipu BigModel',
    ollama: 'Ollama (로컬)',
  },
};

export function getLocalizedProviderName(
  locale: AppLocale,
  providerId: string,
  fallbackName: string
): string {
  const normalized = normalizeLocale(locale);
  const defaultZhName = BUILTIN_PROVIDER_NAMES['zh-CN'][providerId];
  if (!defaultZhName) return fallbackName;
  const isDefaultName = Object.values(BUILTIN_PROVIDER_NAMES).some(
    (map) => map[providerId] === fallbackName
  );
  if (!isDefaultName) return fallbackName;
  return BUILTIN_PROVIDER_NAMES[normalized][providerId] || fallbackName;
}

const BUILTIN_GLOSSARY_NOTES: Record<AppLocale, Record<string, string>> = {
  'zh-CN': {
    g1: '保留英文原词',
    g2: '变更窗口，保持英文',
    g3: '回滚操作，保持英文',
    g4: '服务等级协议',
    g5: '根因分析',
    g6: '门店收银系统',
    g7: '门店运营团队',
    g8: '核心业务系统',
  },
  en: {
    g1: 'Keep original English term',
    g2: 'Change window (keep verbatim)',
    g3: 'Rollback procedure (keep verbatim)',
    g4: 'Service Level Agreement',
    g5: 'Root Cause Analysis',
    g6: 'Point of Sale system',
    g7: 'Store Operations team',
    g8: 'Enterprise Resource Planning',
  },
  ja: {
    g1: '英語表記を維持',
    g2: '変更ウィンドウ（英語維持）',
    g3: 'ロールバック（英語維持）',
    g4: 'サービスレベル契約',
    g5: '根本原因分析',
    g6: '店舗 POS システム',
    g7: '店舗運営チーム',
    g8: '基幹業務システム',
  },
  ko: {
    g1: '영문 원어 유지',
    g2: '변경 윈도우 (영문 유지)',
    g3: '롤백 작업 (영문 유지)',
    g4: '서비스 수준 협약',
    g5: '근본 원인 분석',
    g6: '매장 POS 시스템',
    g7: '매장 운영팀',
    g8: '전사적 자원 관리 시스템',
  },
};

export function getLocalizedGlossaryNote(
  locale: AppLocale,
  termId: string,
  note: string
): string {
  const normalized = normalizeLocale(locale);
  const defaultZhNote = BUILTIN_GLOSSARY_NOTES['zh-CN'][termId];
  if (!defaultZhNote) return note;
  const isDefaultNote = Object.values(BUILTIN_GLOSSARY_NOTES).some(
    (map) => map[termId] === note
  );
  if (!isDefaultNote) return note;
  return BUILTIN_GLOSSARY_NOTES[normalized][termId] || note;
}

interface LocalizedSeedCopy {
  oneLineTip: string;
  itemWhys: string[];
  patternUsages: string[];
}

const SEED_RECORD_COPY: Record<AppLocale, Record<'seed-1' | 'seed-2', LocalizedSeedCopy>> = {
  'zh-CN': {
    'seed-1': {
      oneLineTip: '用 "could you check" 替代中式直译 "please help to check"',
      itemWhys: [
        '"help to do" 是典型的中文“帮忙做某事”直译，英语母语者在 Teams 中更常直接用 "Could you check..." 或 "Could you take a look at..."。',
        '在运维发布与变更场景中，形容 rollback 或 deployment 完成，用 "is complete" 比 "is finished" 更地道专业。',
      ],
      patternUsages: ['在 Teams 上确认变更、发布或排查是否完成时直接复用'],
    },
    'seed-2': {
      oneLineTip: '去掉中式 "Because...so..." 连用，改用 "Given..." + "recommend doing"',
      itemWhys: [
        '英语中 because 和 so 不能同时出现在同一个句子里。正式邮件用 "Given + 名词短语" 引出背景更干练。',
        'suggest / recommend 后面不能直接接 to do，应接动名词（-ing）或 that 从句。',
      ],
      patternUsages: ['在邮件中因时间/资源限制提出延期或替代方案时复用'],
    },
  },
  en: {
    'seed-1': {
      oneLineTip: 'Replace literal "please help to check" with natural "could you check"',
      itemWhys: [
        '"Help to do" sounds like a direct L1 translation. Native speakers in chat prefer "Could you check..." or "Could you take a look at...".',
        'For deployments or rollbacks, "is complete" reads cleaner and more professional than "is finished".',
      ],
      patternUsages: ['Reuse in chat to confirm whether a change, rollout, or investigation is complete'],
    },
    'seed-2': {
      oneLineTip: 'Drop redundant "Because...so..." and use "Given..." + "recommend doing"',
      itemWhys: [
        'In English, "because" and "so" should not be paired in the same sentence. Leading with "Given + noun phrase" keeps formal emails crisp.',
        '"Suggest" and "recommend" take a gerund (-ing) or a "that" clause rather than an infinitive ("to do").',
      ],
      patternUsages: ['Reuse in emails when proposing a reschedule or alternative due to constraints'],
    },
  },
  ja: {
    'seed-1': {
      oneLineTip: '直訳的な "please help to check" を自然な "could you check" に改善',
      itemWhys: [
        '"help to do" は直訳調に聞こえやすく、チャットでは "Could you check..." や "Could you take a look at..." が自然です。',
        'リリースやロールバックの完了確認には "is finished" より "is complete" の方がプロフェッショナルです。',
      ],
      patternUsages: ['チャットで変更作業やデプロイの完了を確認する際にそのまま活用できます'],
    },
    'seed-2': {
      oneLineTip: '"Because...so..." の重複を避け、"Given..." + "recommend doing" に整理',
      itemWhys: [
        '英語では 1 文の中で because と so を併用しません。フォーマルなメールでは "Given + 名詞句" で背景を簡潔に示せます。',
        'suggest / recommend の後ろには不定詞（to do）ではなく動名詞（-ing）または that 節を続けます。',
      ],
      patternUsages: ['時間やリソース制約で延期・代替案をメール提案する際に便利です'],
    },
  },
  ko: {
    'seed-1': {
      oneLineTip: '직역투 "please help to check" 대신 자연스러운 "could you check" 사용',
      itemWhys: [
        '"help to do"는 직역투로 들리기 쉽습니다. 메신저에서는 "Could you check..." 또는 "Could you take a look at..."이 훨씬 자연스럽습니다.',
        '배포나 롤백 완료를 확인할 때는 "is finished"보다 "is complete"가 더 전문적으로 들립니다.',
      ],
      patternUsages: ['메신저에서 변경 작업이나 배포 완료 여부를 확인할 때 바로 재사용'],
    },
    'seed-2': {
      oneLineTip: '중복된 "Because...so..."를 없애고 "Given..." + "recommend doing"으로 정리',
      itemWhys: [
        '영어에서는 한 문장에 because와 so를 함께 쓰지 않습니다. 공식 이메일에서는 "Given + 명사구"로 배경을 간결하게 제시합니다.',
        'suggest / recommend 뒤에는 to부정사가 아니라 동명사(-ing) 또는 that절을 사용해야 합니다.',
      ],
      patternUsages: ['이메일에서 일정·리소스 제약으로 연기나 대안을 제안할 때 활용'],
    },
  },
};

export function localizeRecordForDisplay(record: PolishRecord, locale: AppLocale): PolishRecord {
  const normalized = normalizeLocale(locale);
  if (record.id !== 'seed-1' && record.id !== 'seed-2') {
    return record;
  }
  const copy = SEED_RECORD_COPY[normalized][record.id];
  const localizedModel =
    record.modelUsed === 'demo-preview' ? translate(normalized, 'demo.modelUsed') : record.modelUsed;
  return {
    ...record,
    modelUsed: localizedModel,
    oneLineTip: copy.oneLineTip,
    explanation: record.explanation
      ? {
          ...record.explanation,
          modelUsed:
            record.explanation.modelUsed === 'demo-preview'
              ? translate(normalized, 'demo.modelUsed')
              : record.explanation.modelUsed,
          items: record.explanation.items.map((item, idx) => ({
            ...item,
            whyZh: copy.itemWhys[idx] || item.whyZh,
          })),
          reusablePatterns: record.explanation.reusablePatterns.map((pat, idx) => ({
            ...pat,
            usageZh: copy.patternUsages[idx] || pat.usageZh,
          })),
        }
      : undefined,
  };
}

export function formatReviewPeriodLabel(
  locale: AppLocale,
  sampledCount: number,
  totalCount: number,
  scope: ReviewScope = 'all'
): string {
  const normalized = normalizeLocale(locale);
  if (scope === 'recent_7d') {
    if (normalized === 'en') return `Last 7 days (${sampledCount} entries)`;
    if (normalized === 'ja') return `直近 7 日間（${sampledCount} 件）`;
    if (normalized === 'ko') return `최근 7일 (${sampledCount}건)`;
    return `近 7 天复盘（${sampledCount} 条语料）`;
  }
  if (scope === 'recent_30d') {
    if (normalized === 'en') return `Last 30 days (${sampledCount} entries)`;
    if (normalized === 'ja') return `直近 30 日間（${sampledCount} 件）`;
    if (normalized === 'ko') return `최근 30일 (${sampledCount}건)`;
    return `近 30 天复盘（${sampledCount} 条语料）`;
  }
  if (scope === 'since_last') {
    if (normalized === 'en') return `Since last review (${sampledCount} entries)`;
    if (normalized === 'ja') return `前回以降（${sampledCount} 件）`;
    if (normalized === 'ko') return `이전 회고 이후 (${sampledCount}건)`;
    return `自上次复盘以来（${sampledCount} 条语料）`;
  }
  if (normalized === 'en') {
    return totalCount > sampledCount
      ? `Last ${sampledCount} entries (of ${totalCount})`
      : `Last ${sampledCount} polished entries`;
  }
  if (normalized === 'ja') {
    return totalCount > sampledCount
      ? `直近 ${sampledCount} 件の振り返り（全 ${totalCount} 件）`
      : `直近 ${sampledCount} 件の振り返り`;
  }
  if (normalized === 'ko') {
    return totalCount > sampledCount
      ? `최근 ${sampledCount}건 회고 (전체 ${totalCount}건)`
      : `최근 ${sampledCount}건 회고`;
  }
  return totalCount > sampledCount
    ? `最近 ${sampledCount} 条润色语料复盘（共 ${totalCount} 条）`
    : `最近 ${sampledCount} 条润色语料复盘`;
}

export function buildLocalizedDemoReviewReport(params: {
  locale: AppLocale;
  totalRecords: number;
  sampledRecords: number;
  id?: string;
  createdAt?: string;
  scope?: ReviewScope;
}): ReviewReport {
  const locale = normalizeLocale(params.locale);
  const demoModel = translate(locale, 'demo.modelUsed');
  const periodLabel = formatReviewPeriodLabel(
    locale,
    params.sampledRecords,
    params.totalRecords,
    params.scope || 'all'
  );
  const firstCount = Math.max(2, Math.ceil(params.totalRecords * 0.5));
  const secondCount = Math.max(1, Math.floor(params.totalRecords * 0.3));

  const demoContent: Record<
    AppLocale,
    Pick<ReviewReport, 'topIssues' | 'phrasebook' | 'nextFocus'>
  > = {
    'zh-CN': {
      topIssues: [
        {
          title: '高频中式请求句式（"please help to..."）',
          count: firstCount,
          diagnosisZh:
            '在中文里“请帮忙看下/处理下”很礼貌，但直译为 "please help to check" 在英文职场中偏中式。改用 "Could you take a look at..." 或 "Would you mind checking..." 会立刻自然很多。',
          examples: [
            {
              original: 'Hi Alex, please help to check if the rollback is finished.',
              revised: 'Hi Alex, could you check if the rollback is complete?',
            },
          ],
        },
        {
          title: '关联词冗余与动词搭配（Because...so / suggest to do）',
          count: secondCount,
          diagnosisZh:
            '受中文“因为……所以……”习惯影响，偶发在同一句中连用 because 和 so；此外 suggest / recommend 后应接动名词（-ing）而非 to do。',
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
    },
    en: {
      topIssues: [
        {
          title: 'Literal request phrasing ("please help to...")',
          count: firstCount,
          diagnosisZh:
            'Direct translations like "please help to check" sound unnatural in workplace English. Switching to "Could you take a look at..." or "Would you mind checking..." sounds immediately more idiomatic.',
          examples: [
            {
              original: 'Hi Alex, please help to check if the rollback is finished.',
              revised: 'Hi Alex, could you check if the rollback is complete?',
            },
          ],
        },
        {
          title: 'Double conjunctions & verb patterns (Because...so / suggest to do)',
          count: secondCount,
          diagnosisZh:
            'Avoid pairing "because" and "so" in the same sentence, and follow "suggest" or "recommend" with a gerund (-ing) instead of an infinitive ("to do").',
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
          scenario: 'Quick follow-up in chat',
          expression: 'Could you take a quick look at [issue] when you have a moment?',
          tipZh: 'Polite, low-pressure ask suited for cross-team messaging.',
        },
        {
          scenario: 'Confirming rollout completion',
          expression: 'Could you confirm once the [rollback/deployment] is complete?',
          tipZh: 'Using "complete" instead of "finished" fits technical operations.',
        },
        {
          scenario: 'Proposing a schedule shift',
          expression: 'Given the tight Change Window, we recommend postponing [item] to [time].',
          tipZh: 'Crisp, structured email phrasing for formal alignment.',
        },
      ],
      nextFocus: [
        'Swap "please help to..." with "Could you..." or "Would you mind..." in daily chats.',
        'Lead formal emails with "Given [constraint], ..." instead of chaining "Because ... so ...".',
      ],
    },
    ja: {
      topIssues: [
        {
          title: '直訳的な依頼表現（"please help to..."）',
          count: firstCount,
          diagnosisZh:
            '「please help to check」よりも「Could you take a look at...」や「Would you mind checking...」の方が英語のビジネスチャットでは自然です。',
          examples: [
            {
              original: 'Hi Alex, please help to check if the rollback is finished.',
              revised: 'Hi Alex, could you check if the rollback is complete?',
            },
          ],
        },
        {
          title: '接続詞の重複と動詞の語法（Because...so / suggest to do）',
          count: secondCount,
          diagnosisZh:
            '1 文の中で because と so を併用しないようにし、suggest / recommend の後ろには to 不定詞ではなく動名詞（-ing）を使います。',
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
          scenario: 'チャットでの確認依頼',
          expression: 'Could you take a quick look at [issue] when you have a moment?',
          tipZh: '相手にプレッシャーを与えずに確認を依頼できる表現です。',
        },
        {
          scenario: 'リリース・変更完了の確認',
          expression: 'Could you confirm once the [rollback/deployment] is complete?',
          tipZh: '運用・変更作業には finished より complete が自然です。',
        },
        {
          scenario: 'スケジュール調整の提案',
          expression: 'Given the tight Change Window, we recommend postponing [item] to [time].',
          tipZh: 'フォーマルなメールで簡潔に理由と提案を伝えられます。',
        },
      ],
      nextFocus: [
        '日々のチャットで "please help to..." を "Could you..." に置き換える練習をする。',
        'メールで背景を述べる際は "Given [状況], ..." の型を活用し、because/so の併用を避ける。',
      ],
    },
    ko: {
      topIssues: [
        {
          title: '직역투 요청 표현 ("please help to...")',
          count: firstCount,
          diagnosisZh:
            '"please help to check" 대신 "Could you take a look at..." 또는 "Would you mind checking..."을 쓰면 비즈니스 영어에서 훨씬 자연스럽습니다.',
          examples: [
            {
              original: 'Hi Alex, please help to check if the rollback is finished.',
              revised: 'Hi Alex, could you check if the rollback is complete?',
            },
          ],
        },
        {
          title: '접속사 중복 및 동사 용법 (Because...so / suggest to do)',
          count: secondCount,
          diagnosisZh:
            '한 문장에서 because와 so를 함께 쓰지 않도록 주의하고, suggest / recommend 뒤에는 to부정사 대신 동명사(-ing)를 사용하세요.',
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
          scenario: '메신저 확인 요청',
          expression: 'Could you take a quick look at [issue] when you have a moment?',
          tipZh: '부담 없이 협업을 요청할 때 유용한 자연스러운 표현입니다.',
        },
        {
          scenario: '배포·변경 완료 확인',
          expression: 'Could you confirm once the [rollback/deployment] is complete?',
          tipZh: '운영·배포 문맥에서는 finished보다 complete가 더 자연스럽습니다.',
        },
        {
          scenario: '일정 연기 제안',
          expression: 'Given the tight Change Window, we recommend postponing [item] to [time].',
          tipZh: '공식 이메일에서 배경과 제안을 간결하게 전달합니다.',
        },
      ],
      nextFocus: [
        '메신저에서 "please help to..." 대신 "Could you..." 표현을 의식적으로 사용해 보기.',
        '이메일에서 이유를 설명할 때 because/so 중복을 피하고 "Given [상황], ..." 구문을 활용해 보기.',
      ],
    },
  };

  return {
    id: params.id || `report-${Date.now()}`,
    createdAt: params.createdAt || new Date().toISOString(),
    periodLabel,
    recordCount: params.sampledRecords,
    modelUsed: demoModel,
    locale,
    isDemo: true,
    scope: params.scope || 'all',
    ...demoContent[locale],
  };
}

const KNOWN_DEMO_MODEL_LABELS = new Set(
  LOCALE_OPTIONS.map((opt) => translate(opt.value, 'demo.modelUsed'))
);

export function isDemoReviewReport(report: ReviewReport): boolean {
  if (report.isDemo) return true;
  if (KNOWN_DEMO_MODEL_LABELS.has(report.modelUsed)) return true;
  if (/体验模式|demo mode|デモモード|체험 모드/i.test(report.modelUsed)) return true;
  return false;
}

export function inferReviewReportLocale(report: ReviewReport): AppLocale {
  if (report.locale) return normalizeLocale(report.locale);
  const sampleText = [
    report.periodLabel,
    ...report.topIssues.map((i) => `${i.title} ${i.diagnosisZh}`),
    ...report.phrasebook.map((p) => `${p.scenario} ${p.tipZh}`),
    ...report.nextFocus,
  ].join(' ');
  if (/[\uAC00-\uD7AF]/.test(sampleText)) return 'ko';
  if (/[\u3040-\u30FF]/.test(sampleText)) return 'ja';
  if (/[\u4E00-\u9FFF]/.test(sampleText)) return 'zh-CN';
  return 'en';
}
