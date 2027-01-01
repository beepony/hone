import {
  buildLocalizedDemoReviewReport,
  formatReviewPeriodLabel,
  getLocalizedProviderName,
  getLocalizedSampleExplanations,
  getLocalizedSamplePolish,
  normalizeLocale,
  translate,
} from '../src/i18n';
import type {
  AppLocale,
  ExplanationResult,
  GlossaryTerm,
  PolishRecord,
  PolishResult,
  ProviderConfig,
  QuickReplyResult,
  ReviewReport,
  ReviewScope,
  SummarizeResult,
  ToneKey,
  TranslateResult,
  TranslationDirection,
} from '../src/types';
import { createLatestThrottle } from '../src/utils/latestThrottle';
import { createPrivacyMasker, type PrivacyMasker } from './privacy';
import {
  buildExplanationPrompts,
  buildPolishStreamPrompts,
  buildQuickReplyStreamPrompts,
  buildReviewPrompts,
  buildSummarizeStreamPrompts,
  buildTranslateStreamPrompts,
} from './prompts';

interface LlmCallParams {
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  locale?: AppLocale;
}

const DEFAULT_JSON_TIMEOUT_MS = 45_000;
const DEFAULT_STREAM_TOTAL_TIMEOUT_MS = 120_000;
const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 35_000;
const DEFAULT_FETCH_MODELS_TIMEOUT_MS = 15_000;
const STREAM_EMIT_INTERVAL_MS = 40;

function maskGlossaryTerms(glossary: GlossaryTerm[], masker: PrivacyMasker): GlossaryTerm[] {
  return glossary.map((g) => ({
    ...g,
    term: masker.mask(g.term),
    note: masker.mask(g.note),
  }));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  locale: AppLocale = 'zh-CN'
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await activeFetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(
        translate(locale, 'llm.requestTimeout', { seconds: Math.round(timeoutMs / 1000) })
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

interface StreamCallResult {
  text: string;
  ttftMs: number;
  totalMs: number;
  sawReasoning?: boolean;
  finishReason?: string;
}

function estimateDynamicMaxTokens(inputText: string, minTokens: number, maxCap = 8192): number {
  const estimated = Math.ceil((inputText || '').length * 3.5) + 1200;
  return Math.min(maxCap, Math.max(minTokens, estimated));
}

function assertNonEmptyStreamOutput(
  content: string,
  streamResult: StreamCallResult,
  locale: AppLocale = 'zh-CN'
): void {
  if (content.trim()) return;
  if (streamResult.sawReasoning && streamResult.finishReason === 'length') {
    throw new Error(translate(locale, 'llm.thinkingOverflow'));
  }
  if (streamResult.finishReason === 'length') {
    throw new Error(translate(locale, 'llm.truncatedOutput'));
  }
  throw new Error(translate(locale, 'llm.emptyOutput'));
}

function formatLatencySuffix(totalMs: number, ttftMs?: number, locale: AppLocale = 'zh-CN'): string {
  const totalSec = (totalMs / 1000).toFixed(1);
  if (typeof ttftMs === 'number' && ttftMs > 0) {
    const ttftSec = (ttftMs / 1000).toFixed(1);
    return translate(locale, 'llm.latencyTtft', { ttft: ttftSec, total: totalSec });
  }
  return `${totalSec}s`;
}

export function detectTranslationDirection(
  text: string,
  locale: AppLocale = 'zh-CN'
): TranslationDirection {
  const normalized = normalizeLocale(locale);
  const kanaCount = (text.match(/[\u3040-\u30FF]/g) || []).length;
  const hangulCount = (text.match(/[\uAC00-\uD7AF\u1100-\u11FF]/g) || []).length;
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinCount = (text.match(/[A-Za-z]/g) || []).length;

  if (normalized === 'ja') {
    if (kanaCount > 0 || (cjkCount > 0 && cjkCount * 3 >= latinCount)) return 'ja_to_en';
    return 'en_to_ja';
  }
  if (normalized === 'ko') {
    if (hangulCount > 0 && hangulCount * 3 >= latinCount) return 'ko_to_en';
    return 'en_to_ko';
  }
  if (normalized === 'en') {
    if (kanaCount > 0) return 'ja_to_en';
    if (hangulCount > 0) return 'ko_to_en';
    if (cjkCount > 0 && cjkCount * 3 >= latinCount) return 'zh_to_en';
    if (latinCount === 0 && text.trim().length > 0) return 'auto_to_en';
    return 'en_to_zh';
  }
  if (cjkCount === 0) return 'en_to_zh';
  if (latinCount === 0) return 'zh_to_en';
  return cjkCount * 3 >= latinCount ? 'zh_to_en' : 'en_to_zh';
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

let activeFetch: FetchLike = (input, init) => globalThis.fetch(input, init);

export function setLlmFetch(fetchImpl: FetchLike): void {
  activeFetch = fetchImpl;
}

function formatFetchError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as Error & { cause?: unknown }).cause;
  if (cause instanceof Error && cause.message && !err.message.includes(cause.message)) {
    const code = (cause as Error & { code?: string }).code;
    return code ? `${err.message} (${code}: ${cause.message})` : `${err.message} (${cause.message})`;
  }
  return err.message;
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
  const {
    provider,
    apiKey,
    model,
    system,
    user,
    temperature = 0.3,
    timeoutMs = DEFAULT_JSON_TIMEOUT_MS,
    locale = 'zh-CN',
  } = params;
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };

  let responseText = '';

  if (provider.protocol === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    const res = await fetchWithTimeout(
      `${baseUrl}/messages`,
      {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        max_tokens: 2400,
        temperature,
        system,
        messages: [{ role: 'user', content: user }],
      }),
      },
      timeoutMs,
      locale
    );
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Anthropic API (${res.status}): ${errBody.slice(0, 240)}`);
    }
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    responseText = data.content?.map((c) => c.text || '').join('') || '';
  } else if (provider.protocol === 'gemini') {
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(
      url,
      {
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
      },
      timeoutMs,
      locale
    );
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
    const res = await fetchWithTimeout(
      `${baseUrl}/chat/completions`,
      {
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
      },
      timeoutMs,
      locale
    );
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

const META_DELIMITER = '---META---';

function extractVisibleBeforeMeta(raw: string): string {
  const idx = raw.indexOf(META_DELIMITER);
  if (idx !== -1) {
    return raw.slice(0, idx).trimEnd();
  }
  // Hold back a trailing partial prefix of `---META---` so it never flickers in UI
  const maxPrefix = Math.min(raw.length, META_DELIMITER.length - 1);
  for (let len = maxPrefix; len >= 1; len -= 1) {
    if (raw.endsWith(META_DELIMITER.slice(0, len))) {
      return raw.slice(0, raw.length - len);
    }
  }
  return raw;
}

function parseDelimitedMetaResponse(raw: string): {
  body: string;
  meta: { tipZh?: string; issueTags?: string[] };
} {
  const trimmed = raw.trim();
  const idx = trimmed.indexOf(META_DELIMITER);
  if (idx !== -1) {
    const body = trimmed.slice(0, idx).trim();
    const metaRaw = trimmed.slice(idx + META_DELIMITER.length).trim();
    try {
      const parsed = JSON.parse(extractJsonString(metaRaw)) as {
        tip?: string;
        tipZh?: string;
        issueTags?: string[];
      };
      return {
        body,
        meta: {
          tipZh: parsed.tip || parsed.tipZh,
          issueTags: parsed.issueTags,
        },
      };
    } catch {
      return { body, meta: {} };
    }
  }
  // Fallback if model returned pure JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('```')) {
    try {
      const parsed = JSON.parse(extractJsonString(trimmed)) as {
        variant?: { text?: string; tip?: string; tipZh?: string };
        variants?: Array<{ text?: string; tip?: string; tipZh?: string }>;
        text?: string;
        tip?: string;
        tipZh?: string;
        issueTags?: string[];
      };
      const body =
        parsed.variant?.text ||
        parsed.variants?.[0]?.text ||
        parsed.text ||
        trimmed;
      const tipZh =
        parsed.variant?.tip ||
        parsed.variant?.tipZh ||
        parsed.variants?.[0]?.tip ||
        parsed.variants?.[0]?.tipZh ||
        parsed.tip ||
        parsed.tipZh ||
        '';
      return { body, meta: { tipZh, issueTags: parsed.issueTags } };
    } catch {
      // ignore and treat as plain text
    }
  }
  return { body: trimmed, meta: {} };
}

function parseSummarizeStreamSections(raw: string): {
  tldr: string;
  keyPoints: string[];
  actionItems: string[];
} {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let section: 'none' | 'tldr' | 'keyPoints' | 'actionItems' = 'none';
  const tldrLines: string[] = [];
  const keyPoints: string[] = [];
  const actionItems: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const cleanHeader = line.replace(/^\*+|\*+$/g, '').trim();
    if (/^TLDR\s*[:：]?/i.test(cleanHeader)) {
      section = 'tldr';
      const rest = cleanHeader.replace(/^TLDR\s*[:：]?\s*/i, '').trim();
      if (rest) tldrLines.push(rest);
      continue;
    }
    if (/^KEY[_\s-]*POINTS\s*[:：]?/i.test(cleanHeader)) {
      section = 'keyPoints';
      const rest = cleanHeader.replace(/^KEY[_\s-]*POINTS\s*[:：]?\s*/i, '').trim();
      if (rest) keyPoints.push(rest.replace(/^[-•*\d.]+\s*/, ''));
      continue;
    }
    if (/^ACTION[_\s-]*ITEMS\s*[:：]?/i.test(cleanHeader)) {
      section = 'actionItems';
      const rest = cleanHeader.replace(/^ACTION[_\s-]*ITEMS\s*[:：]?\s*/i, '').trim();
      if (rest) actionItems.push(rest.replace(/^[-•*\d.]+\s*/, ''));
      continue;
    }
    if (!line) continue;
    if (section === 'tldr') {
      tldrLines.push(line);
    } else if (section === 'keyPoints') {
      const bullet = line.replace(/^[-•*]\s*/, '').replace(/^\d+[.)]\s*/, '').trim();
      if (bullet) keyPoints.push(bullet);
    } else if (section === 'actionItems') {
      const bullet = line.replace(/^[-•*]\s*/, '').replace(/^\d+[.)]\s*/, '').trim();
      if (bullet) actionItems.push(bullet);
    } else {
      tldrLines.push(line);
    }
  }

  return {
    tldr: tldrLines.join(' ').trim(),
    keyPoints,
    actionItems,
  };
}

const VALID_DIRECTIONS = new Set<TranslationDirection>([
  'en_to_zh',
  'zh_to_en',
  'en_to_ja',
  'ja_to_en',
  'en_to_ko',
  'ko_to_en',
  'auto_to_en',
]);

function parseTranslateStreamText(
  raw: string,
  fallbackDirection: TranslationDirection
): {
  detectedDirection: TranslationDirection;
  translatedText: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const firstNewline = normalized.indexOf('\n');
  const firstLine = (firstNewline === -1 ? normalized : normalized.slice(0, firstNewline)).trim();

  const dirMatch = firstLine.match(
    /^DIR\s*:\s*(en_to_zh|zh_to_en|en_to_ja|ja_to_en|en_to_ko|ko_to_en|auto_to_en)$/i
  );
  if (dirMatch) {
    const parsedDir = dirMatch[1].toLowerCase() as TranslationDirection;
    const dir = VALID_DIRECTIONS.has(parsedDir) ? parsedDir : fallbackDirection;
    const body = firstNewline === -1 ? '' : normalized.slice(firstNewline + 1).replace(/^\n+/, '');
    return { detectedDirection: dir, translatedText: body };
  }

  // If we're still receiving the `DIR:...` first line, wait before showing it
  if (firstNewline === -1 && /^DIR\s*:/i.test(firstLine)) {
    return { detectedDirection: fallbackDirection, translatedText: '' };
  }

  return {
    detectedDirection: fallbackDirection,
    translatedText: normalized.replace(/^\n+/, ''),
  };
}

async function readSseStream(
  res: Response,
  extractDelta: (jsonPayload: unknown) => string,
  onDelta: (delta: string) => void,
  controller?: AbortController,
  idleTimeoutMs = DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  locale: AppLocale = 'zh-CN'
): Promise<string> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.body || (contentType.includes('application/json') && !contentType.includes('event-stream'))) {
    const rawText = await res.text();
    try {
      const parsed = JSON.parse(rawText) as {
        choices?: Array<{ message?: { content?: string } }>;
        content?: Array<{ text?: string }>;
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const full =
        parsed.choices?.[0]?.message?.content ||
        parsed.content?.map((c) => c.text || '').join('') ||
        parsed.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ||
        '';
      if (full) onDelta(full);
      return full;
    } catch {
      if (rawText) onDelta(rawText);
      return rawText;
    }
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return;
    try {
      const parsed = JSON.parse(dataStr);
      const delta = extractDelta(parsed);
      if (delta) {
        fullText += delta;
        onDelta(delta);
      }
    } catch {
      // ignore malformed SSE event chunk
    }
  };

  while (true) {
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const readPromise = reader.read();
    const { done, value } = await (idleTimeoutMs > 0
      ? new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
          idleTimer = setTimeout(() => {
            controller?.abort();
          reject(
            new Error(
              translate(locale, 'llm.streamIdleTimeout', {
                seconds: Math.round(idleTimeoutMs / 1000),
              })
            )
          );
          }, idleTimeoutMs);
          readPromise.then(resolve, reject);
        })
      : readPromise);
    if (idleTimer) clearTimeout(idleTimer);
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      processLine(line);
    }
  }
  if (buffer.trim()) {
    processLine(buffer);
  }
  return fullText;
}

export class RequestCancelledError extends Error {
  constructor() {
    super('Request cancelled');
    this.name = 'RequestCancelledError';
  }
}

async function callProviderStream(
  params: LlmCallParams & { signal?: AbortSignal; onText?: (accumulated: string) => void }
): Promise<StreamCallResult> {
  const {
    provider,
    apiKey,
    model,
    system,
    user,
    temperature = 0.3,
    maxTokens = 1600,
    timeoutMs = DEFAULT_STREAM_TOTAL_TIMEOUT_MS,
    locale = 'zh-CN',
    signal,
    onText,
  } = params;
  const startedAt = Date.now();
  let ttftMs = 0;
  let accumulated = '';
  const emitter = createLatestThrottle(STREAM_EMIT_INTERVAL_MS);
  const trackedOnDelta = (delta: string) => {
    if (!ttftMs && delta) {
      ttftMs = Math.max(1, Date.now() - startedAt);
    }
    accumulated += delta;
    if (onText) emitter.schedule(() => onText(accumulated));
  };
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };
  const controller = new AbortController();
  const totalTimer = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromCaller = () => controller.abort();
  if (signal?.aborted) abortFromCaller();
  signal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
  if (provider.protocol === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    const res = await activeFetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        stream: true,
        system,
        messages: [{ role: 'user', content: user }],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Anthropic API (${res.status}): ${errBody.slice(0, 240)}`);
    }
    const text = await readSseStream(
      res,
      (payload) => {
        const p = payload as { type?: string; delta?: { type?: string; text?: string } };
        if (p.type === 'content_block_delta' && p.delta?.type === 'text_delta') {
          return p.delta.text || '';
        }
        return '';
      },
      trackedOnDelta,
      controller,
      DEFAULT_STREAM_IDLE_TIMEOUT_MS,
      locale
    );
    emitter.flush();
    const totalMs = Math.max(1, Date.now() - startedAt);
    return { text, ttftMs: ttftMs || totalMs, totalMs };
  }

  if (provider.protocol === 'gemini') {
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
    const res = await activeFetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
        },
      }),
    });
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Gemini API (${res.status}): ${errBody.slice(0, 240)}`);
    }
    const text = await readSseStream(
      res,
      (payload) => {
        const p = payload as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        return p.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
      },
      trackedOnDelta,
      controller,
      DEFAULT_STREAM_IDLE_TIMEOUT_MS,
      locale
    );
    emitter.flush();
    const totalMs = Math.max(1, Date.now() - startedAt);
    return { text, ttftMs: ttftMs || totalMs, totalMs };
  }

  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  const res = await activeFetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal: controller.signal,
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      stream: true,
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
  let sawReasoning = false;
  let finishReason: string | undefined;
  const text = await readSseStream(
    res,
    (payload) => {
      const p = payload as {
        choices?: Array<{
          delta?: { content?: string; reasoning_content?: string; reasoning?: string };
          message?: { content?: string; reasoning_content?: string; reasoning?: string };
          finish_reason?: string | null;
        }>;
      };
      const choice = p.choices?.[0];
      if (choice?.delta?.reasoning_content || choice?.delta?.reasoning || choice?.message?.reasoning_content || choice?.message?.reasoning) {
        sawReasoning = true;
      }
      if (choice?.finish_reason) {
        finishReason = choice.finish_reason;
      }
      return choice?.delta?.content || choice?.message?.content || '';
    },
    trackedOnDelta,
    controller,
    DEFAULT_STREAM_IDLE_TIMEOUT_MS,
    locale
  );
  emitter.flush();
  const totalMs = Math.max(1, Date.now() - startedAt);
  return { text, ttftMs: ttftMs || totalMs, totalMs, sawReasoning, finishReason };
  } catch (err) {
    if (signal?.aborted) throw new RequestCancelledError();
    const isIdleTimeout =
      err instanceof Error &&
      err.message ===
        translate(locale, 'llm.streamIdleTimeout', {
          seconds: Math.round(DEFAULT_STREAM_IDLE_TIMEOUT_MS / 1000),
        });
    if (controller.signal.aborted && !isIdleTimeout) {
      throw new Error(
        translate(locale, 'llm.modelTimeout', { seconds: Math.round(timeoutMs / 1000) })
      );
    }
    throw err;
  } finally {
    clearTimeout(totalTimer);
    emitter.cancel();
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

async function simulateStream(
  fullText: string,
  onPartial: (partial: string) => void,
  chunkSize = 10,
  delayMs = 16,
  signal?: AbortSignal
): Promise<void> {
  const emitter = createLatestThrottle(STREAM_EMIT_INTERVAL_MS);
  for (let cursor = 0; cursor < fullText.length; ) {
    if (signal?.aborted) {
      emitter.cancel();
      throw new RequestCancelledError();
    }
    cursor = Math.min(fullText.length, cursor + chunkSize);
    const end = cursor;
    emitter.schedule(() => onPartial(fullText.slice(0, end)));
    if (cursor < fullText.length) await new Promise((r) => setTimeout(r, delayMs));
  }
  emitter.flush();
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
  tone: ToneKey = 'natural',
  locale: AppLocale = 'zh-CN'
): PolishResult {
  const normalizedLocale = normalizeLocale(locale);
  const demoModel = translate(normalizedLocale, 'demo.modelUsed');
  const clean = text.trim();
  const isSample = clean.toLowerCase().includes('chase the future');
  const suffix = tweak ? ` (${tweak})` : '';
  const isShorterTweak = Boolean(
    tweak && /更短|精简|shorter|短く|짧게/i.test(tweak)
  );

  if (isSample) {
    const localizedSample = getLocalizedSamplePolish(normalizedLocale);
    const matched =
      localizedSample.variants.find((v) => v.tone === tone) || localizedSample.variants[0];
    const adjustedVariant =
      tone === 'natural' && isShorterTweak
        ? {
            ...matched,
            text: 'Do you ever feel like we spend so much time chasing the future that we forget to live now?',
          }
        : matched;
    return {
      modelUsed: demoModel,
      recommendedTone: inferRecommendedTone(sourceApp),
      issueTags: ['chinglish', 'grammar_tense', 'word_choice'],
      variants: [adjustedVariant],
    };
  }

  const hasJapanese = /[\u3040-\u30FF]/.test(clean);
  const hasKorean = /[\uAC00-\uD7AF\u1100-\u11FF]/.test(clean);
  const hasChinese = !hasJapanese && /[\u4E00-\u9FFF]/.test(clean);

  const sameLangTip: Record<AppLocale, string> = {
    'zh-CN': '体验模式保持原文同语种展示；配置模型 API Key 后即可进行真实母语级同语种润色。',
    en: 'Demo mode keeps the original language; add any LLM API key in Settings for live native polishing.',
    ja: 'デモモードは原文と同じ言語で表示します。設定で API キーを追加するとリアルタイム推敲が使えます。',
    ko: '체험 모드에서는 원문 언어를 유지합니다. 설정에서 API 키를 입력하면 실시간 원어민 수준 다듬기가 동작합니다.',
  };

  if (hasChinese) {
    const zhVariants: PolishResult['variants'] = [
      {
        tone: 'natural',
        text: `${clean}${suffix}`,
        tipZh:
          normalizedLocale === 'zh-CN'
            ? '体验模式保持中文同语种展示；配置模型 API Key 后即可获得真实全场景中文润色。'
            : sameLangTip[normalizedLocale],
      },
      {
        tone: 'polite',
        text: `想跟您温和沟通一下：${clean}${suffix}`,
        tipZh:
          normalizedLocale === 'zh-CN'
            ? '体验模式示例：加入温和开场，配置真实模型后将按语境自然润色。'
            : sameLangTip[normalizedLocale],
      },
      {
        tone: 'formal',
        text: `特此说明：${clean}${suffix}`,
        tipZh:
          normalizedLocale === 'zh-CN'
            ? '体验模式示例：切换为更正式的书面表达，配置真实模型后效果更佳。'
            : sameLangTip[normalizedLocale],
      },
      {
        tone: 'concise',
        text: `${clean}${suffix}`,
        tipZh:
          normalizedLocale === 'zh-CN'
            ? '体验模式示例：配置真实模型 API Key 后可自动精简冗余表达。'
            : sameLangTip[normalizedLocale],
      },
    ];
    const matched = zhVariants.find((v) => v.tone === tone) || zhVariants[0];
    return {
      modelUsed: demoModel,
      recommendedTone: inferRecommendedTone(sourceApp),
      issueTags: ['word_choice'],
      variants: [matched],
    };
  }

  if (hasJapanese || hasKorean) {
    return {
      modelUsed: demoModel,
      recommendedTone: inferRecommendedTone(sourceApp),
      issueTags: ['word_choice'],
      variants: [
        {
          tone,
          text: `${clean}${suffix}`,
          tipZh: sameLangTip[normalizedLocale],
        },
      ],
    };
  }

  const genericTips: Record<AppLocale, Record<ToneKey, string>> = {
    'zh-CN': {
      natural: '配置 DeepSeek 等任意模型 API Key 后，即可对任意输入生成真实母语级润色。',
      polite: '柔和请求语气，适合跨团队协作与跟进。',
      formal: '正式邮件句式结构，适合 Outlook 跨部门或向上沟通。',
      concise: '精简表达，突出重点。',
    },
    en: {
      natural: 'Add any LLM API key in Settings for live native-level polishing on any draft.',
      polite: 'Softened collaborative phrasing suited for cross-team requests.',
      formal: 'Structured professional wording ideal for formal emails.',
      concise: 'Trimmed to highlight the key update or ask upfront.',
    },
    ja: {
      natural: '設定で API キーを登録すると、あらゆる文章をリアルタイムで自然に推敲できます。',
      polite: 'チーム連携や依頼に適した柔らかく丁寧な表現です。',
      formal: 'ビジネスメールや社外連絡に適した端正な構成です。',
      concise: '要点を簡潔にまとめた表現です。',
    },
    ko: {
      natural: '설정에서 API 키를 등록하면 모든 문장을 실시간으로 자연스럽게 다듬을 수 있습니다.',
      polite: '협업과 요청에 어울리는 부드럽고 정중한 어조입니다.',
      formal: '공식 이메일과 대외 커뮤니케이션에 적합한 격식 있는 문체입니다.',
      concise: '핵심만 남기고 간결하게 정리한 표현입니다.',
    },
  };
  const tips = genericTips[normalizedLocale];

  const allGenericVariants: PolishResult['variants'] = [
    {
      tone: 'natural',
      text: `Hi team, could you take a look at this? ${clean}${suffix}`,
      tipZh: tips.natural,
    },
    {
      tone: 'polite',
      text: `Hi team, would you mind helping check on this when you get a chance? ${clean}${suffix}`,
      tipZh: tips.polite,
    },
    {
      tone: 'formal',
      text: `Hello team, I am writing to follow up on the following item: ${clean}${suffix}`,
      tipZh: tips.formal,
    },
    {
      tone: 'concise',
      text: `Quick update / request: ${clean}${suffix}`,
      tipZh: tips.concise,
    },
  ];
  const matched = allGenericVariants.find((v) => v.tone === tone) || allGenericVariants[0];
  return {
    modelUsed: demoModel,
    recommendedTone: inferRecommendedTone(sourceApp),
    issueTags: ['chinglish', 'word_choice'],
    variants: [matched],
  };
}

export function generateDemoExplanation(
  _originalText: string,
  _adoptedText: string,
  adoptedTone: ToneKey,
  locale: AppLocale = 'zh-CN'
): ExplanationResult {
  const normalizedLocale = normalizeLocale(locale);
  const base = getLocalizedSampleExplanations(normalizedLocale)[adoptedTone];
  return {
    ...base,
    modelUsed: translate(normalizedLocale, 'demo.modelUsed'),
  };
}

export function generateDemoSummarize(
  text: string,
  locale: AppLocale = 'zh-CN'
): SummarizeResult {
  const normalizedLocale = normalizeLocale(locale);
  const demoModel = translate(normalizedLocale, 'demo.modelUsed');
  if (text.includes('INC-20491') || text.toLowerCase().includes('pos')) {
    if (normalizedLocale === 'en') {
      return {
        modelUsed: demoModel,
        tldr: 'A P1 Incident caused intermittent POS sync delays across 14 EU flagship stores due to an unindexed ERP batch query; mitigated via throttling with zero data loss, pending tonight’s emergency Change Window for hotfix v4.12.3.',
        keyPoints: [
          'Impact: Offline checkout stayed healthy, while real-time stock visibility and click-and-collect confirmations lagged by 15–25 minutes.',
          'Root cause: Tuesday’s ERP inventory sync release introduced an unindexed batch query, pushing DB CPU to 94%.',
          'Status: Sync interval throttled to 10 minutes (CPU down to 52%); all queued receipts reconciled by 06:00 CET with no data loss.',
        ],
        actionItems: [
          'Infra / Ops: Prepare Rollback plan and confirm tonight’s 23:00–00:30 CET Change Window for hotfix v4.12.3 (flag blockers by 14:00 CET).',
          'Store Ops Lead: Notify regional store managers by 16:00 CET and log discrepancies in INC-20491.',
          'Engineering: Deliver formal RCA by Friday 12:00 CET for the weekly SLA review.',
        ],
      };
    }
    if (normalizedLocale === 'ja') {
      return {
        modelUsed: demoModel,
        tldr: '西欧 14 店舗で POS 同期遅延（P1 Incident）が発生。ERP バッチクエリのインデックス欠如が原因で、間隔調整によりデータ損失なく緩和済み。今夜の緊急 Change Window で hotfix を適用予定。',
        keyPoints: [
          '影響範囲：オフライン決済は継続稼働したが、リアルタイム在庫と店舗受取確認が 15〜25 分遅延。',
          '原因：火曜リリースの ERP 在庫同期ジョブにインデックス未設定クエリが混入し、DB CPU が 94% に上昇。',
          '現状：同期間隔を 10 分に緩和して CPU は 52% に低下。今朝 06:00 CET までに全 POS レシートを突合済み。',
        ],
        actionItems: [
          'Infra / Ops：Rollback 手順を準備し、今夜 23:00–00:30 CET の Change Window を確定（14:00 CET までに懸念連絡）。',
          'Store Ops 責任者：本日 16:00 CET までに各店長へ周知し、INC-20491 に残差異を共有。',
          'Engineering：金曜 12:00 CET までに正式な RCA を提出。',
        ],
      };
    }
    if (normalizedLocale === 'ko') {
      return {
        modelUsed: demoModel,
        tldr: '서유럽 14개 매장에서 POS 동기화 지연(P1 Incident)이 발생했으며, 원인은 인덱스 없는 ERP 배치 쿼리입니다. 현재 완화 조치로 데이터 손실은 없으며 오늘 밤 긴급 Change Window로 hotfix 배포 예정입니다.',
        keyPoints: [
          '영향 범위: 오프라인 결제는 정상이었으나 실시간 재고 및 픽업 주문 확인이 15~25분 지연됨.',
          '근본 원인: 화요일 배포된 ERP 재고 동기화 작업의 미인덱스 쿼리로 DB CPU가 94%까지 상승.',
          '현재 상태: 동기화 주기를 10분으로 조정해 CPU 52%로 안정화했으며 06:00 CET 기준 누락 없이 대사 완료.',
        ],
        actionItems: [
          'Infra / Ops: Rollback 계획 수립 및 오늘 23:00–00:30 CET Change Window 확정 (14:00 CET까지 이슈 공유).',
          'Store Ops 리드: 오늘 16:00 CET 전 지역 매니저 공지 및 INC-20491 업데이트.',
          'Engineering: 금요일 12:00 CET까지 주간 SLA 리뷰용 공식 RCA 제출.',
        ],
      };
    }
    return {
      modelUsed: demoModel,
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
  const wordCount = text.trim().split(/\s+/).length;
  if (normalizedLocale === 'en') {
    return {
      modelUsed: demoModel,
      tldr: 'Demo preview: configure any LLM API key in Settings to generate live structured summaries.',
      keyPoints: [
        `Input length: ~${wordCount} words. Supports long email threads and documents.`,
        'Automatically preserves protected domain terms such as POS, ERP, P1 Incident, and SLA.',
      ],
      actionItems: ['Open Settings, disable Demo Mode, and add an API key to enable live AI summaries.'],
    };
  }
  if (normalizedLocale === 'ja') {
    return {
      modelUsed: demoModel,
      tldr: 'デモプレビューです。設定で任意の LLM API キーを登録すると、長文の構造化要約をリアルタイム生成できます。',
      keyPoints: [
        `入力テキストは約 ${wordCount} 語です。長いメールスレッドも一括要約できます。`,
        'POS・ERP・P1 Incident・SLA などの保護用語をそのまま維持します。',
      ],
      actionItems: ['設定からデモモードをオフにし、API キーを登録してください。'],
    };
  }
  if (normalizedLocale === 'ko') {
    return {
      modelUsed: demoModel,
      tldr: '체험 모드 미리보기입니다. 설정에서 LLM API 키를 등록하면 실시간 구조화 요약을 생성할 수 있습니다.',
      keyPoints: [
        `입력 분량 약 ${wordCount}단어 — 긴 이메일 스레드도 한 번에 핵심 정리합니다.`,
        'POS, ERP, P1 Incident, SLA 등 보호 용어를 원문 그대로 유지합니다.',
      ],
      actionItems: ['설정에서 체험 모드를 끄고 API 키를 등록하면 실제 AI 요약이 활성화됩니다.'],
    };
  }
  return {
    modelUsed: demoModel,
    tldr: '已读取你的长文本内容。在「模型与设置」中填入 DeepSeek / Kimi / Claude / Gemini 等任意 API Key 后，即可实时生成结构化中文摘要。',
    keyPoints: [
      `当前文本约 ${wordCount} 词，支持数千词长邮件链一键提炼。`,
      '自动保留 POS、ERP、P1 Incident、SLA、Change Window 等 IT/运维专业术语。',
    ],
    actionItems: ['前往左侧「模型与设置」关闭体验模式并配置 API Key，即可解锁真实 AI 总结。'],
  };
}

export function generateDemoTranslate(
  text: string,
  locale: AppLocale = 'zh-CN'
): TranslateResult {
  const normalizedLocale = normalizeLocale(locale);
  const demoModel = translate(normalizedLocale, 'demo.modelUsed');
  const direction = detectTranslationDirection(text, normalizedLocale);

  if (direction === 'zh_to_en' || direction === 'ja_to_en' || direction === 'ko_to_en' || direction === 'auto_to_en') {
    return {
      modelUsed: demoModel,
      detectedDirection: direction,
      translatedText:
        '[Demo Preview] Configured with any LLM API key in Settings, this will translate your text into natural, idiomatic workplace English.',
    };
  }
  if (direction === 'en_to_ja') {
    return {
      modelUsed: demoModel,
      detectedDirection: 'en_to_ja',
      translatedText:
        '【デモプレビュー】設定で任意の LLM API キーを登録すると、専門用語を保持した自然なビジネス日本語訳を生成します。',
    };
  }
  if (direction === 'en_to_ko') {
    return {
      modelUsed: demoModel,
      detectedDirection: 'en_to_ko',
      translatedText:
        '[체험 모드 미리보기] 설정에서 LLM API 키를 등록하면 전문 용어를 유지한 자연스러운 비즈니스 한국어 번역이 생성됩니다.',
    };
  }
  if (text.includes('INC-20491')) {
    return {
      modelUsed: demoModel,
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
    modelUsed: demoModel,
    detectedDirection: 'en_to_zh',
    translatedText:
      '【体验模式预览】当前展示了翻译界面效果。前往「模型与设置」配置 DeepSeek / Kimi / Gemini / Claude 等模型 API Key 后，将自动保留你的专业术语并生成自然流畅的职场译文。',
  };
}

export function generateDemoQuickReply(
  receivedMessage: string,
  replyIntent: string,
  sourceApp: string,
  tweak?: string,
  tone: ToneKey = 'natural',
  locale: AppLocale = 'zh-CN'
): QuickReplyResult {
  const normalizedLocale = normalizeLocale(locale);
  const demoModel = translate(normalizedLocale, 'demo.modelUsed');
  const intent = replyIntent.trim() || 'acknowledge and follow up';
  const isEmail =
    (sourceApp || '').toLowerCase().includes('outlook') ||
    (sourceApp || '').toLowerCase().includes('mail') ||
    receivedMessage.includes('Subject:');
  const shorter = Boolean(tweak && /更短|精简|shorter|短く|짧게/i.test(tweak));

  const replyTips: Record<AppLocale, Record<ToneKey, string>> = {
    'zh-CN': {
      natural: '自然平等的母语同事口吻，直接回应并给出明确跟进预期。',
      polite: '先致谢再提出诉求，用 "Would it work if..." 缓冲语气，减少摩擦。',
      formal: '结构清晰、用词克制，适合 Outlook 正式邮件或跨部门对齐。',
      concise: '极简高效，结论先行，适合工单、群聊和紧急同步。',
    },
    en: {
      natural: 'Friendly peer-level tone that responds directly with clear next steps.',
      polite: 'Leads with appreciation and softens the ask with "Would it work if...".',
      formal: 'Structured and composed—well suited for formal email alignment.',
      concise: 'Bottom-line upfront for tickets, chat updates, and urgent syncs.',
    },
    ja: {
      natural: '同僚向けの自然で率直なトーン。次の対応を明確に伝えます。',
      polite: '感謝から入り、「Would it work if...」で柔らかく提案します。',
      formal: '構成が明確で落ち着いた文体。フォーマルなメールに最適です。',
      concise: '結論先行の簡潔な返信。チャットや緊急連絡に向いています。',
    },
    ko: {
      natural: '동료와 자연스럽게 소통하며 후속 계획을 명확히 전달하는 어조입니다.',
      polite: '감사로 시작하고 "Would it work if..."로 부담을 낮춘 정중한 제안입니다.',
      formal: '구조가 명확하고 정제된 표현으로 공식 이메일에 적합합니다.',
      concise: '결론을 앞세워 짧고 명확하게 전달하는 어조입니다.',
    },
  };
  const tips = replyTips[normalizedLocale];

  const variantsByTone: Record<ToneKey, { text: string; tipZh: string }> = {
    natural: {
      text: shorter
        ? `Got it, thanks for the heads-up! I'll follow up on "${intent}" and keep you posted.`
        : isEmail
        ? `Hi team,\n\nThanks for the update! That works for me—I'll follow up on this (${intent}) and circle back as soon as I have an update.\n\nBest,`
        : `Thanks for sharing! Sounds good—I'll take it from here (${intent}) and keep you posted.`,
      tipZh: tips.natural,
    },
    polite: {
      text: shorter
        ? `Thanks so much for flagging this! Would it be alright if we align on "${intent}"?`
        : isEmail
        ? `Hi team,\n\nThank you for the detailed context. I really appreciate you flagging this early. Regarding "${intent}", would it work if we align on the next steps together?\n\nBest regards,`
        : `Thanks so much for letting me know! Would you mind if we go with "${intent}"? Happy to adjust if needed.`,
      tipZh: tips.polite,
    },
    formal: {
      text: isEmail
        ? `Hello team,\n\nThank you for the update. We have reviewed the details and would like to proceed with the following plan: ${intent}. Please let us know if there are any concerns or blockers.\n\nBest regards,`
        : `Thank you for the update. We will proceed accordingly (${intent}) and share a confirmation once complete.`,
      tipZh: tips.formal,
    },
    concise: {
      text: `Ack'd—will proceed with: ${intent}. Will update once done.`,
      tipZh: tips.concise,
    },
  };

  const picked = variantsByTone[tone] || variantsByTone.natural;
  return {
    modelUsed: demoModel,
    recommendedTone: inferRecommendedTone(sourceApp),
    variants: [
      {
        tone,
        text: picked.text,
        tipZh: picked.tipZh,
      },
    ],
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
  locale?: AppLocale;
  signal?: AbortSignal;
  onStream?: (text: string) => void;
}): Promise<PolishResult> {
  const targetTone: ToneKey = params.tone || 'natural';
  const locale = normalizeLocale(params.locale);
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoPolish(
      params.text,
      params.sourceApp,
      params.tweakInstruction,
      targetTone,
      locale
    );
    if (params.onStream && demo.variants[0]?.text) {
      await simulateStream(demo.variants[0].text, params.onStream, 8, 14, params.signal);
    } else {
      await new Promise((r) => setTimeout(r, 260));
    }
    return demo;
  }

  const masker = createPrivacyMasker(params.enableMasking);
  const maskedText = masker.mask(params.text);
  const maskedRoleProfile = masker.mask(params.roleProfile);
  const maskedGlossary = maskGlossaryTerms(params.glossary, masker);
  const maskedTweak = params.tweakInstruction ? masker.mask(params.tweakInstruction) : undefined;
  const { system, user } = buildPolishStreamPrompts({
    text: maskedText,
    roleProfile: maskedRoleProfile,
    glossary: maskedGlossary,
    sourceApp: params.sourceApp,
    tone: targetTone,
    tweakInstruction: maskedTweak,
    locale,
  });

  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(maskedText, 2048, 8192),
    locale,
    signal: params.signal,
    onText: (accumulated) => {
      if (params.onStream) {
        const visible = extractVisibleBeforeMeta(accumulated);
        if (visible && !visible.trimStart().startsWith('{') && !visible.trimStart().startsWith('```')) {
          params.onStream(masker.restore(visible));
        }
      }
    },
  });

  const { body, meta } = parseDelimitedMetaResponse(streamResult.text);
  const restoredText = masker.restore(body);
  assertNonEmptyStreamOutput(restoredText, streamResult, locale);
  const providerDisplayName = getLocalizedProviderName(locale, params.provider.id, params.provider.name);

  return {
    variants: [
      {
        tone: targetTone,
        text: restoredText,
        tipZh: masker.restore(
          meta.tipZh || translate(locale, 'llm.polishFallbackTip')
        ),
      },
    ],
    issueTags: Array.isArray(meta.issueTags) ? meta.issueTags : [],
    modelUsed: `${providerDisplayName} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs, locale)}`,
    recommendedTone: inferRecommendedTone(params.sourceApp),
  };
}

export async function runQuickReply(params: {
  receivedMessage: string;
  replyIntent: string;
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
  locale?: AppLocale;
  signal?: AbortSignal;
  onStream?: (text: string) => void;
}): Promise<QuickReplyResult> {
  const targetTone: ToneKey = params.tone || inferRecommendedTone(params.sourceApp);
  const locale = normalizeLocale(params.locale);
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoQuickReply(
      params.receivedMessage,
      params.replyIntent,
      params.sourceApp,
      params.tweakInstruction,
      targetTone,
      locale
    );
    if (params.onStream && demo.variants[0]?.text) {
      await simulateStream(demo.variants[0].text, params.onStream, 10, 14, params.signal);
    } else {
      await new Promise((r) => setTimeout(r, 260));
    }
    return demo;
  }

  const masker = createPrivacyMasker(params.enableMasking);
  const maskedMessage = masker.mask(params.receivedMessage);
  const maskedIntent = masker.mask(params.replyIntent);
  const maskedRoleProfile = masker.mask(params.roleProfile);
  const maskedGlossary = maskGlossaryTerms(params.glossary, masker);
  const maskedTweak = params.tweakInstruction ? masker.mask(params.tweakInstruction) : undefined;

  const { system, user } = buildQuickReplyStreamPrompts({
    receivedMessage: maskedMessage,
    replyIntent: maskedIntent,
    roleProfile: maskedRoleProfile,
    glossary: maskedGlossary,
    sourceApp: params.sourceApp,
    tone: targetTone,
    tweakInstruction: maskedTweak,
    locale,
  });

  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(`${maskedMessage}\n${maskedIntent}`, 1536, 4096),
    locale,
    signal: params.signal,
    onText: (accumulated) => {
      if (params.onStream) {
        const visible = extractVisibleBeforeMeta(accumulated);
        if (visible && !visible.trimStart().startsWith('{') && !visible.trimStart().startsWith('```')) {
          params.onStream(masker.restore(visible));
        }
      }
    },
  });

  const { body, meta } = parseDelimitedMetaResponse(streamResult.text);
  const restoredBody = masker.restore(body);
  assertNonEmptyStreamOutput(restoredBody, streamResult, locale);
  const providerDisplayName = getLocalizedProviderName(locale, params.provider.id, params.provider.name);
  return {
    variants: [
      {
        tone: targetTone,
        text: restoredBody,
        tipZh: masker.restore(
          meta.tipZh || translate(locale, 'llm.replyFallbackTip')
        ),
      },
    ],
    modelUsed: `${providerDisplayName} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs, locale)}`,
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
  locale?: AppLocale;
}): Promise<ExplanationResult> {
  const locale = normalizeLocale(params.locale);
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 320));
    return generateDemoExplanation(
      params.originalText,
      params.adoptedText,
      params.adoptedTone,
      locale
    );
  }

  const masker = createPrivacyMasker(params.enableMasking);
  const maskedOrig = masker.mask(params.originalText);
  const maskedAdopted = masker.mask(params.adoptedText);
  const maskedRoleProfile = masker.mask(params.roleProfile);

  const { system, user } = buildExplanationPrompts({
    originalText: maskedOrig,
    adoptedText: maskedAdopted,
    adoptedTone: params.adoptedTone,
    roleProfile: maskedRoleProfile,
    locale,
  });

  const startedAt = Date.now();
  const raw = await callProviderJson<{
    items?: Array<{
      category: ExplanationResult['items'][number]['category'];
      originalSpan: string;
      revisedSpan: string;
      why?: string;
      whyZh?: string;
    }>;
    reusablePatterns?: Array<{
      pattern: string;
      usage?: string;
      usageZh?: string;
    }>;
  }>({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    locale,
  });
  const providerDisplayName = getLocalizedProviderName(locale, params.provider.id, params.provider.name);

  return {
    items: (raw.items || []).map((item) => ({
      category: item.category,
      originalSpan: masker.restore(item.originalSpan),
      revisedSpan: masker.restore(item.revisedSpan),
      whyZh: masker.restore(item.why || item.whyZh || ''),
    })),
    reusablePatterns: (raw.reusablePatterns || []).map((pat) => ({
      pattern: masker.restore(pat.pattern),
      usageZh: masker.restore(pat.usage || pat.usageZh || ''),
    })),
    modelUsed: `${providerDisplayName} · ${params.model} · ${formatLatencySuffix(Math.max(1, Date.now() - startedAt), undefined, locale)}`,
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
  locale?: AppLocale;
  signal?: AbortSignal;
  onStream?: (partial: { tldr: string; keyPoints: string[]; actionItems: string[] }) => void;
}): Promise<SummarizeResult> {
  const locale = normalizeLocale(params.locale);
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoSummarize(params.text, locale);
    if (params.onStream) {
      await simulateStream(
        demo.tldr,
        (partialTldr) => params.onStream?.({ tldr: partialTldr, keyPoints: [], actionItems: [] }),
        12,
        14,
        params.signal
      );
      params.onStream({ tldr: demo.tldr, keyPoints: demo.keyPoints, actionItems: [] });
      await new Promise((r) => setTimeout(r, 90));
      params.onStream({
        tldr: demo.tldr,
        keyPoints: demo.keyPoints,
        actionItems: demo.actionItems,
      });
    } else {
      await new Promise((r) => setTimeout(r, 320));
    }
    return demo;
  }

  const masker = createPrivacyMasker(params.enableMasking);
  const maskedText = masker.mask(params.text);
  const maskedRoleProfile = masker.mask(params.roleProfile);
  const maskedGlossary = maskGlossaryTerms(params.glossary, masker);
  const { system, user } = buildSummarizeStreamPrompts({
    text: maskedText,
    glossary: maskedGlossary,
    roleProfile: maskedRoleProfile,
    locale,
  });

  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(maskedText, 2048, 4096),
    locale,
    signal: params.signal,
    onText: (accumulated) => {
      if (params.onStream) {
        const parsed = parseSummarizeStreamSections(accumulated);
        params.onStream({
          tldr: masker.restore(parsed.tldr),
          keyPoints: parsed.keyPoints.map((p) => masker.restore(p)),
          actionItems: parsed.actionItems.map((a) => masker.restore(a)),
        });
      }
    },
  });

  const parsed = parseSummarizeStreamSections(streamResult.text);
  assertNonEmptyStreamOutput(
    [parsed.tldr, ...parsed.keyPoints, ...parsed.actionItems].join(' ').trim(),
    streamResult,
    locale
  );
  const providerDisplayName = getLocalizedProviderName(locale, params.provider.id, params.provider.name);
  return {
    tldr: masker.restore(parsed.tldr || ''),
    keyPoints: parsed.keyPoints.map((p) => masker.restore(p)),
    actionItems:
      parsed.actionItems.length > 0
        ? parsed.actionItems.map((a) => masker.restore(a))
        : [translate(locale, 'llm.noActionItems')],
    modelUsed: `${providerDisplayName} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs, locale)}`,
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
  locale?: AppLocale;
  signal?: AbortSignal;
  onStream?: (partial: { detectedDirection: TranslationDirection; translatedText: string }) => void;
}): Promise<TranslateResult> {
  const locale = normalizeLocale(params.locale);
  const direction = detectTranslationDirection(params.text, locale);

  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoTranslate(params.text, locale);
    if (params.onStream) {
      await simulateStream(
        demo.translatedText,
        (partialText) =>
          params.onStream?.({
            detectedDirection: demo.detectedDirection,
            translatedText: partialText,
          }),
        18,
        14,
        params.signal
      );
    } else {
      await new Promise((r) => setTimeout(r, 300));
    }
    return demo;
  }

  const masker = createPrivacyMasker(params.enableMasking);
  const maskedText = masker.mask(params.text);
  const maskedRoleProfile = masker.mask(params.roleProfile);
  const maskedGlossary = maskGlossaryTerms(params.glossary, masker);
  const { system, user } = buildTranslateStreamPrompts({
    text: maskedText,
    glossary: maskedGlossary,
    roleProfile: maskedRoleProfile,
    direction,
  });

  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(maskedText, 3072, 8192),
    locale,
    signal: params.signal,
    onText: (accumulated) => {
      if (params.onStream) {
        const parsed = parseTranslateStreamText(accumulated, direction);
        if (parsed.translatedText) {
          params.onStream({
            detectedDirection: parsed.detectedDirection,
            translatedText: masker.restore(parsed.translatedText),
          });
        }
      }
    },
  });

  const parsed = parseTranslateStreamText(streamResult.text, direction);
  const restoredTranslation = masker.restore(parsed.translatedText || '');
  assertNonEmptyStreamOutput(restoredTranslation, streamResult, locale);
  const providerDisplayName = getLocalizedProviderName(locale, params.provider.id, params.provider.name);
  return {
    detectedDirection: parsed.detectedDirection,
    translatedText: restoredTranslation,
    modelUsed: `${providerDisplayName} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs, locale)}`,
  };
}

export async function runWeeklyReview(params: {
  records: PolishRecord[];
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
  roleProfile: string;
  enableMasking?: boolean;
  demoMode: boolean;
  locale?: AppLocale;
  scope?: ReviewScope;
}): Promise<ReviewReport> {
  const locale = normalizeLocale(params.locale);
  const scope: ReviewScope = params.scope || 'all';
  const polishOnlyRecords = params.records.filter(
    (r) => !r.recordType || r.recordType === 'polish'
  );
  const sampledRecords = polishOnlyRecords.slice(0, 60);
  const now = new Date();
  const periodLabel = formatReviewPeriodLabel(
    locale,
    sampledRecords.length,
    polishOnlyRecords.length,
    scope
  );

  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 500));
    return buildLocalizedDemoReviewReport({
      locale,
      totalRecords: polishOnlyRecords.length || params.records.length,
      sampledRecords: sampledRecords.length,
      createdAt: now.toISOString(),
      scope,
    });
  }

  const masker = createPrivacyMasker(Boolean(params.enableMasking));
  const maskedRecords: PolishRecord[] = sampledRecords.map((r) => ({
    ...r,
    originalText: masker.mask(r.originalText),
    adoptedText: masker.mask(r.adoptedText),
  }));
  const { system, user } = buildReviewPrompts({
    records: maskedRecords,
    roleProfile: masker.mask(params.roleProfile),
    locale,
  });

  const startedAt = Date.now();
  const raw = await callProviderJson<{
    topIssues?: Array<{
      title: string;
      count: number;
      diagnosis?: string;
      diagnosisZh?: string;
      examples?: Array<{ original: string; revised: string }>;
    }>;
    phrasebook?: Array<{
      scenario: string;
      expression: string;
      tip?: string;
      tipZh?: string;
    }>;
    nextFocus?: string[];
  }>({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    timeoutMs: 60_000,
    locale,
  });
  const providerDisplayName = getLocalizedProviderName(locale, params.provider.id, params.provider.name);

  return {
    id: `report-${Date.now()}`,
    createdAt: now.toISOString(),
    periodLabel,
    recordCount: sampledRecords.length,
    modelUsed: `${providerDisplayName} · ${params.model} · ${formatLatencySuffix(Math.max(1, Date.now() - startedAt), undefined, locale)}`,
    locale,
    isDemo: false,
    scope,
    topIssues: (raw.topIssues || []).map((issue) => ({
      count: issue.count,
      title: masker.restore(issue.title),
      diagnosisZh: masker.restore(issue.diagnosis || issue.diagnosisZh || ''),
      examples: (issue.examples || []).map((ex) => ({
        original: masker.restore(ex.original),
        revised: masker.restore(ex.revised),
      })),
    })),
    phrasebook: (raw.phrasebook || []).map((item) => ({
      scenario: masker.restore(item.scenario),
      expression: masker.restore(item.expression),
      tipZh: masker.restore(item.tip || item.tipZh || ''),
    })),
    nextFocus: (raw.nextFocus || []).map((f) => masker.restore(f)),
  };
}

export async function testProviderConnection(params: {
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  locale?: AppLocale;
}): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const locale = normalizeLocale(params.locale);
  const start = Date.now();
  try {
    await callProviderJson<{ status: string }>({
      provider: params.provider,
      apiKey: params.apiKey,
      model: params.model,
      system: 'Return strictly {"status":"ok"}',
      user: 'ping',
      temperature: 0,
      timeoutMs: 20_000,
      locale,
    });
    const elapsed = Date.now() - start;
    return {
      ok: true,
      latencyMs: elapsed,
      message: translate(locale, 'llm.connectSuccess', { model: params.model, ms: elapsed }),
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: formatFetchError(err),
    };
  }
}

export async function fetchProviderModels(params: {
  provider: ProviderConfig;
  apiKey: string;
  locale?: AppLocale;
}): Promise<{ ok: boolean; models: string[]; message: string }> {
  const { provider, apiKey } = params;
  const locale = normalizeLocale(params.locale);
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };

  try {
    if (provider.protocol === 'gemini') {
      const url = `${baseUrl}/models?key=${encodeURIComponent(apiKey)}`;
      const res = await fetchWithTimeout(url, { headers }, DEFAULT_FETCH_MODELS_TIMEOUT_MS, locale);
      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 200)}`);
      }
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const models = (data.models || [])
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
      return {
        ok: true,
        models,
        message: translate(locale, 'llm.fetchedModels', { count: models.length }),
      };
    }

    if (provider.protocol === 'anthropic') {
      if (apiKey) headers['x-api-key'] = apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const res = await fetchWithTimeout(
      `${baseUrl}/models`,
      { headers },
      DEFAULT_FETCH_MODELS_TIMEOUT_MS,
      locale
    );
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
      return { ok: false, models: [], message: translate(locale, 'llm.noModelsReturned') };
    }
    return {
      ok: true,
      models,
      message: translate(locale, 'llm.fetchedModels', { count: models.length }),
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      message: translate(locale, 'llm.fetchModelsFailed', { error: formatFetchError(err) }),
    };
  }
}
