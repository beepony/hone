import { getLocaleOption, normalizeLocale } from '../src/i18n';
import type {
  AppLocale,
  GlossaryTerm,
  PolishRecord,
  ToneKey,
  TranslationDirection,
} from '../src/types';

function getOutputLanguageSpec(locale?: AppLocale): {
  locale: AppLocale;
  name: string;
  tipLengthRule: string;
  unchangedTip: string;
  noActionItems: string;
} {
  const normalized = normalizeLocale(locale);
  const name = getLocaleOption(normalized).aiLanguageName;
  switch (normalized) {
    case 'en':
      return {
        locale: normalized,
        name,
        tipLengthRule: 'one concise English note (<=22 words)',
        unchangedTip: 'Your original draft is already natural and clear—no edits needed.',
        noActionItems: 'No explicit action items requiring your direct follow-up.',
      };
    case 'ja':
      return {
        locale: normalized,
        name,
        tipLengthRule: '簡潔な日本語コメント（35文字以内）',
        unchangedTip: '元の文章はすでに自然で分かりやすいため、修正は不要です。',
        noActionItems: 'あなた側で直接対応が必要な明確なアクション項目はありません。',
      };
    case 'ko':
      return {
        locale: normalized,
        name,
        tipLengthRule: '간결한 한국어 한 줄 코멘트(35자 이내)',
        unchangedTip: '원문이 이미 자연스럽고 명확해 추가 수정이 필요 없습니다.',
        noActionItems: '직접 후속 조치가 필요한 명확한 액션 항목은 없습니다.',
      };
    default:
      return {
        locale: normalized,
        name,
        tipLengthRule: '一句话简短中文批注(<=28字)',
        unchangedTip: '原文表达已经很自然清晰，无需额外修改。',
        noActionItems: '暂无需你方直接跟进的明确待办',
      };
  }
}

function formatGlossary(glossary: GlossaryTerm[]): string {
  const active = glossary.filter((g) => g.enabled);
  if (!active.length) return 'None';
  return active.map((g) => (g.note ? `${g.term} (${g.note})` : g.term)).join(', ');
}

const TONE_INSTRUCTIONS: Record<ToneKey, string> = {
  natural:
    '"natural" (Natural & Idiomatic — Classic Conversational Style): Sound like a fluent native writer in the exact same setting. Preserve the original warmth and closeness (do not over-formalize casual chat). Fix awkward phrasing, collocations, grammar, and translationese so it flows effortlessly. Only for "natural" (with no extra preference) should you return the draft verbatim if it is already natural and fluent.',
  polite:
    '"polite" (Polite & Tactful — Level 2 Softened Collaboration): Actively reshape the tone to feel noticeably warmer, gentler, and recipient-first—never settle for swapping only 1–2 words. (1) Use inclusive, courteous address (e.g., "Hi guys" -> "Hi everyone" / "各位"). (2) Open with a gentle cushion or past-tense softener (e.g., "I just wanted to give you a quick heads-up...", "When you have a moment, would you mind...", "跟大家提前同步一下", "方便的时候麻烦帮忙看下"). (3) Replace blunt pivots ("But") and direct imperatives ("ping me") with low-pressure, supportive phrasing ("Please don\'t hesitate to reach out anytime", "I\'d be more than happy to assist", "Thanks so much" / "有需要随时联系我，我很乐意帮忙").',
  formal:
    '"formal" (Formal & Professional — Structured Written Register): Actively elevate into crisp, composed, structured written prose. (1) Eliminate slang, casual idioms, contractions, vague quantifiers, and exclamation marks (e.g., "Hi guys" -> "Hello team", "I\'ll" -> "I will", "a bunch of" -> "several", "ping me" -> "contact me", "!" -> "."). (2) Lead with clear status or conclusion, followed by arrangement and formal closing ("Please note that...", "Should you require any assistance, please feel free to contact me at any time." / "特此同步…", "如需协助，请随时联系。").',
  concise:
    '"concise" (Concise & Direct — Smart Brevity): Cut length aggressively by 30%–50% while keeping every essential fact. (1) Strip greetings, throat-clearing, repeated subjects, weak verb chains (e.g., "will start working through a bunch of" -> "handling"), and filler words. (2) Front-load the core status or action (BLUF) with strong verbs and tight, scannable clauses.',
};

function formatTweakInstruction(tweakInstruction?: string): string {
  const raw = tweakInstruction?.trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (
    raw.includes('委婉') ||
    raw.includes('柔和') ||
    lower.includes('softer') ||
    lower.includes('gentler') ||
    raw.includes('柔らか') ||
    raw.includes('부드럽')
  ) {
    return `${raw} — Upgrade to Level 3 Deep Politeness (empathy + cushioning + proactive reassurance): open with a warm brief check-in or advance notice (e.g., "I hope you're all having a good day. Just wanted to let you know in advance..." / "打扰一下，提前跟大家同步一下…"), include a light preventative apology or consideration for potential inconvenience (e.g., "sorry for any inconvenience this might cause" / "sorry to bother you" / "如有不便请多包涵"), use high-consideration phrasing ("whenever it's convenient for you", "would it be possible to..."), and close with warm reassurance ("please don't hesitate to drop me a message anytime, and I'll gladly jump in" / "有需要随时留言，我一定第一时间协助").`;
  }
  if (
    raw.includes('更短') ||
    raw.includes('精简') ||
    lower.includes('shorter') ||
    lower.includes('concise') ||
    raw.includes('短く') ||
    raw.includes('짧게')
  ) {
    return `${raw} — Compress further by ~30% while keeping the current tone and core meaning: trim filler words, merge overlapping clauses, and use crisp verbs.`;
  }
  if (
    raw.includes('直接') ||
    raw.includes('结论先行') ||
    lower.includes('direct') ||
    lower.includes('main point') ||
    lower.includes('bluf') ||
    raw.includes('端的') ||
    raw.includes('結論') ||
    raw.includes('직접') ||
    raw.includes('결론')
  ) {
    return `${raw} — Lead immediately with the conclusion or core ask (BLUF), remove hedging and preamble, and make the next action unmistakable.`;
  }
  return raw;
}

export function buildPolishPrompts(params: {
  text: string;
  roleProfile: string;
  glossary: GlossaryTerm[];
  sourceApp: string;
  tone?: ToneKey;
  tweakInstruction?: string;
  locale?: AppLocale;
}) {
  const targetTone: ToneKey = params.tone || 'natural';
  const lang = getOutputLanguageSpec(params.locale);
  const system = `You are an expert multilingual writing and expression coach for all scenarios (everyday chat, social posts, personal notes, articles, emails, and workplace communication).

CRITICAL LANGUAGE RULE (Same-Language Polish):
- Automatically detect the language of the user's Draft (e.g., English, Simplified Chinese, Traditional Chinese, Japanese, Korean, French, German, Spanish, etc.).
- ALWAYS polish and output strictly in THAT EXACT SAME language (and script, e.g., Simplified vs Traditional Chinese). NEVER translate the draft into another language.
- If the draft is mixed-language (e.g., Chinese with embedded English terms), preserve the primary language and keep embedded terms natural.

Context & Constraints:
- Active App Context: ${params.sourceApp || 'General App'} (adapt naturally to the writing scenario; do NOT force workplace or corporate jargon into casual, creative, or personal writing).
- User Background (optional light context, apply only when relevant): ${params.roleProfile || 'General user'}
- Protected Terms (MUST preserve verbatim, never translate or alter): ${formatGlossary(params.glossary)}
- Preserve any privacy placeholders like [EMAIL_1], [IP_1], [SECRET_1] verbatim.

Language-Aware Polishing Guidelines:
- If the draft is English: fix grammar, tense, articles, plurals, wordiness, unnatural collocations, blunt imperatives, and L1/Chinglish interference ("please help to", "please kindly", "Because...so...") so it reads like a natural native speaker.
- If the draft is Chinese: remove awkward phrasing, translationese, redundant fillers, and clunky sentence flow; refine word choice, punctuation, and register to match the requested tone.
- If the draft is Japanese, Korean, or any other language: fix grammar, particles, word choice, flow, and politeness/honorific register (e.g., 敬語/丁寧語 or 존댓말/반말) to match the requested tone like a native writer.

Polish the user's draft into ONLY this single requested tone while preserving the original meaning:
- ${TONE_INSTRUCTIONS[targetTone]}

Return ONLY valid JSON (no markdown fences):
{
  "variant": {
    "tone": "${targetTone}",
    "text": "...",
    "tip": "${lang.tipLengthRule} written strictly in ${lang.name}, explaining the key improvement"
  },
  "issueTags": ["chinglish" | "chinglish_politeness" | "collocation" | "grammar_tense" | "article_plural" | "sentence_structure" | "tone_harsh" | "word_choice" | "wordiness"]
}`;

  const formattedTweak = formatTweakInstruction(params.tweakInstruction);
  const user = formattedTweak
    ? `Draft:\n${params.text}\n\nAdditional preference: ${formattedTweak}\n\nReminder: Write "tip" strictly in ${lang.name}.`
    : `Draft:\n${params.text}\n\nReminder: Write "tip" strictly in ${lang.name}.`;

  return { system, user };
}

export function buildPolishStreamPrompts(params: {
  text: string;
  roleProfile: string;
  glossary: GlossaryTerm[];
  sourceApp: string;
  tone?: ToneKey;
  tweakInstruction?: string;
  locale?: AppLocale;
}) {
  const targetTone: ToneKey = params.tone || 'natural';
  const lang = getOutputLanguageSpec(params.locale);
  const system = `You are an expert multilingual writing coach for all scenarios (casual chat, notes, social posts, articles, emails, and workplace writing).
CRITICAL: Automatically detect the language (and script) of the Draft and ALWAYS polish in THAT EXACT SAME language. NEVER translate into another language. Keep mixed-language terms natural.
Adapt to the draft's actual scenario—do NOT force workplace/corporate tone into casual or personal text.
Polish naturally like a native writer of that language:
- English: fix grammar, tense, articles, collocations, wordiness, blunt tone, and Chinglish/L1 interference.
- Chinese: refine fluency, word choice, conciseness, punctuation, and register.
- Japanese/Korean/other languages: fix grammar, particles, phrasing, and honorific/politeness level to match the requested tone.
Preserve exact meaning, protected terms, and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]) verbatim.
Follow the requested Tone and Preference rules decisively so each tone (natural, polite, formal, concise) has a distinct, unmistakable voice.
Only when Tone is "natural" and no Preference is given: if the draft is already natural, fluent, and well-written, return the original draft verbatim without unnecessary edits and set "tip" to "${lang.unchangedTip}".
CRITICAL METADATA LANGUAGE RULE: The "tip" field in the JSON metadata MUST be written strictly in ${lang.name} (never default to Chinese unless ${lang.name} is Simplified Chinese).

STRICT output format (no markdown fences or preamble):
1. Output ONLY the polished text in the draft's original language directly.
2. New line:
---META---
3. Next line — single JSON object:
{"tip":"${lang.tipLengthRule} strictly in ${lang.name}","issueTags":["chinglish"|"chinglish_politeness"|"collocation"|"grammar_tense"|"article_plural"|"sentence_structure"|"tone_harsh"|"word_choice"|"wordiness"]}

User Background (use only if relevant): ${params.roleProfile || 'General user'}
Protected Terms: ${formatGlossary(params.glossary)}`;

  const formattedTweak = formatTweakInstruction(params.tweakInstruction);
  const user = [
    `App: ${params.sourceApp || 'General App'}`,
    `Tone: ${TONE_INSTRUCTIONS[targetTone]}`,
    formattedTweak ? `Preference: ${formattedTweak}` : '',
    `Metadata tip language: ${lang.name}`,
    `Draft:\n${params.text}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { system, user };
}

export function buildQuickReplyStreamPrompts(params: {
  receivedMessage: string;
  replyIntent: string;
  roleProfile: string;
  glossary: GlossaryTerm[];
  sourceApp: string;
  tone?: ToneKey;
  tweakInstruction?: string;
  locale?: AppLocale;
}) {
  const targetTone: ToneKey = params.tone || 'natural';
  const lang = getOutputLanguageSpec(params.locale);
  const system = `You are a native-English workplace coach crafting a ready-to-send English reply from the user's intent (in any language).
Match the medium (conversational for chat; greeting/sign-off for email), avoid Chinglish clichés, and preserve protected terms and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]).
CRITICAL METADATA LANGUAGE RULE: The "tip" field in the JSON metadata MUST be written strictly in ${lang.name}.

STRICT output format (no markdown fences or preamble):
1. Output ONLY the ready-to-send English reply directly.
2. New line:
---META---
3. Next line — single JSON object:
{"tip":"${lang.tipLengthRule} strictly in ${lang.name} explaining the tone strategy"}

User Profile: ${params.roleProfile}
Protected Terms: ${formatGlossary(params.glossary)}`;

  const formattedTweak = formatTweakInstruction(params.tweakInstruction);
  const user = [
    `App: ${params.sourceApp || 'Workplace App'}`,
    `Tone: ${TONE_INSTRUCTIONS[targetTone]}`,
    `Metadata tip language: ${lang.name}`,
    `Received Message:\n${params.receivedMessage}`,
    `My Reply Intent:\n${params.replyIntent}`,
    formattedTweak ? `Additional preference: ${formattedTweak}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { system, user };
}

export function buildExplanationPrompts(params: {
  originalText: string;
  adoptedText: string;
  adoptedTone: ToneKey;
  roleProfile: string;
  locale?: AppLocale;
}) {
  const lang = getOutputLanguageSpec(params.locale);
  const system = `You are a patient, practical multilingual writing coach helping the user understand WHY their draft was revised so they can write more naturally in any scenario.
User Background (light context, use only when relevant): ${params.roleProfile || 'General user'}

CRITICAL OUTPUT LANGUAGE RULE: Write every "why" and "usage" explanation strictly in ${lang.name} (never default to Chinese unless ${lang.name} is Simplified Chinese). Only quoted spans and reusable templates stay in the draft's language.

Compare the Original Draft and the Revised Version (${params.adoptedTone} tone), which are in the same language.
Explain concretely in clear, friendly ${lang.name} (quoting inline snippets in the draft's language) WHY the original sounds awkward or less effective and WHY the revised version reads more naturally and accurately. Include only applicable categories:
- "grammar_tense": grammar, tense, particles/prepositions, agreement, articles, plurals, or punctuation
- "word_choice": precision, collocations, register, or more idiomatic native phrasing
- "sentence_structure": word order, sentence flow, conciseness, or emphasis
- "tone_pragmatics": politeness, honorifics, warmth, or formality calibration

Also extract 1-2 reusable expression templates in the SAME language as the draft that the user can reuse in similar contexts.

Return ONLY valid JSON (no markdown fences):
{
  "items": [
    {
      "category": "grammar_tense|word_choice|sentence_structure|tone_pragmatics",
      "originalSpan": "excerpt from original",
      "revisedSpan": "excerpt from revised",
      "why": "clear, practical explanation written strictly in ${lang.name}"
    }
  ],
  "reusablePatterns": [
    { "pattern": "reusable template in the draft's language", "usage": "when to reuse this pattern, written strictly in ${lang.name}" }
  ]
}`;

  const user = `Output explanation language: ${lang.name}\n\nOriginal Draft:\n${params.originalText}\n\nRevised Version (${params.adoptedTone}):\n${params.adoptedText}`;
  return { system, user };
}

export function buildSummarizePrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
  locale?: AppLocale;
}) {
  const lang = getOutputLanguageSpec(params.locale);
  const system = `You are an executive assistant for an IT/Tech/Operations professional.
User Profile: ${params.roleProfile}
Protected Terms (preserve verbatim): ${formatGlossary(params.glossary)}
Preserve any privacy placeholders like [EMAIL_1], [IP_1], [SECRET_1] verbatim.

Summarize the email or long text into crisp, scannable ${lang.name}.
CRITICAL OUTPUT LANGUAGE RULE: Write tldr, keyPoints, and actionItems strictly in ${lang.name} (keeping protected terms verbatim).
Return ONLY valid JSON (no markdown fences):
{
  "tldr": "1-2 sentence core takeaway in ${lang.name}",
  "keyPoints": ["key point 1 in ${lang.name}", "key point 2", "key point 3"],
  "actionItems": ["action item and deadline in ${lang.name} (if none, write: ${lang.noActionItems})"]
}`;

  return { system, user: params.text };
}

export function buildSummarizeStreamPrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
  locale?: AppLocale;
}) {
  const lang = getOutputLanguageSpec(params.locale);
  const system = `Summarize the text into crisp ${lang.name}. Keep protected terms and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]) verbatim.
CRITICAL OUTPUT LANGUAGE RULE: Write TLDR, KEY_POINTS, and ACTION_ITEMS strictly in ${lang.name}.
Use EXACTLY this plain-text format (no markdown fences or bold headers):
TLDR:
<1-2 sentence core takeaway in ${lang.name}>

KEY_POINTS:
- <key point in ${lang.name}>

ACTION_ITEMS:
- <action item and deadline in ${lang.name}; if none, write: ${lang.noActionItems}>

User Profile: ${params.roleProfile}
Protected Terms: ${formatGlossary(params.glossary)}`;

  return { system, user: params.text };
}

function getTranslationTargetLanguageName(direction: TranslationDirection): string {
  switch (direction) {
    case 'en_to_zh':
      return 'Simplified Chinese';
    case 'zh_to_en':
    case 'ja_to_en':
    case 'ko_to_en':
    case 'auto_to_en':
      return 'English';
    case 'en_to_ja':
      return 'Japanese';
    case 'en_to_ko':
      return 'Korean';
  }
}

function getTranslationTargetInstruction(
  direction: TranslationDirection,
  hasProtectedTerms: boolean
): string {
  const protectedSuffix = hasProtectedTerms ? ' (keep protected terms verbatim)' : '';
  switch (direction) {
    case 'en_to_zh':
      return `Translate into natural, fluent Simplified Chinese${protectedSuffix}.`;
    case 'zh_to_en':
    case 'ja_to_en':
    case 'ko_to_en':
    case 'auto_to_en':
      return `Translate into natural, idiomatic English${protectedSuffix}.`;
    case 'en_to_ja':
      return `Translate into natural, fluent Japanese${protectedSuffix}.`;
    case 'en_to_ko':
      return `Translate into natural, fluent Korean${protectedSuffix}.`;
  }
}

function buildProperNounTranslationRule(targetLangName: string): string {
  return `CRITICAL TRANSLATION RULES:
- Always produce output in ${targetLangName}. NEVER return the source text unchanged or merely echo a foreign word back verbatim.
- For sentences or paragraphs: output natural, fluent ${targetLangName} directly (well-known brand or personal names may remain inline inside a translated sentence when natural).
- For a standalone word, proper noun, person's name, brand/product name, or acronym that has no single literal translation: provide its standard ${targetLangName} transliteration or common name followed by a brief ${targetLangName} explanation (e.g., "中文译名（原文）— 简短说明").`;
}

export function buildTranslatePrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
  locale?: AppLocale;
  direction?: TranslationDirection;
}) {
  const direction: TranslationDirection =
    params.direction || (params.locale === 'ja' ? 'en_to_ja' : params.locale === 'ko' ? 'en_to_ko' : 'en_to_zh');
  const activeGlossary = params.glossary.filter((g) => g.enabled);
  const hasProtectedTerms = activeGlossary.length > 0;
  const targetLangName = getTranslationTargetLanguageName(direction);
  const targetInstruction = getTranslationTargetInstruction(direction, hasProtectedTerms);
  const protectedLine = hasProtectedTerms
    ? `\nProtected Terms (preserve verbatim): ${formatGlossary(activeGlossary)}`
    : '';
  const system = `You are a professional multilingual translator.
User Profile: ${params.roleProfile}
Preserve any privacy placeholders like [EMAIL_1], [IP_1], [SECRET_1] verbatim.
${protectedLine}

${targetInstruction}
${buildProperNounTranslationRule(targetLangName)}

Return ONLY valid JSON (no markdown fences):
{
  "detectedDirection": "${direction}",
  "translatedText": "full translated text preserving paragraph breaks"
}`;

  return { system, user: params.text };
}

export function buildTranslateStreamPrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
  direction?: TranslationDirection;
}) {
  const direction = params.direction || 'en_to_zh';
  const activeGlossary = params.glossary.filter((g) => g.enabled);
  const hasProtectedTerms = activeGlossary.length > 0;
  const targetLangName = getTranslationTargetLanguageName(direction);
  const targetInstruction = getTranslationTargetInstruction(direction, hasProtectedTerms);
  const protectedLine = hasProtectedTerms
    ? `\nProtected Terms (preserve verbatim): ${formatGlossary(activeGlossary)}`
    : '';

  const system = `You are a professional multilingual translator. Output ONLY the translated result directly (no labels, no markdown fences), preserving paragraph breaks and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]).
User Profile: ${params.roleProfile}
${protectedLine}

${buildProperNounTranslationRule(targetLangName)}`;

  const user = `${targetInstruction}\n\n${params.text}`;
  return { system, user };
}

export function buildReviewPrompts(params: {
  records: PolishRecord[];
  roleProfile: string;
  locale?: AppLocale;
}) {
  const lang = getOutputLanguageSpec(params.locale);
  const compactRecords = params.records.slice(0, 60).map((r, i) => ({
    n: i + 1,
    app: r.sourceApp,
    tone: r.adoptedTone,
    tags: r.issueTags,
    original: r.originalText,
    adopted: r.adoptedText,
  }));

  const system = `You are a senior communication coach reviewing a professional's real workplace writing history.
User Profile: ${params.roleProfile}

CRITICAL OUTPUT LANGUAGE RULE:
- Write EVERY analytical field strictly in ${lang.name}: every topIssues[].title, topIssues[].diagnosis, phrasebook[].scenario, phrasebook[].tip, and nextFocus[] item MUST be in ${lang.name}.
- Even if the user's writing history or quoted drafts contain Chinese or other languages, NEVER fall back to Chinese (or any other language) unless ${lang.name} is Simplified Chinese.
- Keep quoted examples (examples[].original / examples[].revised) and reusable workplace expressions (phrasebook[].expression) in their natural target writing language.

Analyze the provided original-vs-adopted records and generate an actionable, encouraging review report written in ${lang.name}:
- Identify Top 3-5 recurring writing habits/issues with real examples quoted directly from the records.
- Distill a practical Phrasebook (5-8 reusable workplace expressions grouped by scenario).
- Give 2-3 concrete, specific habits to practice next week.

Return ONLY valid JSON (no markdown fences):
{
  "topIssues": [
    {
      "title": "issue title in ${lang.name}",
      "count": 3,
      "diagnosis": "root cause and actionable rule strictly in ${lang.name}",
      "examples": [{ "original": "...", "revised": "..." }]
    }
  ],
  "phrasebook": [
    { "scenario": "scenario label strictly in ${lang.name}", "expression": "...", "tip": "brief usage note strictly in ${lang.name}" }
  ],
  "nextFocus": ["concrete practice goal 1 strictly in ${lang.name}", "concrete practice goal 2 strictly in ${lang.name}"]
}`;

  return {
    system,
    user: `Required report language: ${lang.name} (ALL titles, diagnosis, phrasebook scenario labels, tips, and nextFocus suggestions MUST be in ${lang.name}).\n\nWriting History (${compactRecords.length} records):\n${JSON.stringify(compactRecords, null, 2)}`,
  };
}
