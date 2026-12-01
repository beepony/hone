import type {
  ExplanationResult,
  GlossaryTerm,
  PolishRecord,
  PolishResult,
  ProviderConfig,
  QuickReplyResult,
  ReviewReport,
  SummarizeResult,
  ToneKey,
  TranslateResult,
} from '../src/types';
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
}

const DEFAULT_JSON_TIMEOUT_MS = 45_000;
const DEFAULT_STREAM_TOTAL_TIMEOUT_MS = 120_000;
const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 35_000;
const DEFAULT_FETCH_MODELS_TIMEOUT_MS = 15_000;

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
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await activeFetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`请求超时（>${Math.round(timeoutMs / 1000)}s）`);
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

function assertNonEmptyStreamOutput(content: string, streamResult: StreamCallResult): void {
  if (content.trim()) return;
  if (streamResult.sawReasoning && streamResult.finishReason === 'length') {
    throw new Error(
      '模型思考过程占满了输出额度，未返回正文内容。建议缩短文本或在设置中切换为非思考模型后重试。'
    );
  }
  if (streamResult.finishReason === 'length') {
    throw new Error('文本较长导致模型输出被截断，未返回完整内容，请分段处理或重试。');
  }
  throw new Error('模型未返回有效内容，请稍后重试或切换其他模型。');
}

function formatLatencySuffix(totalMs: number, ttftMs?: number): string {
  const totalSec = (totalMs / 1000).toFixed(1);
  if (typeof ttftMs === 'number' && ttftMs > 0) {
    const ttftSec = (ttftMs / 1000).toFixed(1);
    return `首字 ${ttftSec}s · 共 ${totalSec}s`;
  }
  return `${totalSec}s`;
}

function detectTranslationDirection(text: string): 'en_to_zh' | 'zh_to_en' {
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinCount = (text.match(/[A-Za-z]/g) || []).length;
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
      timeoutMs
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
      timeoutMs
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
      timeoutMs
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
        tipZh?: string;
        issueTags?: string[];
      };
      return { body, meta: parsed };
    } catch {
      return { body, meta: {} };
    }
  }
  // Fallback if model returned pure JSON
  if (trimmed.startsWith('{') || trimmed.startsWith('```')) {
    try {
      const parsed = JSON.parse(extractJsonString(trimmed)) as {
        variant?: { text?: string; tipZh?: string };
        variants?: Array<{ text?: string; tipZh?: string }>;
        text?: string;
        tipZh?: string;
        issueTags?: string[];
      };
      const body =
        parsed.variant?.text ||
        parsed.variants?.[0]?.text ||
        parsed.text ||
        trimmed;
      const tipZh =
        parsed.variant?.tipZh ||
        parsed.variants?.[0]?.tipZh ||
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

function parseTranslateStreamText(
  raw: string,
  fallbackDirection: 'en_to_zh' | 'zh_to_en'
): {
  detectedDirection: 'en_to_zh' | 'zh_to_en';
  translatedText: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  const firstNewline = normalized.indexOf('\n');
  const firstLine = (firstNewline === -1 ? normalized : normalized.slice(0, firstNewline)).trim();

  if (/^DIR\s*:\s*(en_to_zh|zh_to_en)$/i.test(firstLine)) {
    const dir = firstLine.toLowerCase().includes('zh_to_en') ? 'zh_to_en' : 'en_to_zh';
    const body = firstNewline === -1 ? '' : normalized.slice(firstNewline + 1).replace(/^\n+/, '');
    return { detectedDirection: dir, translatedText: body };
  }

  // If we're still receiving the `DIR:...` first line, wait before showing it
  if (firstNewline === -1 && /^D(I(R(\s*:\s*(e(n(_(t(o(_(z(h)?)?)?)?)?)?)?|z(h(_(t(o(_(e(n)?)?)?)?)?)?)?)?)?)?)?$/i.test(firstLine)) {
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
  idleTimeoutMs = DEFAULT_STREAM_IDLE_TIMEOUT_MS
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
            reject(new Error(`流式响应空闲超时（>${Math.round(idleTimeoutMs / 1000)}s）`));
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

async function callProviderStream(
  params: LlmCallParams & { onDelta: (delta: string) => void }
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
    onDelta,
  } = params;
  const startedAt = Date.now();
  let ttftMs = 0;
  const trackedOnDelta = (delta: string) => {
    if (!ttftMs && delta) {
      ttftMs = Math.max(1, Date.now() - startedAt);
    }
    onDelta(delta);
  };
  const baseUrl = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };
  const controller = new AbortController();
  const totalTimer = setTimeout(() => controller.abort(), timeoutMs);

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
      controller
    );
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
      controller
    );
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
    controller
  );
  const totalMs = Math.max(1, Date.now() - startedAt);
  return { text, ttftMs: ttftMs || totalMs, totalMs, sawReasoning, finishReason };
  } catch (err) {
    if (controller.signal.aborted && !(err instanceof Error && err.message.includes('超时'))) {
      throw new Error(`模型响应超时（>${Math.round(timeoutMs / 1000)}s）`);
    }
    throw err;
  } finally {
    clearTimeout(totalTimer);
  }
}

async function simulateStream(
  fullText: string,
  onPartial: (partial: string) => void,
  chunkSize = 10,
  delayMs = 16
): Promise<void> {
  if (!fullText) return;
  let cursor = 0;
  while (cursor < fullText.length) {
    cursor = Math.min(fullText.length, cursor + chunkSize);
    onPartial(fullText.slice(0, cursor));
    if (cursor < fullText.length) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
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
  const isSample = clean.toLowerCase().includes('chase the future');
  const suffix = tweak ? ` (${tweak})` : '';

  if (isSample) {
    const allSampleVariants: PolishResult['variants'] = [
      {
        tone: 'natural',
        text:
          tweak === '更短一点'
            ? 'Do you ever feel like we spend so much time chasing the future that we forget to live now?'
            : 'Do you ever feel like we spend so much time chasing the future that we forget to live in the present?',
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
    ];
    const matched = allSampleVariants.find((v) => v.tone === tone) || allSampleVariants[0];
    return {
      modelUsed: '体验模式（内置示例）',
      recommendedTone: inferRecommendedTone(sourceApp),
      issueTags: ['chinglish', 'grammar_tense', 'word_choice'],
      variants: [matched],
    };
  }

  const hasJapanese = /[\u3040-\u30FF]/.test(clean);
  const hasKorean = /[\uAC00-\uD7AF\u1100-\u11FF]/.test(clean);
  const hasChinese = !hasJapanese && /[\u4E00-\u9FFF]/.test(clean);

  if (hasChinese) {
    const zhVariants: PolishResult['variants'] = [
      {
        tone: 'natural',
        text: `${clean}${suffix}`,
        tipZh: '体验模式保持中文同语种展示；配置模型 API Key 后即可获得真实全场景中文润色。',
      },
      {
        tone: 'polite',
        text: `想跟您温和沟通一下：${clean}${suffix}`,
        tipZh: '体验模式示例：加入温和开场，配置真实模型后将按语境自然润色。',
      },
      {
        tone: 'formal',
        text: `特此说明：${clean}${suffix}`,
        tipZh: '体验模式示例：切换为更正式的书面表达，配置真实模型后效果更佳。',
      },
      {
        tone: 'concise',
        text: `${clean}${suffix}`,
        tipZh: '体验模式示例：配置真实模型 API Key 后可自动精简冗余表达。',
      },
    ];
    const matched = zhVariants.find((v) => v.tone === tone) || zhVariants[0];
    return {
      modelUsed: '体验模式（内置示例）',
      recommendedTone: inferRecommendedTone(sourceApp),
      issueTags: ['word_choice'],
      variants: [matched],
    };
  }

  if (hasJapanese || hasKorean) {
    return {
      modelUsed: '体验模式（内置示例）',
      recommendedTone: inferRecommendedTone(sourceApp),
      issueTags: ['word_choice'],
      variants: [
        {
          tone,
          text: `${clean}${suffix}`,
          tipZh: '体验模式保持原文同语种展示；配置模型 API Key 后即可进行真实母语级同语种润色。',
        },
      ],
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
        category: 'grammar_tense',
        originalSpan: 'spend too much time to chase',
        revisedSpan: 'spend so much time chasing',
        whyZh: '英语中 "spend time" 后固定接动名词（doing），而非不定式（to do）；用 "chasing" 更符合母语习惯。',
      },
      {
        category: 'sentence_structure',
        originalSpan: 'too much time ..., and forget how to live',
        revisedSpan: 'so much time ... that we forget to live',
        whyZh: '中文习惯用逗号和“并且”并列两层意思，英文用 "so ... that ..." 点出因果，句式更紧凑，也省去了冗余的 "how"。',
      },
      {
        category: 'tone_pragmatics',
        originalSpan: 'Do you ever feel',
        revisedSpan: adoptedTone === 'formal' ? 'Do you ever reflect on' : 'Do you ever feel like',
        whyZh: '日常聊天里问“你有没有觉得……”，加上 "like"（feel like）语感更柔和松弛，像面对面交谈。',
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

export function generateDemoQuickReply(
  receivedMessage: string,
  replyIntent: string,
  sourceApp: string,
  tweak?: string,
  tone: ToneKey = 'natural'
): QuickReplyResult {
  const intent = replyIntent.trim() || '收到并跟进';
  const isEmail =
    (sourceApp || '').toLowerCase().includes('outlook') ||
    (sourceApp || '').toLowerCase().includes('mail') ||
    receivedMessage.includes('Subject:');
  const shorter = tweak === '更短一点';

  const variantsByTone: Record<ToneKey, { text: string; tipZh: string }> = {
    natural: {
      text: shorter
        ? `Got it, thanks for the heads-up! I'll follow up on "${intent}" and keep you posted.`
        : isEmail
        ? `Hi team,\n\nThanks for the update! That works for me—I'll follow up on this (${intent}) and circle back as soon as I have an update.\n\nBest,`
        : `Thanks for sharing! Sounds good—I'll take it from here (${intent}) and keep you posted.`,
      tipZh: '自然平等的母语同事口吻，直接回应并给出明确跟进预期。',
    },
    polite: {
      text: shorter
        ? `Thanks so much for flagging this! Would it be alright if we align on "${intent}"?`
        : isEmail
        ? `Hi team,\n\nThank you for the detailed context. I really appreciate you flagging this early. Regarding "${intent}", would it work if we align on the next steps together?\n\nBest regards,`
        : `Thanks so much for letting me know! Would you mind if we go with "${intent}"? Happy to adjust if needed.`,
      tipZh: '先致谢再提出诉求，用 "Would it work if..." 缓冲语气，减少摩擦。',
    },
    formal: {
      text: isEmail
        ? `Hello team,\n\nThank you for the update. We have reviewed the details and would like to proceed with the following plan: ${intent}. Please let us know if there are any concerns or blockers.\n\nBest regards,`
        : `Thank you for the update. We will proceed accordingly (${intent}) and share a confirmation once complete.`,
      tipZh: '结构清晰、用词克制，适合 Outlook 正式邮件或跨部门对齐。',
    },
    concise: {
      text: `Ack'd—will proceed with: ${intent}. Will update once done.`,
      tipZh: '极简高效，结论先行，适合工单、群聊和紧急同步。',
    },
  };

  const picked = variantsByTone[tone] || variantsByTone.natural;
  return {
    modelUsed: '体验模式（内置示例）',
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
  onStream?: (text: string) => void;
}): Promise<PolishResult> {
  const targetTone: ToneKey = params.tone || 'natural';
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoPolish(params.text, params.sourceApp, params.tweakInstruction, targetTone);
    if (params.onStream && demo.variants[0]?.text) {
      await simulateStream(demo.variants[0].text, params.onStream, 8, 14);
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
  });

  let accumulated = '';
  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(maskedText, 2048, 8192),
    onDelta: (delta) => {
      accumulated += delta;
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
  assertNonEmptyStreamOutput(restoredText, streamResult);

  return {
    variants: [
      {
        tone: targetTone,
        text: restoredText,
        tipZh: masker.restore(meta.tipZh || '已按目标口吻优化表达自然度与清晰度。'),
      },
    ],
    issueTags: Array.isArray(meta.issueTags) ? meta.issueTags : [],
    modelUsed: `${params.provider.name} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs)}`,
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
  onStream?: (text: string) => void;
}): Promise<QuickReplyResult> {
  const targetTone: ToneKey = params.tone || inferRecommendedTone(params.sourceApp);
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoQuickReply(
      params.receivedMessage,
      params.replyIntent,
      params.sourceApp,
      params.tweakInstruction,
      targetTone
    );
    if (params.onStream && demo.variants[0]?.text) {
      await simulateStream(demo.variants[0].text, params.onStream, 10, 14);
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
  });

  let accumulated = '';
  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(`${maskedMessage}\n${maskedIntent}`, 1536, 4096),
    onDelta: (delta) => {
      accumulated += delta;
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
  assertNonEmptyStreamOutput(restoredBody, streamResult);
  return {
    variants: [
      {
        tone: targetTone,
        text: restoredBody,
        tipZh: masker.restore(
          meta.tipZh || '结合对方上下文与你的回复意图，采用地道自然的职场回复方式。'
        ),
      },
    ],
    modelUsed: `${params.provider.name} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs)}`,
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

  const masker = createPrivacyMasker(params.enableMasking);
  const maskedOrig = masker.mask(params.originalText);
  const maskedAdopted = masker.mask(params.adoptedText);
  const maskedRoleProfile = masker.mask(params.roleProfile);

  const { system, user } = buildExplanationPrompts({
    originalText: maskedOrig,
    adoptedText: maskedAdopted,
    adoptedTone: params.adoptedTone,
    roleProfile: maskedRoleProfile,
  });

  const startedAt = Date.now();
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
      originalSpan: masker.restore(item.originalSpan),
      revisedSpan: masker.restore(item.revisedSpan),
      whyZh: masker.restore(item.whyZh),
    })),
    reusablePatterns: (raw.reusablePatterns || []).map((pat) => ({
      pattern: masker.restore(pat.pattern),
      usageZh: masker.restore(pat.usageZh),
    })),
    modelUsed: `${params.provider.name} · ${params.model} · ${formatLatencySuffix(Math.max(1, Date.now() - startedAt))}`,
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
  onStream?: (partial: { tldr: string; keyPoints: string[]; actionItems: string[] }) => void;
}): Promise<SummarizeResult> {
  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoSummarize(params.text);
    if (params.onStream) {
      await simulateStream(
        demo.tldr,
        (partialTldr) => params.onStream?.({ tldr: partialTldr, keyPoints: [], actionItems: [] }),
        12,
        14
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
  });

  let accumulated = '';
  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(maskedText, 2048, 4096),
    onDelta: (delta) => {
      accumulated += delta;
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
    streamResult
  );
  return {
    tldr: masker.restore(parsed.tldr || ''),
    keyPoints: parsed.keyPoints.map((p) => masker.restore(p)),
    actionItems:
      parsed.actionItems.length > 0
        ? parsed.actionItems.map((a) => masker.restore(a))
        : ['暂无需你方直接跟进的明确待办'],
    modelUsed: `${params.provider.name} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs)}`,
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
  onStream?: (partial: { detectedDirection: 'en_to_zh' | 'zh_to_en'; translatedText: string }) => void;
}): Promise<TranslateResult> {
  const direction = detectTranslationDirection(params.text);

  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    const demo = generateDemoTranslate(params.text);
    if (params.onStream) {
      await simulateStream(
        demo.translatedText,
        (partialText) =>
          params.onStream?.({
            detectedDirection: demo.detectedDirection,
            translatedText: partialText,
          }),
        18,
        14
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

  let accumulated = '';
  const streamResult = await callProviderStream({
    provider: params.provider,
    apiKey: params.apiKey,
    model: params.model,
    system,
    user,
    temperature: params.temperature,
    maxTokens: estimateDynamicMaxTokens(maskedText, 3072, 8192),
    onDelta: (delta) => {
      accumulated += delta;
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
  assertNonEmptyStreamOutput(restoredTranslation, streamResult);
  return {
    detectedDirection: parsed.detectedDirection,
    translatedText: restoredTranslation,
    modelUsed: `${params.provider.name} · ${params.model} · ${formatLatencySuffix(streamResult.totalMs, streamResult.ttftMs)}`,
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
}): Promise<ReviewReport> {
  const polishOnlyRecords = params.records.filter(
    (r) => !r.recordType || r.recordType === 'polish'
  );
  const sampledRecords = polishOnlyRecords.slice(0, 60);
  const now = new Date();
  const periodLabel =
    polishOnlyRecords.length > sampledRecords.length
      ? `最近 ${sampledRecords.length} 条润色语料复盘（共 ${polishOnlyRecords.length} 条）`
      : `最近 ${sampledRecords.length} 条润色语料复盘`;

  if (params.demoMode || (!params.apiKey && params.provider.id !== 'ollama' && params.provider.protocol !== 'github_copilot')) {
    await new Promise((r) => setTimeout(r, 500));
    return {
      id: `report-${Date.now()}`,
      createdAt: now.toISOString(),
      periodLabel,
      recordCount: sampledRecords.length,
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

  const masker = createPrivacyMasker(Boolean(params.enableMasking));
  const maskedRecords: PolishRecord[] = sampledRecords.map((r) => ({
    ...r,
    originalText: masker.mask(r.originalText),
    adoptedText: masker.mask(r.adoptedText),
  }));
  const { system, user } = buildReviewPrompts({
    records: maskedRecords,
    roleProfile: masker.mask(params.roleProfile),
  });

  const startedAt = Date.now();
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
    timeoutMs: 60_000,
  });

  return {
    id: `report-${Date.now()}`,
    createdAt: now.toISOString(),
    periodLabel,
    recordCount: sampledRecords.length,
    modelUsed: `${params.provider.name} · ${params.model} · ${formatLatencySuffix(Math.max(1, Date.now() - startedAt))}`,
    topIssues: (raw.topIssues || []).map((issue) => ({
      ...issue,
      title: masker.restore(issue.title),
      diagnosisZh: masker.restore(issue.diagnosisZh),
      examples: (issue.examples || []).map((ex) => ({
        original: masker.restore(ex.original),
        revised: masker.restore(ex.revised),
      })),
    })),
    phrasebook: (raw.phrasebook || []).map((item) => ({
      scenario: masker.restore(item.scenario),
      expression: masker.restore(item.expression),
      tipZh: masker.restore(item.tipZh),
    })),
    nextFocus: (raw.nextFocus || []).map((f) => masker.restore(f)),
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
      timeoutMs: 20_000,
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
      message: formatFetchError(err),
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
      const res = await fetchWithTimeout(url, { headers }, DEFAULT_FETCH_MODELS_TIMEOUT_MS);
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

    const res = await fetchWithTimeout(`${baseUrl}/models`, { headers }, DEFAULT_FETCH_MODELS_TIMEOUT_MS);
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
      message: `拉取模型失败：${formatFetchError(err)}`,
    };
  }
}
