import type { GlossaryTerm, PolishRecord, ToneKey } from '../src/types';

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
  if (raw.includes('委婉') || raw.includes('柔和')) {
    return `${raw} — Upgrade to Level 3 Deep Politeness (empathy + cushioning + proactive reassurance): open with a warm brief check-in or advance notice (e.g., "I hope you're all having a good day. Just wanted to let you know in advance..." / "打扰一下，提前跟大家同步一下…"), include a light preventative apology or consideration for potential inconvenience (e.g., "sorry for any inconvenience this might cause" / "sorry to bother you" / "如有不便请多包涵"), use high-consideration phrasing ("whenever it's convenient for you", "would it be possible to..."), and close with warm reassurance ("please don't hesitate to drop me a message anytime, and I'll gladly jump in" / "有需要随时留言，我一定第一时间协助").`;
  }
  if (raw.includes('更短') || raw.includes('精简')) {
    return `${raw} — Compress further by ~30% while keeping the current tone and core meaning: trim filler words, merge overlapping clauses, and use crisp verbs.`;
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
}) {
  const targetTone: ToneKey = params.tone || 'natural';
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
    "tipZh": "一句话简短中文批注(<=28字)，指出最核心的改动原因"
  },
  "issueTags": ["chinglish" | "chinglish_politeness" | "collocation" | "grammar_tense" | "article_plural" | "sentence_structure" | "tone_harsh" | "word_choice" | "wordiness"]
}`;

  const formattedTweak = formatTweakInstruction(params.tweakInstruction);
  const user = formattedTweak
    ? `Draft:\n${params.text}\n\nAdditional preference: ${formattedTweak}`
    : `Draft:\n${params.text}`;

  return { system, user };
}

export function buildPolishStreamPrompts(params: {
  text: string;
  roleProfile: string;
  glossary: GlossaryTerm[];
  sourceApp: string;
  tone?: ToneKey;
  tweakInstruction?: string;
}) {
  const targetTone: ToneKey = params.tone || 'natural';
  const system = `You are an expert multilingual writing coach for all scenarios (casual chat, notes, social posts, articles, emails, and workplace writing).
CRITICAL: Automatically detect the language (and script) of the Draft and ALWAYS polish in THAT EXACT SAME language. NEVER translate into another language. Keep mixed-language terms natural.
Adapt to the draft's actual scenario—do NOT force workplace/corporate tone into casual or personal text.
Polish naturally like a native writer of that language:
- English: fix grammar, tense, articles, collocations, wordiness, blunt tone, and Chinglish/L1 interference.
- Chinese: refine fluency, word choice, conciseness, punctuation, and register.
- Japanese/Korean/other languages: fix grammar, particles, phrasing, and honorific/politeness level to match the requested tone.
Preserve exact meaning, protected terms, and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]) verbatim.
Follow the requested Tone and Preference rules decisively so each tone (natural, polite, formal, concise) has a distinct, unmistakable voice.
Only when Tone is "natural" and no Preference is given: if the draft is already natural, fluent, and well-written, return the original draft verbatim without unnecessary edits and set tipZh to "原文表达已经很自然清晰，无需额外修改。".

STRICT output format (no markdown fences or preamble):
1. Output ONLY the polished text in the draft's original language directly.
2. New line:
---META---
3. Next line — single JSON object:
{"tipZh":"<=28字中文核心改动原因","issueTags":["chinglish"|"chinglish_politeness"|"collocation"|"grammar_tense"|"article_plural"|"sentence_structure"|"tone_harsh"|"word_choice"|"wordiness"]}

User Background (use only if relevant): ${params.roleProfile || 'General user'}
Protected Terms: ${formatGlossary(params.glossary)}`;

  const formattedTweak = formatTweakInstruction(params.tweakInstruction);
  const user = [
    `App: ${params.sourceApp || 'General App'}`,
    `Tone: ${TONE_INSTRUCTIONS[targetTone]}`,
    formattedTweak ? `Preference: ${formattedTweak}` : '',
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
}) {
  const targetTone: ToneKey = params.tone || 'natural';
  const system = `You are a native-English workplace coach crafting a ready-to-send English reply from the user's intent (Chinese, English, or mixed).
Match the medium (conversational for chat; greeting/sign-off for email), avoid Chinglish clichés, and preserve protected terms and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]).

STRICT output format (no markdown fences or preamble):
1. Output ONLY the ready-to-send English reply directly.
2. New line:
---META---
3. Next line — single JSON object:
{"tipZh":"<=28字中文语气策略说明"}

User Profile: ${params.roleProfile}
Protected Terms: ${formatGlossary(params.glossary)}`;

  const formattedTweak = formatTweakInstruction(params.tweakInstruction);
  const user = [
    `App: ${params.sourceApp || 'Workplace App'}`,
    `Tone: ${TONE_INSTRUCTIONS[targetTone]}`,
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
}) {
  const system = `You are a patient, practical multilingual writing coach helping the user understand WHY their draft was revised so they can write more naturally in any scenario.
User Background (light context, use only when relevant): ${params.roleProfile || 'General user'}

Compare the Original Draft and the Revised Version (${params.adoptedTone} tone), which are in the same language.
Explain concretely in clear, friendly Simplified Chinese (quoting inline snippets in the draft's language) WHY the original sounds awkward or less effective and WHY the revised version reads more naturally and accurately. Include only applicable categories:
- "grammar_tense": 语法、时态、助词/介词、主谓一致、冠词、单复数或标点规则问题
- "word_choice": 用词精准度、习惯搭配、语体色彩或更地道的母语表达
- "sentence_structure": 语序、句式流畅度、冗余删减与信息重点突出
- "tone_pragmatics": 语气分寸、敬语/礼貌度、亲和力或正式度调整

Also extract 1-2 reusable expression templates in the SAME language as the draft that the user can reuse in similar contexts.

Return ONLY valid JSON (no markdown fences):
{
  "items": [
    {
      "category": "grammar_tense|word_choice|sentence_structure|tone_pragmatics",
      "originalSpan": "excerpt from original",
      "revisedSpan": "excerpt from revised",
      "whyZh": "通俗清晰的中文解释"
    }
  ],
  "reusablePatterns": [
    { "pattern": "reusable template in the draft's language", "usageZh": "适用场景说明" }
  ]
}`;

  const user = `Original Draft:\n${params.originalText}\n\nRevised Version (${params.adoptedTone}):\n${params.adoptedText}`;
  return { system, user };
}

export function buildSummarizePrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
}) {
  const system = `You are an executive assistant for an IT/Tech/Operations professional.
User Profile: ${params.roleProfile}
Protected Terms (keep in English when summarizing into Chinese): ${formatGlossary(params.glossary)}
Preserve any privacy placeholders like [EMAIL_1], [IP_1], [SECRET_1] verbatim.

Summarize the email or long text into crisp, scannable Simplified Chinese.
Return ONLY valid JSON (no markdown fences):
{
  "tldr": "1-2句话核心结论",
  "keyPoints": ["关键信息要点1", "关键信息要点2", "关键信息要点3"],
  "actionItems": ["需要关注或跟进的行动项与截止时间（如无则写：暂无需你方直接跟进的明确待办）"]
}`;

  return { system, user: params.text };
}

export function buildSummarizeStreamPrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
}) {
  const system = `Summarize the text into crisp Simplified Chinese. Keep protected English terms and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]) verbatim.
Use EXACTLY this plain-text format (no markdown fences or bold headers):
TLDR:
<1-2句核心结论>

KEY_POINTS:
- <要点>

ACTION_ITEMS:
- <待办与截止时间，无则写：暂无需你方直接跟进的明确待办>

User Profile: ${params.roleProfile}
Protected Terms: ${formatGlossary(params.glossary)}`;

  return { system, user: params.text };
}

export function buildTranslatePrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
}) {
  const system = `You are a professional bilingual IT/Tech workplace translator.
User Profile: ${params.roleProfile}
Protected Terms (keep original English terms when translating into Chinese): ${formatGlossary(params.glossary)}
Preserve any privacy placeholders like [EMAIL_1], [IP_1], [SECRET_1] verbatim.

Auto-detect the language:
- If the input is primarily English, translate into natural, fluent workplace Simplified Chinese.
- If the input is primarily Chinese, translate into natural, idiomatic workplace English.

Return ONLY valid JSON (no markdown fences):
{
  "detectedDirection": "en_to_zh" | "zh_to_en",
  "translatedText": "完整译文（保留原有段落结构）"
}`;

  return { system, user: params.text };
}

export function buildTranslateStreamPrompts(params: {
  text: string;
  glossary: GlossaryTerm[];
  roleProfile: string;
  direction?: 'en_to_zh' | 'zh_to_en';
}) {
  const targetInstruction =
    params.direction === 'zh_to_en'
      ? 'Translate into natural, idiomatic workplace English.'
      : 'Translate into natural, fluent workplace Simplified Chinese (keep protected English terms in English).';

  const system = `You are a bilingual workplace translator. Output ONLY the full translated text directly (no labels, no markdown fences), preserving paragraph breaks, protected terms, and privacy placeholders ([EMAIL_1], [IP_1], [SECRET_1]).
User Profile: ${params.roleProfile}
Protected Terms: ${formatGlossary(params.glossary)}`;

  const user = `${targetInstruction}\n\n${params.text}`;
  return { system, user };
}

export function buildReviewPrompts(params: {
  records: PolishRecord[];
  roleProfile: string;
}) {
  const compactRecords = params.records.slice(0, 60).map((r, i) => ({
    n: i + 1,
    app: r.sourceApp,
    tone: r.adoptedTone,
    tags: r.issueTags,
    original: r.originalText,
    adopted: r.adoptedText,
  }));

  const system = `You are a senior English communication coach reviewing a Chinese-speaking IT/Tech professional's real workplace writing history.
User Profile: ${params.roleProfile}

Analyze the provided original-vs-adopted records and generate an actionable, encouraging Chinese review report:
- Identify Top 3-5 recurring writing habits/issues with real examples quoted directly from the records.
- Distill a practical Phrasebook (5-8 reusable workplace expressions grouped by scenario).
- Give 2-3 concrete, specific habits to practice next week.

Return ONLY valid JSON (no markdown fences):
{
  "topIssues": [
    {
      "title": "问题标题（如：高频使用中式直译 'please help to...'）",
      "count": 3,
      "diagnosisZh": "原因剖析与改进规律",
      "examples": [{ "original": "...", "revised": "..." }]
    }
  ],
  "phrasebook": [
    { "scenario": "催办 / 确认进展", "expression": "...", "tipZh": "简短使用说明" }
  ],
  "nextFocus": ["本周可执行练习重点1", "本周可执行练习重点2"]
}`;

  return {
    system,
    user: `Writing History (${compactRecords.length} records):\n${JSON.stringify(compactRecords, null, 2)}`,
  };
}
