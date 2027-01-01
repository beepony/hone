export type ProtocolType =
  | 'openai_compatible'
  | 'anthropic'
  | 'gemini'
  | 'github_copilot';

export type TaskType =
  | 'polish_fast'
  | 'polish_explain'
  | 'summarize_translate'
  | 'weekly_review';

export type ToneKey = 'natural' | 'polite' | 'formal' | 'concise';

export type PopoverMode = 'polish' | 'reply' | 'summarize' | 'translate';

export type AppLocale = 'zh-CN' | 'en' | 'ja' | 'ko';

export type ThemeMode = 'system' | 'light' | 'dark';

export type TranslationDirection =
  | 'en_to_zh'
  | 'zh_to_en'
  | 'en_to_ja'
  | 'ja_to_en'
  | 'en_to_ko'
  | 'ko_to_en'
  | 'auto_to_en';

export interface ProviderConfig {
  id: string;
  name: string;
  protocol: ProtocolType;
  baseUrl: string;
  apiKey?: string;
  hasApiKey?: boolean;
  apiKeyHint?: string;
  models: string[];
  customHeaders?: Record<string, string>;
  enabled: boolean;
  note?: string;
  connectionStatus?: 'ok' | 'error' | 'untested';
  lastTestError?: string;
}

export interface ModelRoute {
  taskType: TaskType;
  providerId: string;
  modelId: string;
  temperature: number;
}

export interface GlossaryTerm {
  id: string;
  term: string;
  note: string;
  enabled: boolean;
}

export interface PolishVariant {
  tone: ToneKey;
  text: string;
  tipZh: string;
}

export interface PolishResult {
  variants: PolishVariant[];
  issueTags: string[];
  modelUsed: string;
  recommendedTone?: ToneKey;
}

export interface QuickReplyVariant {
  tone: ToneKey;
  text: string;
  tipZh: string;
}

export interface QuickReplyResult {
  variants: QuickReplyVariant[];
  modelUsed: string;
  recommendedTone?: ToneKey;
}

export type StreamChunkEvent =
  | {
      requestId: string;
      mode: 'polish';
      tone: ToneKey;
      text: string;
    }
  | {
      requestId: string;
      mode: 'reply';
      tone: ToneKey;
      text: string;
    }
  | {
      requestId: string;
      mode: 'translate';
      detectedDirection?: TranslationDirection;
      translatedText: string;
    }
  | {
      requestId: string;
      mode: 'summarize';
      tldr: string;
      keyPoints: string[];
      actionItems: string[];
    };

export interface ExplanationItem {
  category: 'grammar_tense' | 'word_choice' | 'sentence_structure' | 'tone_pragmatics';
  originalSpan: string;
  revisedSpan: string;
  whyZh: string;
}

export interface ReusablePattern {
  pattern: string;
  usageZh: string;
}

export interface ExplanationResult {
  items: ExplanationItem[];
  reusablePatterns: ReusablePattern[];
  modelUsed: string;
}

export interface SummarizeResult {
  tldr: string;
  keyPoints: string[];
  actionItems: string[];
  modelUsed: string;
}

export interface TranslateResult {
  translatedText: string;
  detectedDirection: TranslationDirection;
  modelUsed: string;
}

export interface PolishRecord {
  id: string;
  createdAt: string;
  updatedAt?: string;
  sourceApp: string;
  recordType?: PopoverMode;
  originalText: string;
  adoptedText: string;
  adoptedTone: ToneKey;
  oneLineTip: string;
  explanation?: ExplanationResult;
  issueTags: string[];
  modelUsed: string;
  isStarred: boolean;
}

export interface ReviewReport {
  id: string;
  createdAt: string;
  updatedAt?: string;
  periodLabel: string;
  recordCount: number;
  modelUsed: string;
  locale?: AppLocale;
  isDemo?: boolean;
  scope?: ReviewScope;
  topIssues: Array<{
    title: string;
    count: number;
    diagnosisZh: string;
    examples: Array<{ original: string; revised: string }>;
  }>;
  phrasebook: Array<{
    scenario: string;
    expression: string;
    tipZh: string;
  }>;
  nextFocus: string[];
}

export type ReviewScope = 'all' | 'recent_7d' | 'recent_30d' | 'since_last';

export type ExpressionStatus = 'new' | 'practicing' | 'mastered';

export type ExpressionCategory = 'phrase' | 'pattern' | 'vocabulary';

export type ExpressionSourceType = 'review' | 'explanation' | 'manual';

export interface SavedExpression {
  id: string;
  expression: string;
  scenario: string;
  tip: string;
  category: ExpressionCategory;
  status: ExpressionStatus;
  sourceType: ExpressionSourceType;
  sourceReportId?: string;
  sourceRecordId?: string;
  seenCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SyncTombstones {
  records: Record<string, string>;
  reports: Record<string, string>;
  expressions: Record<string, string>;
}

export type CloudSyncStateKind = 'idle' | 'syncing' | 'synced' | 'error';

export interface CloudSyncConfig {
  projectUrl: string;
  anonKey: string;
  autoSync: boolean;
}

export interface CloudSyncUser {
  id: string;
  email: string;
}

export interface CloudSyncSummary {
  pulledRecords: number;
  pushedRecords: number;
  pulledReports: number;
  pushedReports: number;
  pulledExpressions: number;
  pushedExpressions: number;
}

export interface CloudSyncStatus {
  configured: boolean;
  projectUrl: string;
  hasAnonKey: boolean;
  anonKeyHint?: string;
  autoSync: boolean;
  signedIn: boolean;
  user: CloudSyncUser | null;
  state: CloudSyncStateKind;
  lastSyncedAt?: string;
  lastError?: string;
  lastSummary?: CloudSyncSummary;
}

export interface CloudAuthActionResult {
  ok: boolean;
  needsEmailConfirmation?: boolean;
  message: string;
  status: CloudSyncStatus;
}

export interface CloudSyncRunResult {
  ok: boolean;
  message: string;
  status: CloudSyncStatus;
  summary?: CloudSyncSummary;
}

export interface AppSettings {
  roleProfile: string;
  polishShortcut: string;
  summarizeShortcut: string;
  enablePrivacyMasking: boolean;
  privacyMaskingDefaultMigrated?: boolean;
  legacyDefaultGlossaryCleaned?: boolean;
  demoMode: boolean;
  proxyUrl: string;
  language: AppLocale;
  theme: ThemeMode;
}

export interface PersistedState {
  providers: ProviderConfig[];
  routes: Record<TaskType, ModelRoute>;
  providerPriority?: string[];
  glossary: GlossaryTerm[];
  records: PolishRecord[];
  reports: ReviewReport[];
  expressions?: SavedExpression[];
  syncTombstones?: SyncTombstones;
  settings: AppSettings;
}

export interface CapturePayload {
  text: string;
  sourceApp: string;
  mode: PopoverMode;
  stage?: 'capsule' | 'expanded';
  captureError?: 'accessibility' | 'empty';
}

export interface PopoverWorkspaceSnapshot {
  mode: PopoverMode;
  inputText: string;
  sourceApp: string;
  polishResult: PolishResult | null;
  polishedSourceText: string;
  selectedTone: ToneKey;
  replyIntent: string;
  replyResult: QuickReplyResult | null;
  selectedReplyTone: ToneKey;
  explanationMap: Partial<Record<ToneKey, ExplanationResult>>;
  summarizeResult: SummarizeResult | null;
  translateResult: TranslateResult | null;
  capturedAt: number;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  releaseNotes?: string;
  assetName?: string;
  downloadUrl?: string;
  error?: string;
}

export interface UpdateProgress {
  stage: 'idle' | 'downloading' | 'installing' | 'restarting' | 'error';
  percent?: number;
  message: string;
}
