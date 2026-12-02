import type {
  AppLocale,
  ExplanationResult,
  PolishResult,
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
