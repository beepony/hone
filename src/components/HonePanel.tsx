import {
  ArrowRightLeft,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Check,
  ClipboardPaste,
  Copy,
  EyeOff,
  FileText,
  Languages,
  Loader2,
  Reply,
  RotateCcw,
  SendHorizontal,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SAMPLE_POLISH_INPUT,
  SAMPLE_POLISH_RESULT,
  SAMPLE_POLISH_EXPLANATIONS,
  ISSUE_TAG_LABELS,
  QUICK_REPLY_INTENT_PRESETS,
  TONE_META,
  formatPrimaryShortcut,
} from '../constants/presets';
import { honeBridge } from '../services/bridge';
import type {
  ExplanationResult,
  PolishRecord,
  PolishResult,
  PopoverMode,
  QuickReplyResult,
  SummarizeResult,
  ToneKey,
  TranslateResult,
} from '../types';
import { DiffView } from './DiffView';
import { CapsuleBar } from './CapsuleBar';
import { ExplanationCard } from './ExplanationCard';
import { ClearInputButton } from './ClearInputButton';

interface HonePanelProps {
  variant: 'popover' | 'playground';
  isActive?: boolean;
  initialText?: string;
  initialSourceApp?: string;
  initialMode?: PopoverMode;
  onRecordSaved?: () => void;
  onOpenSettings?: () => void;
}

const TONE_ORDER: ToneKey[] = ['natural', 'polite', 'formal', 'concise'];

export function HonePanel({
  variant,
  isActive = true,
  initialText = '',
  initialSourceApp = 'Notes',
  initialMode = 'polish',
  onRecordSaved,
  onOpenSettings,
}: HonePanelProps) {
  const [mode, setMode] = useState<PopoverMode>(initialMode);
  const [popoverStage, setPopoverStage] = useState<'capsule' | 'expanded'>(
    variant === 'popover' ? 'capsule' : 'expanded'
  );
  const useStaticSample = variant === 'playground' && !initialText;
  const [inputText, setInputText] = useState<string>(
    useStaticSample ? SAMPLE_POLISH_INPUT : initialText
  );
  const [sourceApp, setSourceApp] = useState<string>(initialSourceApp);
  const [showDiff, setShowDiff] = useState<boolean>(true);
  const [skipHistory, setSkipHistory] = useState<boolean>(false);

  const [polishLoading, setPolishLoading] = useState(false);
  const [loadingTone, setLoadingTone] = useState<ToneKey | null>(null);
  const [polishResult, setPolishResult] = useState<PolishResult | null>(
    useStaticSample ? SAMPLE_POLISH_RESULT : null
  );
  const [polishedSourceText, setPolishedSourceText] = useState<string>(
    useStaticSample ? SAMPLE_POLISH_INPUT : ''
  );
  const [selectedTone, setSelectedTone] = useState<ToneKey>('natural');
  const [polishStreamText, setPolishStreamText] = useState<string>('');

  const [replyIntent, setReplyIntent] = useState<string>('');
  const [replyLoading, setReplyLoading] = useState(false);
  const [replyLoadingTone, setReplyLoadingTone] = useState<ToneKey | null>(null);
  const [replyResult, setReplyResult] = useState<QuickReplyResult | null>(null);
  const [selectedReplyTone, setSelectedReplyTone] = useState<ToneKey>('natural');
  const [replyStreamText, setReplyStreamText] = useState<string>('');

  const [explainOpen, setExplainOpen] = useState(false);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explanationMap, setExplanationMap] = useState<Partial<Record<ToneKey, ExplanationResult>>>(
    () => (useStaticSample ? { ...SAMPLE_POLISH_EXPLANATIONS } : {})
  );

  const [summarizeLoading, setSummarizeLoading] = useState(false);
  const [summarizeResult, setSummarizeResult] = useState<SummarizeResult | null>(null);
  const [summarizeStream, setSummarizeStream] = useState<{
    tldr: string;
    keyPoints: string[];
    actionItems: string[];
  } | null>(null);

  const [translateLoading, setTranslateLoading] = useState(false);
  const [translateResult, setTranslateResult] = useState<TranslateResult | null>(null);
  const [translateStream, setTranslateStream] = useState<{
    detectedDirection?: 'en_to_zh' | 'zh_to_en';
    translatedText: string;
  } | null>(null);

  const [copiedMode, setCopiedMode] = useState<PopoverMode | null>(null);
  const [savedSignatures, setSavedSignatures] = useState<Record<string, boolean>>({});
  const [clearedDraft, setClearedDraft] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<'accessibility' | 'empty' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const didInitPlaygroundRef = useRef(false);
  const activePolishTextRef = useRef<string>(useStaticSample ? SAMPLE_POLISH_INPUT : '');
  const lastPolishedTextRef = useRef<string>(useStaticSample ? SAMPLE_POLISH_INPUT : '');
  const lastReplyKeyRef = useRef<string>('');
  const lastSummarizedTextRef = useRef<string>('');
  const lastTranslatedTextRef = useRef<string>('');
  const clearUndoTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const replyIntentRef = useRef<HTMLInputElement | null>(null);
  const activeRequestIdsRef = useRef<Record<PopoverMode, string>>({
    polish: '',
    reply: '',
    summarize: '',
    translate: '',
  });

  const nextRequestId = (targetMode: PopoverMode) => {
    const id = `${targetMode}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeRequestIdsRef.current[targetMode] = id;
    return id;
  };

  useEffect(() => {
    const unsubscribe = honeBridge.onStreamChunk((chunk) => {
      if (chunk.mode === 'polish' && chunk.requestId === activeRequestIdsRef.current.polish) {
        setPolishStreamText(chunk.text);
      } else if (chunk.mode === 'reply' && chunk.requestId === activeRequestIdsRef.current.reply) {
        setReplyStreamText(chunk.text);
      } else if (
        chunk.mode === 'summarize' &&
        chunk.requestId === activeRequestIdsRef.current.summarize
      ) {
        setSummarizeStream({
          tldr: chunk.tldr,
          keyPoints: chunk.keyPoints,
          actionItems: chunk.actionItems,
        });
      } else if (
        chunk.mode === 'translate' &&
        chunk.requestId === activeRequestIdsRef.current.translate
      ) {
        setTranslateStream({
          detectedDirection: chunk.detectedDirection,
          translatedText: chunk.translatedText,
        });
      }
    });
    return unsubscribe;
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (clearUndoTimerRef.current !== null) {
        window.clearTimeout(clearUndoTimerRef.current);
      }
    };
  }, []);

  const handleClearInput = useCallback(() => {
    if (!inputText) return;
    setClearedDraft(inputText);
    setInputText('');
    if (clearUndoTimerRef.current !== null) {
      window.clearTimeout(clearUndoTimerRef.current);
    }
    clearUndoTimerRef.current = window.setTimeout(() => {
      setClearedDraft(null);
      clearUndoTimerRef.current = null;
    }, 4500);
    textareaRef.current?.focus();
  }, [inputText]);

  const handleUndoClearInput = useCallback(() => {
    if (!clearedDraft) return;
    setInputText(clearedDraft);
    setClearedDraft(null);
    if (clearUndoTimerRef.current !== null) {
      window.clearTimeout(clearUndoTimerRef.current);
      clearUndoTimerRef.current = null;
    }
    textareaRef.current?.focus();
  }, [clearedDraft]);

  const flashCopied = useCallback((targetMode: PopoverMode) => {
    setCopiedMode(targetMode);
    setTimeout(() => setCopiedMode((prev) => (prev === targetMode ? null : prev)), 1800);
  }, []);

  const selectedVariant = useMemo(() => {
    if (!polishResult) return null;
    return polishResult.variants.find((v) => v.tone === selectedTone) || null;
  }, [polishResult, selectedTone]);

  const selectedReplyVariant = useMemo(() => {
    if (!replyResult) return null;
    return replyResult.variants.find((v) => v.tone === selectedReplyTone) || null;
  }, [replyResult, selectedReplyTone]);

  const formatSummarizeText = useCallback((res: SummarizeResult) => {
    return `【核心结论】\n${res.tldr}\n\n【关键要点】\n${res.keyPoints
      .map((p) => `- ${p}`)
      .join('\n')}\n\n【行动项】\n${res.actionItems.map((a) => `- ${a}`).join('\n')}`;
  }, []);

  const currentRecordSignature = useMemo(() => {
    if (mode === 'polish' && selectedVariant && polishedSourceText) {
      return `polish|${polishedSourceText}|${selectedVariant.tone}|${selectedVariant.text}`;
    }
    const trimmed = inputText.trim();
    if (!trimmed) return '';
    if (mode === 'reply' && selectedReplyVariant) {
      return `reply|${trimmed}|${replyIntent.trim()}|${selectedReplyVariant.tone}|${selectedReplyVariant.text}`;
    }
    if (mode === 'summarize' && summarizeResult) {
      return `summarize|${trimmed}|${summarizeResult.tldr}`;
    }
    if (mode === 'translate' && translateResult) {
      return `translate|${trimmed}|${translateResult.translatedText}`;
    }
    return '';
  }, [
    inputText,
    mode,
    polishedSourceText,
    replyIntent,
    selectedReplyVariant,
    selectedVariant,
    summarizeResult,
    translateResult,
  ]);

  const isCurrentSaved = Boolean(currentRecordSignature && savedSignatures[currentRecordSignature]);

  const executePolish = useCallback(
    async (
      textToRun: string,
      appName: string,
      tweakInstruction?: string,
      preferredTone: ToneKey = 'natural',
      keepExistingVariants = false
    ) => {
      const trimmed = textToRun.trim();
      if (!trimmed) return;
      const requestId = nextRequestId('polish');
      activePolishTextRef.current = trimmed;
      setErrorMsg(null);
      setPolishLoading(true);
      setLoadingTone(preferredTone);
      setPolishStreamText('');
      setExplainOpen(false);
      if (!keepExistingVariants) {
        setExplanationMap({});
        setPolishResult(null);
        setPolishedSourceText('');
      } else {
        setExplanationMap((prev) => {
          const next = { ...prev };
          delete next[preferredTone];
          return next;
        });
      }
      setSelectedTone(preferredTone);
      try {
        const res = await honeBridge.polish({
          text: trimmed,
          sourceApp: appName,
          tone: preferredTone,
          tweakInstruction,
          requestId,
        });
        if (activeRequestIdsRef.current.polish !== requestId) return;
        setPolishResult((prev) => {
          if (!keepExistingVariants || !prev || lastPolishedTextRef.current !== trimmed) {
            return res;
          }
          const incoming = res.variants[0];
          const mergedVariants = incoming
            ? [...prev.variants.filter((v) => v.tone !== incoming.tone), incoming]
            : prev.variants;
          const mergedTags = Array.from(new Set([...prev.issueTags, ...res.issueTags]));
          return {
            ...prev,
            variants: mergedVariants,
            issueTags: mergedTags,
            modelUsed: res.modelUsed,
          };
        });
        lastPolishedTextRef.current = trimmed;
        setPolishedSourceText(trimmed);
        setSelectedTone(preferredTone);
      } catch (err) {
        if (activeRequestIdsRef.current.polish === requestId) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (activeRequestIdsRef.current.polish === requestId) {
          setPolishLoading(false);
          setLoadingTone(null);
          setPolishStreamText('');
        }
      }
    },
    []
  );

  const executeQuickReply = useCallback(
    async (
      receivedText: string,
      intentText: string,
      appName: string,
      tweakInstruction?: string,
      preferredTone?: ToneKey,
      keepExistingVariants = false
    ) => {
      const trimmedMsg = receivedText.trim();
      const trimmedIntent = intentText.trim();
      if (!trimmedMsg && !trimmedIntent) return;
      const targetTone: ToneKey =
        preferredTone ||
        ((appName || '').toLowerCase().includes('outlook') ||
        (appName || '').toLowerCase().includes('mail')
          ? 'formal'
          : 'natural');
      const requestId = nextRequestId('reply');
      const replyKey = `${trimmedMsg}|||${trimmedIntent}`;
      setErrorMsg(null);
      setReplyLoading(true);
      setReplyLoadingTone(targetTone);
      setReplyStreamText('');
      if (!keepExistingVariants) {
        setReplyResult(null);
      }
      setSelectedReplyTone(targetTone);
      try {
        const res = await honeBridge.quickReply({
          receivedMessage: trimmedMsg || '(No prior message provided)',
          replyIntent: trimmedIntent || 'Acknowledge and confirm receipt',
          sourceApp: appName,
          tone: targetTone,
          tweakInstruction,
          requestId,
        });
        if (activeRequestIdsRef.current.reply !== requestId) return;
        setReplyResult((prev) => {
          if (!keepExistingVariants || !prev || lastReplyKeyRef.current !== replyKey) {
            return res;
          }
          const incoming = res.variants[0];
          const mergedVariants = incoming
            ? [...prev.variants.filter((v) => v.tone !== incoming.tone), incoming]
            : prev.variants;
          return {
            ...prev,
            variants: mergedVariants,
            modelUsed: res.modelUsed,
          };
        });
        lastReplyKeyRef.current = replyKey;
        setSelectedReplyTone(targetTone);
      } catch (err) {
        if (activeRequestIdsRef.current.reply === requestId) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (activeRequestIdsRef.current.reply === requestId) {
          setReplyLoading(false);
          setReplyLoadingTone(null);
          setReplyStreamText('');
        }
      }
    },
    []
  );

  const executeSummarize = useCallback(async (textToRun: string) => {
    const trimmed = textToRun.trim();
    if (!trimmed) return;
    const requestId = nextRequestId('summarize');
    setErrorMsg(null);
    setSummarizeLoading(true);
    setSummarizeStream(null);
    try {
      const res = await honeBridge.summarize({ text: trimmed, requestId });
      if (activeRequestIdsRef.current.summarize !== requestId) return;
      setSummarizeResult(res);
      lastSummarizedTextRef.current = trimmed;
    } catch (err) {
      if (activeRequestIdsRef.current.summarize === requestId) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (activeRequestIdsRef.current.summarize === requestId) {
        setSummarizeLoading(false);
        setSummarizeStream(null);
      }
    }
  }, []);

  const executeTranslate = useCallback(async (textToRun: string) => {
    const trimmed = textToRun.trim();
    if (!trimmed) return;
    const requestId = nextRequestId('translate');
    setErrorMsg(null);
    setTranslateLoading(true);
    setTranslateStream(null);
    try {
      const res = await honeBridge.translate({ text: trimmed, requestId });
      if (activeRequestIdsRef.current.translate !== requestId) return;
      setTranslateResult(res);
      lastTranslatedTextRef.current = trimmed;
    } catch (err) {
      if (activeRequestIdsRef.current.translate === requestId) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (activeRequestIdsRef.current.translate === requestId) {
        setTranslateLoading(false);
        setTranslateStream(null);
      }
    }
  }, []);

  const runCurrentMode = useCallback(
    (targetMode: PopoverMode, textOverride?: string, appOverride?: string) => {
      const targetText = textOverride ?? inputText;
      const targetApp = appOverride ?? sourceApp;
      if (targetMode === 'polish') {
        if (!targetText.trim()) return;
        void executePolish(targetText, targetApp, undefined, 'natural', false);
      } else if (targetMode === 'reply') {
        if (!targetText.trim() && !replyIntent.trim()) return;
        void executeQuickReply(targetText, replyIntent, targetApp, undefined, selectedReplyTone, false);
      } else if (targetMode === 'summarize') {
        if (!targetText.trim()) return;
        void executeSummarize(targetText);
      } else {
        if (!targetText.trim()) return;
        void executeTranslate(targetText);
      }
    },
    [
      executePolish,
      executeQuickReply,
      executeSummarize,
      executeTranslate,
      inputText,
      replyIntent,
      selectedReplyTone,
      sourceApp,
    ]
  );

  useEffect(() => {
    if (
      variant === 'playground' &&
      !useStaticSample &&
      !didInitPlaygroundRef.current &&
      inputText.trim() &&
      !polishResult
    ) {
      didInitPlaygroundRef.current = true;
      void executePolish(inputText, sourceApp, undefined, 'natural', false);
    }
  }, [variant, useStaticSample]);

  useEffect(() => {
    if (variant !== 'popover') return;
    const unsubscribe = honeBridge.onCapturedText((payload) => {
      setInputText(payload.text);
      setSourceApp(payload.sourceApp || 'Workplace App');
      setCaptureError(payload.text.trim() ? null : payload.captureError || null);
      const nextStage = payload.stage || (payload.mode === 'polish' ? 'capsule' : 'expanded');
      setPopoverStage(nextStage);
      setMode(payload.mode);
      setPolishResult(null);
      setPolishedSourceText('');
      setReplyResult(null);
      setReplyIntent('');
      setSummarizeResult(null);
      setTranslateResult(null);
      activePolishTextRef.current = '';
      lastPolishedTextRef.current = '';
      lastReplyKeyRef.current = '';
      lastSummarizedTextRef.current = '';
      lastTranslatedTextRef.current = '';
      setExplainOpen(false);
      setExplanationMap({});
      if (nextStage === 'expanded' && payload.mode !== 'reply' && payload.text.trim()) {
        runCurrentMode(payload.mode, payload.text, payload.sourceApp);
      }
    });
    return unsubscribe;
  }, [variant, runCurrentMode]);

  const handleToggleExplain = useCallback(async () => {
    const originalForExplain = polishedSourceText || lastPolishedTextRef.current;
    if (!selectedVariant || !originalForExplain) return;
    const nextOpen = !explainOpen;
    setExplainOpen(nextOpen);
    if (nextOpen && !explanationMap[selectedVariant.tone]) {
      setExplainLoading(true);
      try {
        const exp = await honeBridge.explain({
          originalText: originalForExplain,
          adoptedText: selectedVariant.text,
          adoptedTone: selectedVariant.tone,
        });
        setExplanationMap((prev) => ({ ...prev, [selectedVariant.tone]: exp }));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setExplainLoading(false);
      }
    }
  }, [explainOpen, explanationMap, polishedSourceText, selectedVariant]);

  const persistAdoptedRecord = useCallback(async () => {
    const originalForRecord = polishedSourceText || lastPolishedTextRef.current;
    if (skipHistory || !selectedVariant || !polishResult || !originalForRecord) return;
    if (currentRecordSignature && savedSignatures[currentRecordSignature]) return;
    const existingExplanation = explanationMap[selectedVariant.tone];
    const record: PolishRecord = {
      id: `rec-${Date.now()}`,
      createdAt: new Date().toISOString(),
      sourceApp,
      recordType: 'polish',
      originalText: originalForRecord,
      adoptedText: selectedVariant.text,
      adoptedTone: selectedVariant.tone,
      oneLineTip: selectedVariant.tipZh,
      explanation: existingExplanation,
      issueTags: polishResult.issueTags,
      modelUsed: polishResult.modelUsed,
      isStarred: false,
    };
    await honeBridge.saveRecord(record);
    if (currentRecordSignature) {
      setSavedSignatures((prev) => ({ ...prev, [currentRecordSignature]: true }));
    }
    onRecordSaved?.();
  }, [
    skipHistory,
    selectedVariant,
    polishResult,
    currentRecordSignature,
    savedSignatures,
    explanationMap,
    sourceApp,
    polishedSourceText,
    onRecordSaved,
  ]);

  const handleSaveToCorpus = useCallback(async () => {
    const trimmed = inputText.trim();
    if (currentRecordSignature && savedSignatures[currentRecordSignature]) {
      showToast('该条内容已在语料库中');
      return;
    }

    let record: PolishRecord | null = null;
    if (mode === 'polish' && selectedVariant && polishResult) {
      const polishOriginal = polishedSourceText || lastPolishedTextRef.current;
      if (!polishOriginal) return;
      record = {
        id: `rec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        sourceApp,
        recordType: 'polish',
        originalText: polishOriginal,
        adoptedText: selectedVariant.text,
        adoptedTone: selectedVariant.tone,
        oneLineTip: selectedVariant.tipZh,
        explanation: explanationMap[selectedVariant.tone],
        issueTags: polishResult.issueTags,
        modelUsed: polishResult.modelUsed,
        isStarred: false,
      };
    } else if (mode === 'reply' && selectedReplyVariant && replyResult) {
      if (!trimmed && !replyIntent.trim()) return;
      record = {
        id: `rec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        sourceApp,
        recordType: 'reply',
        originalText: replyIntent.trim()
          ? `回复意图：${replyIntent.trim()}\n---\n${trimmed}`
          : trimmed,
        adoptedText: selectedReplyVariant.text,
        adoptedTone: selectedReplyVariant.tone,
        oneLineTip: selectedReplyVariant.tipZh,
        issueTags: [],
        modelUsed: replyResult.modelUsed,
        isStarred: false,
      };
    } else if (mode === 'summarize' && summarizeResult) {
      if (!trimmed) return;
      record = {
        id: `rec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        sourceApp,
        recordType: 'summarize',
        originalText: trimmed,
        adoptedText: formatSummarizeText(summarizeResult),
        adoptedTone: 'concise',
        oneLineTip: summarizeResult.tldr,
        issueTags: [],
        modelUsed: summarizeResult.modelUsed,
        isStarred: false,
      };
    } else if (mode === 'translate' && translateResult) {
      if (!trimmed) return;
      record = {
        id: `rec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        sourceApp,
        recordType: 'translate',
        originalText: trimmed,
        adoptedText: translateResult.translatedText,
        adoptedTone: 'natural',
        oneLineTip:
          translateResult.detectedDirection === 'en_to_zh'
            ? '英文 → 职场中文'
            : '中文 → 地道职场英文',
        issueTags: [],
        modelUsed: translateResult.modelUsed,
        isStarred: false,
      };
    }

    if (!record) return;
    await honeBridge.saveRecord(record);
    if (currentRecordSignature) {
      setSavedSignatures((prev) => ({ ...prev, [currentRecordSignature]: true }));
    }
    onRecordSaved?.();
    showToast('已加入个人语料库');
  }, [
    inputText,
    currentRecordSignature,
    savedSignatures,
    showToast,
    mode,
    selectedVariant,
    polishResult,
    polishedSourceText,
    selectedReplyVariant,
    replyResult,
    replyIntent,
    sourceApp,
    explanationMap,
    summarizeResult,
    formatSummarizeText,
    translateResult,
    onRecordSaved,
  ]);

  const handleSelectTone = useCallback(
    (tone: ToneKey) => {
      setSelectedTone(tone);
      setExplainOpen(false);
      const sourceText = polishLoading
        ? activePolishTextRef.current
        : polishedSourceText;
      if (!sourceText) return;
      const hasCached =
        lastPolishedTextRef.current === sourceText &&
        Boolean(polishResult?.variants.some((v) => v.tone === tone));
      if (!hasCached) {
        void executePolish(sourceText, sourceApp, undefined, tone, Boolean(polishResult));
      }
    },
    [executePolish, polishLoading, polishResult, polishedSourceText, sourceApp]
  );

  const handleSelectReplyTone = useCallback(
    (tone: ToneKey) => {
      setSelectedReplyTone(tone);
      const replyKey = `${inputText.trim()}|||${replyIntent.trim()}`;
      if (!inputText.trim() && !replyIntent.trim()) return;
      const hasCached =
        lastReplyKeyRef.current === replyKey &&
        Boolean(replyResult?.variants.some((v) => v.tone === tone));
      if (!hasCached) {
        void executeQuickReply(inputText, replyIntent, sourceApp, undefined, tone, true);
      }
    },
    [executeQuickReply, inputText, replyIntent, replyResult, sourceApp]
  );

  const handleReplace = useCallback(async () => {
    if (mode === 'polish' && selectedVariant) {
      await persistAdoptedRecord();
      if (variant === 'popover') {
        const res = await honeBridge.replaceText(selectedVariant.text);
        if (res.fallbackCopied) {
          showToast(`已复制到剪贴板，按 ${formatPrimaryShortcut('V')} 粘贴`);
        }
      } else {
        await honeBridge.copyText(selectedVariant.text);
        showToast('已复制润色结果，并存入历史语料库');
      }
    } else if (mode === 'reply' && selectedReplyVariant) {
      if (variant === 'popover') {
        const res = await honeBridge.replaceText(selectedReplyVariant.text);
        if (res.fallbackCopied) {
          showToast(`已复制回复，按 ${formatPrimaryShortcut('V')} 粘贴`);
        }
      } else {
        await honeBridge.copyText(selectedReplyVariant.text);
        showToast('已复制回复内容');
      }
    }
  }, [mode, persistAdoptedRecord, selectedReplyVariant, selectedVariant, showToast, variant]);

  const handleCopyOnly = useCallback(async () => {
    if (mode === 'polish' && selectedVariant) {
      await persistAdoptedRecord();
      await honeBridge.copyText(selectedVariant.text);
      flashCopied('polish');
      showToast('已复制润色结果');
    } else if (mode === 'reply' && selectedReplyVariant) {
      await honeBridge.copyText(selectedReplyVariant.text);
      flashCopied('reply');
      showToast('已复制回复内容');
    } else if (mode === 'summarize' && summarizeResult) {
      const text = formatSummarizeText(summarizeResult);
      await honeBridge.copyText(text);
      flashCopied('summarize');
      showToast('已复制结构化总结');
    } else if (mode === 'translate' && translateResult) {
      await honeBridge.copyText(translateResult.translatedText);
      flashCopied('translate');
      showToast('已复制译文');
    }
  }, [flashCopied, formatSummarizeText, mode, persistAdoptedRecord, selectedReplyVariant, selectedVariant, showToast, summarizeResult, translateResult]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isTyping = activeTag === 'textarea' || activeTag === 'input';

      if (e.key === 'Escape' && variant === 'popover') {
        e.preventDefault();
        void honeBridge.hidePopover();
        return;
      }

      if (isTyping) return;

      if (mode === 'polish' && polishResult) {
        if (['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          const tone = TONE_ORDER[Number(e.key) - 1];
          handleSelectTone(tone);
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          void handleReplace();
        }
      } else if (mode === 'reply' && replyResult) {
        if (['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          const tone = TONE_ORDER[Number(e.key) - 1];
          handleSelectReplyTone(tone);
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          void handleReplace();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReplace, handleSelectReplyTone, handleSelectTone, isActive, mode, polishResult, replyResult, variant]);

  const handleSwitchMode = (nextMode: PopoverMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    const trimmed = inputText.trim();
    if (nextMode === 'reply') {
      const recTone: ToneKey =
        sourceApp.toLowerCase().includes('outlook') || sourceApp.toLowerCase().includes('mail')
          ? 'formal'
          : 'natural';
      if (!replyResult) setSelectedReplyTone(recTone);
      window.setTimeout(() => replyIntentRef.current?.focus(), 60);
      return;
    }
    if (!trimmed) return;
    if (nextMode === 'polish' && (!polishResult || lastPolishedTextRef.current !== trimmed)) {
      void executePolish(inputText, sourceApp, undefined, 'natural', false);
    }
  };

  const handleCapsuleSelectTone = (tone: ToneKey) => {
    setMode('polish');
    setSelectedTone(tone);
    if (variant === 'popover') {
      setPopoverStage('expanded');
      void honeBridge.resizePopover(584, 556);
    }
    if (inputText.trim()) {
      void executePolish(inputText, sourceApp, undefined, tone, false);
    }
  };

  const handleCapsuleSelectMode = (nextMode: 'reply' | 'summarize' | 'translate') => {
    setMode(nextMode);
    if (variant === 'popover') {
      setPopoverStage('expanded');
      void honeBridge.resizePopover(584, 556);
    }
    if (nextMode === 'reply') {
      const recTone: ToneKey =
        sourceApp.toLowerCase().includes('outlook') || sourceApp.toLowerCase().includes('mail')
          ? 'formal'
          : 'natural';
      setSelectedReplyTone(recTone);
      window.setTimeout(() => replyIntentRef.current?.focus(), 80);
      return;
    }
    if (inputText.trim()) {
      if (nextMode === 'summarize') void executeSummarize(inputText);
      else void executeTranslate(inputText);
    }
  };

  const handlePasteFromClipboard = async () => {
    const text = (await honeBridge.readClipboard()).trim();
    if (!text) {
      setToast('剪贴板暂无文本');
      window.setTimeout(() => setToast(null), 1800);
      return;
    }
    setInputText(text);
    setCaptureError(null);
    setErrorMsg(null);
    if (mode !== 'reply') {
      runCurrentMode(mode, text, sourceApp);
    }
  };

  if (variant === 'popover' && popoverStage === 'capsule') {
    const recTone: ToneKey = sourceApp.toLowerCase().includes('outlook')
      ? 'formal'
      : 'natural';
    return (
      <div className="flex h-full w-full items-start justify-center">
        <CapsuleBar
          recommendedTone={recTone}
          onSelectTone={handleCapsuleSelectTone}
          onSelectReply={() => handleCapsuleSelectMode('reply')}
          onSelectSummarize={() => handleCapsuleSelectMode('summarize')}
          onSelectTranslate={() => handleCapsuleSelectMode('translate')}
          onClose={() => void honeBridge.hidePopover()}
          onMenuOpenChange={(open) =>
            void honeBridge.resizePopover(436, open ? 298 : 68)
          }
        />
      </div>
    );
  }

  const isLoading = polishLoading || replyLoading || summarizeLoading || translateLoading;
  const activeSummarize = summarizeLoading && summarizeStream ? summarizeStream : summarizeResult;
  const activeTranslate = translateLoading && translateStream ? translateStream : translateResult;
  const isPolishUnchanged = Boolean(
    selectedVariant &&
      polishedSourceText &&
      selectedVariant.text.trim() === polishedSourceText
  );

  return (
    <div
      className={`flex h-full flex-col ${
        variant === 'popover'
          ? 'apple-popover rounded-2xl'
          : 'bg-transparent'
      }`}
    >
      {/* Top Header */}
      <div
        className={`flex items-center justify-between ${
          variant === 'popover'
            ? 'app-drag border-b border-black/[0.06] px-4 py-3'
            : 'px-1 pb-3'
        }`}
      >
        {/* Apple Segmented Control */}
        <div
          data-testid="mode-segmented-control"
          className="app-no-drag inline-flex rounded-xl bg-black/[0.05] p-0.5"
        >
          {(
            [
              { key: 'polish', label: '润色', icon: Sparkles },
              { key: 'translate', label: '翻译', icon: Languages },
              { key: 'reply', label: '快回', icon: Reply },
              { key: 'summarize', label: '总结', icon: FileText },
            ] as const
          ).map(({ key, label, icon: Icon }) => {
            const active = mode === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSwitchMode(key)}
                className={`flex items-center gap-1.5 rounded-[10px] px-3 py-1 text-[12.5px] font-medium transition-all ${
                  active
                    ? 'bg-white text-[#1D1D1F] shadow-sm'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Utility Controls */}
        <div className="app-no-drag flex items-center gap-2">
          <span className="rounded-full bg-black/[0.045] px-2.5 py-0.5 text-[11px] font-medium text-[#6E6E73]">
            {sourceApp}
          </span>
          {mode === 'polish' && (
            <button
              type="button"
              onClick={() => setSkipHistory((v) => !v)}
              title="本次不计入个人历史语料库"
              className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition ${
                skipHistory
                  ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                  : 'text-[#86868B] hover:bg-black/[0.05] hover:text-[#1D1D1F]'
              }`}
            >
              <EyeOff className="h-3 w-3" />
              <span>{skipHistory ? '不记录' : '隐私'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              variant === 'popover'
                ? void honeBridge.openDashboard('settings')
                : onOpenSettings?.()
            }
            className="rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-black/[0.05] hover:text-[#1D1D1F]"
            title="模型与设置"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
          {variant === 'popover' && (
            <button
              type="button"
              onClick={() => void honeBridge.hidePopover()}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.045] text-[#6E6E73] transition hover:bg-black/[0.1] hover:text-[#1D1D1F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40"
              title="关闭 (Esc)"
              aria-label="关闭窗口"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        className={`flex-1 overflow-y-auto ${
          variant === 'popover'
            ? 'space-y-4 px-4 py-3.5'
            : 'flex flex-col gap-4 px-1 py-1'
        }`}
      >
        {/* Input Area */}
        <div
          data-testid="draft-input-card"
          className={`transition ${
            variant === 'popover'
              ? 'rounded-2xl border border-black/[0.065] bg-white/95 px-3.5 py-3 focus-within:border-[#0071E3]/40'
              : 'flex h-[clamp(164px,22vh,220px)] shrink-0 flex-col rounded-2xl border border-black/[0.06] bg-white/80 px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.015)] focus-within:border-black/[0.15] focus-within:bg-white'
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-wide text-[#86868B] uppercase">
              {mode === 'polish'
                ? '原文草稿'
                : mode === 'reply'
                ? '对方消息 / 语境'
                : '原文内容'}
            </span>
            <div className="flex items-center gap-1.5">
              {mode !== 'reply' && (
                <button
                  type="button"
                  disabled={isLoading || !inputText.trim()}
                  onClick={() => runCurrentMode(mode)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#1D1D1F] px-3 py-1 text-[11.5px] font-medium text-white transition hover:bg-black disabled:opacity-40"
                >
                  {isLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Wand2 className="h-3 w-3" />
                  )}
                  <span>
                    {mode === 'polish' ? '润色' : mode === 'summarize' ? '总结' : '翻译'}
                  </span>
                </button>
              )}
            </div>
          </div>
          <textarea
            id="hone-draft-input"
            name="draft"
            ref={textareaRef}
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              if (clearedDraft) setClearedDraft(null);
              if (captureError && e.target.value.trim()) setCaptureError(null);
            }}
            rows={variant === 'popover' ? 2 : 3}
            placeholder={
              mode === 'polish'
                ? '输入或粘贴需要润色的原文…'
                : mode === 'reply'
                ? '粘贴对方发来的英文邮件或消息（可留空，仅填下方回复意图）…'
                : '输入或粘贴需要总结或翻译的原文…'
            }
            className={`w-full resize-none bg-transparent leading-[1.65] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none ${
              variant === 'popover' ? 'text-[13.5px]' : 'min-h-0 flex-1 text-[15px]'
            }`}
          />
          {(inputText.length > 0 || clearedDraft) && (
            <div className="mt-1 flex items-center justify-end gap-2">
              {inputText.length > 0 ? (
                <button
                  type="button"
                  onClick={handleClearInput}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-[#71717A] transition hover:bg-black/[0.045] hover:text-[#18181B]"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>清空</span>
                </button>
              ) : (
                clearedDraft && (
                  <div className="inline-flex items-center gap-2 text-[11.5px] text-[#86868B]">
                    <span>已清空</span>
                    <button
                      type="button"
                      onClick={handleUndoClearInput}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[#0071E3] transition hover:bg-[#0071E3]/[0.08]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>撤销</span>
                    </button>
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {variant === 'popover' && captureError && !inputText.trim() && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-[12px] ${
              captureError === 'accessibility'
                ? 'border-amber-200 bg-amber-50/90 text-amber-900'
                : 'border-black/[0.06] bg-black/[0.025] text-[#52525B]'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <ShieldAlert
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  captureError === 'accessibility' ? 'text-amber-600' : 'text-[#86868B]'
                }`}
              />
              <span className="leading-relaxed">
                {captureError === 'accessibility'
                  ? '未能自动读取选中文本：macOS「辅助功能」权限未生效（更新版本后请在系统设置中先取消再重新勾选 Hone）。'
                  : '未读取到选中文本，可先复制后再粘贴，或直接在上方输入。'}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {captureError === 'accessibility' && (
                <button
                  type="button"
                  onClick={() => void honeBridge.openAccessibilitySettings()}
                  className="rounded-full bg-amber-600 px-2.5 py-1 text-[11.5px] font-medium text-white transition hover:bg-amber-700"
                >
                  打开辅助功能设置
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.04]"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>粘贴剪贴板</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700">
            请求失败：{errorMsg}
          </div>
        )}

        {/* POLISH VIEW — Apple Writing Tools Style: Tone Rail + Focused Hero Stage */}
        {mode === 'polish' && (
          <div
            className={
              variant === 'popover'
                ? 'space-y-3'
                : 'flex flex-1 flex-col gap-3'
            }
          >
            {(polishResult || polishLoading) && (
              <div
                className={
                  variant === 'popover'
                    ? 'space-y-3'
                    : 'flex flex-1 flex-col gap-3'
                }
              >
                {/* Full-width Slim 4-Tone Segmented Control — aligned with output card edges */}
                <div
                  data-testid="polish-tone-bar"
                  className="grid w-full shrink-0 grid-cols-4 gap-1 rounded-xl bg-black/[0.05] p-1"
                >
                  {TONE_ORDER.map((toneKey) => {
                    const meta = TONE_META[toneKey];
                    const active = selectedTone === toneKey;
                    const isGenerated = Boolean(
                      polishResult?.variants.some((v) => v.tone === toneKey)
                    );
                    const isRecommended = polishResult?.recommendedTone === toneKey;
                    return (
                      <button
                        key={toneKey}
                        type="button"
                        onClick={() => handleSelectTone(toneKey)}
                        className={`flex items-center justify-between rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium transition-all ${
                          active
                            ? 'bg-white text-[#18181B] shadow-sm'
                            : isGenerated
                            ? 'text-[#3F3F46] hover:bg-white/55 hover:text-[#18181B]'
                            : 'text-[#71717A] hover:bg-white/45 hover:text-[#18181B]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="font-semibold tracking-tight">{meta.label}</span>
                          <span
                            className={`text-[11.5px] font-normal ${
                              active ? 'text-[#52525B]' : 'text-[#71717A]'
                            }`}
                          >
                            {meta.zh.slice(0, 2)}
                          </span>
                          {isRecommended && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]"
                              title="当前应用推荐口吻"
                            />
                          )}
                        </span>
                        <span className="kbd-cap shrink-0">{meta.shortcut}</span>
                      </button>
                    );
                  })}
                </div>

                {polishLoading && (
                  polishStreamText ? (
                    <div
                      className={`apple-card rounded-2xl bg-white ${
                        variant === 'popover' ? 'p-4' : 'flex flex-1 flex-col p-6'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1D1D1F]">
                          <Loader2 className="h-3 w-3 animate-spin text-[#0071E3]" />
                          <span>
                            {TONE_META[loadingTone || selectedTone].label} ·{' '}
                            {TONE_META[loadingTone || selectedTone].zh}
                          </span>
                        </span>
                        <span className="text-[11px] text-[#0071E3]">流式生成中…</span>
                      </div>
                      <p
                        className={`whitespace-pre-wrap text-[#18181B] ${
                          variant === 'popover'
                            ? 'text-[14.5px] leading-[1.68] tracking-[-0.005em]'
                            : 'text-[16.5px] leading-[1.75] tracking-[-0.01em]'
                        }`}
                      >
                        {polishStreamText}
                        <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                      </p>
                    </div>
                  ) : (
                    <div
                      className={`flex items-center justify-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 py-12 text-[13px] text-[#6E6E73] ${
                        variant === 'popover' ? '' : 'flex-1'
                      }`}
                    >
                      <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                      <span>正在实时生成「{TONE_META[loadingTone || selectedTone].zh}」口吻…</span>
                    </div>
                  )
                )}

                {/* Hero Editorial Output Stage */}
                {!polishLoading && polishResult && selectedVariant && (
                  <div
                    data-testid="polish-result-stage"
                    className={
                      variant === 'popover'
                        ? 'space-y-3'
                        : 'flex flex-1 flex-col gap-3'
                    }
                  >
                    {/* Polished Text Output Card (Result + Secondary Refinement + Copy) */}
                    <div
                      className={`apple-card rounded-2xl bg-white ${
                        variant === 'popover' ? 'p-4' : 'flex flex-1 flex-col p-6'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-[#1D1D1F]">
                          {TONE_META[selectedVariant.tone].label} ·{' '}
                          {TONE_META[selectedVariant.tone].zh}
                        </span>

                        {isPolishUnchanged ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/80">
                            <Check className="h-3 w-3" />
                            <span>无需润色 · 原文已很自然</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowDiff((v) => !v)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                              showDiff
                                ? 'bg-[#0071E3]/10 text-[#0071E3]'
                                : 'bg-black/[0.04] text-[#6E6E73] hover:text-[#1D1D1F]'
                            }`}
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            <span>对比差异</span>
                          </button>
                        )}
                      </div>

                      <div className={variant === 'popover' ? 'py-1' : 'flex-1 py-1'}>
                        {showDiff && !isPolishUnchanged ? (
                          <DiffView
                            original={polishedSourceText}
                            revised={selectedVariant.text}
                            className={
                              variant === 'popover'
                                ? 'text-[14.5px] leading-[1.68] tracking-[-0.005em]'
                                : 'text-[16.5px] leading-[1.75] tracking-[-0.01em]'
                            }
                          />
                        ) : (
                          <p
                            className={`whitespace-pre-wrap text-[#18181B] ${
                              variant === 'popover'
                                ? 'text-[14.5px] leading-[1.68] tracking-[-0.005em]'
                                : 'text-[16.5px] leading-[1.75] tracking-[-0.01em]'
                            }`}
                          >
                            {selectedVariant.text}
                          </p>
                        )}
                      </div>

                      {/* Secondary Refinement & Copy Row */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.055] pt-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-0.5 text-[11px] font-medium text-[#71717A]">
                            二次微调
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (!polishedSourceText) return;
                              void executePolish(
                                polishedSourceText,
                                sourceApp,
                                '更短一点',
                                selectedTone,
                                true
                              );
                            }}
                            className="rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#52525B] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
                          >
                            更短一点
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!polishedSourceText) return;
                              void executePolish(
                                polishedSourceText,
                                sourceApp,
                                '语气再委婉柔和一点',
                                selectedTone,
                                true
                              );
                            }}
                            className="rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#52525B] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
                          >
                            更委婉一点
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleCopyOnly()}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                            copiedMode === 'polish'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                              : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
                          }`}
                        >
                          {copiedMode === 'polish' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedMode === 'polish' ? '已复制' : '复制'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Standalone Polish Analysis & Explanation Card */}
                    <div
                      className={`apple-card rounded-2xl bg-white ${
                        variant === 'popover' ? 'p-4' : 'px-5 py-4'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1D1D1F]">
                            <BookOpen className="h-3.5 w-3.5 text-[#0071E3]" />
                            <span>润色解析</span>
                          </span>
                          {polishResult.issueTags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10.5px] font-medium text-[#6E6E73]"
                            >
                              {ISSUE_TAG_LABELS[tag] || tag}
                            </span>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleToggleExplain()}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-medium transition ${
                            explainOpen
                              ? 'bg-[#1D1D1F] text-white'
                              : 'bg-[#0071E3]/10 text-[#0071E3] hover:bg-[#0071E3]/15'
                          }`}
                        >
                          <span>{explainOpen ? '收起润色分析和解释' : '润色分析和解释'}</span>
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                        <p className="text-[12.5px] leading-[1.6] text-[#52525B]">
                          {selectedVariant.tipZh}
                        </p>
                      </div>

                      {explainOpen && (
                        <ExplanationCard
                          explanation={explanationMap[selectedVariant.tone]}
                          loading={explainLoading}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* QUICK REPLY VIEW */}
        {mode === 'reply' && (
          <div
            className={
              variant === 'popover'
                ? 'space-y-3'
                : 'flex flex-1 flex-col gap-3'
            }
          >
            {/* Reply Intent Input Card */}
            <div
              className={`transition ${
                variant === 'popover'
                  ? 'rounded-2xl border border-[#0071E3]/25 bg-white/95 px-3.5 py-3 focus-within:border-[#0071E3]/50'
                  : 'rounded-2xl border border-[#0071E3]/20 bg-white/90 px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.015)] focus-within:border-[#0071E3]/45 focus-within:bg-white'
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[#0071E3] uppercase">
                  <Reply className="h-3 w-3" />
                  <span>你的回复意图</span>
                </span>
                <button
                  type="button"
                  disabled={replyLoading || (!inputText.trim() && !replyIntent.trim())}
                  onClick={() =>
                    void executeQuickReply(
                      inputText,
                      replyIntent,
                      sourceApp,
                      undefined,
                      selectedReplyTone,
                      false
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-3 py-1 text-[11.5px] font-medium text-white shadow-sm transition hover:bg-[#0062C4] disabled:opacity-40"
                >
                  {replyLoading ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <SendHorizontal className="h-3 w-3" />
                  )}
                  <span>生成回复</span>
                </button>
              </div>

              <div className="relative">
                <input
                  ref={replyIntentRef}
                  type="text"
                  value={replyIntent}
                  onChange={(e) => setReplyIntent(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
                      e.preventDefault();
                      if (!replyLoading && (inputText.trim() || replyIntent.trim())) {
                        void executeQuickReply(
                          inputText,
                          replyIntent,
                          sourceApp,
                          undefined,
                          selectedReplyTone,
                          false
                        );
                      }
                    }
                  }}
                  placeholder="用中文或关键词写下想回的意思，例如：同意方案，但希望推迟到周五上线…（回车生成）"
                  className={`w-full rounded-xl bg-[#F5F5F7]/85 py-2 pr-8 pl-3 text-[#18181B] placeholder:text-[#9CA3AF] focus:bg-white focus:ring-2 focus:ring-[#0071E3]/20 focus:outline-none ${
                    variant === 'popover' ? 'text-[13px]' : 'text-[14px]'
                  }`}
                />
                <ClearInputButton
                  visible={Boolean(replyIntent)}
                  onClick={() => {
                    setReplyIntent('');
                    replyIntentRef.current?.focus();
                  }}
                />
              </div>

              {/* Quick Intent Presets */}
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {QUICK_REPLY_INTENT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setReplyIntent(preset.intent);
                      void executeQuickReply(
                        inputText,
                        preset.intent,
                        sourceApp,
                        undefined,
                        selectedReplyTone,
                        false
                      );
                    }}
                    className="rounded-full bg-[#F5F5F7] px-2.5 py-1 text-[11.5px] font-medium text-[#52525B] transition hover:bg-[#0071E3]/10 hover:text-[#0071E3]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4-Tone Segmented Control for Quick Reply */}
            {(replyResult || replyLoading) && (
              <div className="grid w-full grid-cols-4 gap-1 rounded-xl bg-black/[0.05] p-1">
                {TONE_ORDER.map((toneKey) => {
                  const meta = TONE_META[toneKey];
                  const active = selectedReplyTone === toneKey;
                  const isGenerated = Boolean(
                    replyResult?.variants.some((v) => v.tone === toneKey)
                  );
                  const isRecommended = replyResult?.recommendedTone === toneKey;
                  return (
                    <button
                      key={toneKey}
                      type="button"
                      onClick={() => handleSelectReplyTone(toneKey)}
                      className={`flex items-center justify-between rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium transition-all ${
                        active
                          ? 'bg-white text-[#18181B] shadow-sm'
                          : isGenerated
                          ? 'text-[#3F3F46] hover:bg-white/55 hover:text-[#18181B]'
                          : 'text-[#71717A] hover:bg-white/45 hover:text-[#18181B]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span className="font-semibold tracking-tight">{meta.label}</span>
                        <span
                          className={`text-[11.5px] font-normal ${
                            active ? 'text-[#52525B]' : 'text-[#71717A]'
                          }`}
                        >
                          {meta.zh.slice(0, 2)}
                        </span>
                        {isRecommended && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]"
                            title="当前应用推荐口吻"
                          />
                        )}
                      </span>
                      <span className="kbd-cap shrink-0">{meta.shortcut}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {replyLoading && (
              replyStreamText ? (
                <div
                  className={`apple-card rounded-2xl bg-white ${
                    variant === 'popover' ? 'p-4' : 'p-6'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#1D1D1F]">
                      <Loader2 className="h-3 w-3 animate-spin text-[#0071E3]" />
                      <span>
                        {TONE_META[replyLoadingTone || selectedReplyTone].label} ·{' '}
                        {TONE_META[replyLoadingTone || selectedReplyTone].zh}
                      </span>
                    </span>
                    <span className="text-[11px] text-[#0071E3]">流式生成中…</span>
                  </div>
                  <p
                    className={`whitespace-pre-wrap text-[#18181B] ${
                      variant === 'popover'
                        ? 'text-[14.5px] leading-[1.68]'
                        : 'text-[16px] leading-[1.75]'
                    }`}
                  >
                    {replyStreamText}
                    <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 py-10 text-[13px] text-[#6E6E73]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                  <span>
                    正在结合语境生成「{TONE_META[replyLoadingTone || selectedReplyTone].zh}」回复…
                  </span>
                </div>
              )
            )}

            {!replyLoading && selectedReplyVariant && (
              <div
                className={`apple-card rounded-2xl bg-white ${
                  variant === 'popover' ? 'p-4' : 'flex flex-1 flex-col p-6'
                }`}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[#1D1D1F]">
                    {TONE_META[selectedReplyVariant.tone].label} ·{' '}
                    {TONE_META[selectedReplyVariant.tone].zh}
                  </span>
                  <span className="text-[11px] text-[#86868B]">{replyResult?.modelUsed}</span>
                </div>

                <div
                  className={`whitespace-pre-wrap py-1 text-[#18181B] ${
                    variant === 'popover'
                      ? 'text-[14.5px] leading-[1.68] tracking-[-0.005em]'
                      : 'text-[16px] leading-[1.75] tracking-[-0.01em]'
                  }`}
                >
                  {selectedReplyVariant.text}
                </div>

                {selectedReplyVariant.tipZh && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#F5F5F7]/80 px-3 py-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                    <p className="text-[12px] leading-[1.6] text-[#52525B]">
                      {selectedReplyVariant.tipZh}
                    </p>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.055] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-0.5 text-[11px] font-medium text-[#71717A]">
                      二次微调
                    </span>
                    {[
                      { label: '更短一点', instruction: '更短一点' },
                      { label: '更委婉一点', instruction: '语气再委婉柔和一点' },
                      { label: '更直接明确', instruction: '结论先行、更直接明确' },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() =>
                          void executeQuickReply(
                            inputText,
                            replyIntent,
                            sourceApp,
                            item.instruction,
                            selectedReplyTone,
                            true
                          )
                        }
                        className="rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#52525B] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyOnly()}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                      copiedMode === 'reply'
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                        : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
                    }`}
                  >
                    {copiedMode === 'reply' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedMode === 'reply' ? '已复制' : '复制'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SUMMARIZE VIEW */}
        {mode === 'summarize' && (
          <div
            className={
              variant === 'popover'
                ? 'space-y-3'
                : 'flex flex-1 flex-col gap-3'
            }
          >
            {summarizeLoading && !activeSummarize && (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-white/75 py-10 text-[13px] text-[#6E6E73]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>正在提炼长邮件结论、要点与待办事项…</span>
              </div>
            )}

            {!summarizeLoading && !activeSummarize && (
              <div
                className={`flex items-center justify-center rounded-2xl border border-dashed border-black/[0.08] bg-white/55 px-4 py-10 text-[13px] text-[#71717A] ${
                  variant === 'popover' ? '' : 'flex-1'
                }`}
              >
                <span>确认原文后，点击上方「总结」按钮提炼核心结论与行动项</span>
              </div>
            )}

            {activeSummarize && (
              <div
                className={`apple-card space-y-3 rounded-2xl bg-white p-4 ${
                  variant === 'popover' ? '' : 'flex-1'
                }`}
              >
                <div className="rounded-2xl border border-[#0071E3]/20 bg-[#0071E3]/[0.04] p-3.5">
                  <div className="mb-1 flex items-center justify-between text-[11.5px] font-semibold text-[#0071E3]">
                    <span>一句话结论（TL;DR）</span>
                    {summarizeLoading && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        流式提炼中…
                      </span>
                    )}
                  </div>
                  <p className="text-[13.5px] leading-[1.65] text-[#1D1D1F]">
                    {activeSummarize.tldr}
                    {summarizeLoading && activeSummarize.keyPoints.length === 0 && (
                      <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                    )}
                  </p>
                </div>

                {activeSummarize.keyPoints.length > 0 && (
                  <div className="rounded-2xl border border-black/[0.06] bg-white p-3.5">
                    <div className="mb-2 text-[12px] font-semibold text-[#1D1D1F]">关键信息要点</div>
                    <ul className="space-y-1.5 text-[13px] leading-[1.6] text-[#424245]">
                      {activeSummarize.keyPoints.map((pt, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeSummarize.actionItems.length > 0 && (
                  <div className="rounded-2xl border border-amber-200/70 bg-amber-50/50 p-3.5">
                    <div className="mb-2 text-[12px] font-semibold text-amber-900">
                      行动项与时间点（Action Items）
                    </div>
                    <ul className="space-y-1.5 text-[13px] leading-[1.6] text-amber-950/90">
                      {activeSummarize.actionItems.map((act, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="font-semibold text-amber-700">{i + 1}.</span>
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!summarizeLoading && summarizeResult && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-black/[0.055] pt-3">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('reply')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3]/10 px-3 py-1.5 text-[12px] font-medium text-[#0071E3] transition hover:bg-[#0071E3]/15"
                    >
                      <Reply className="h-3.5 w-3.5" />
                      <span>快捷回复</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('translate');
                        setErrorMsg(null);
                        const trimmed = inputText.trim();
                        if (trimmed && (!translateResult || lastTranslatedTextRef.current !== trimmed)) {
                          void executeTranslate(inputText);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] px-3 py-1.5 text-[12px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.09]"
                    >
                      <Languages className="h-3.5 w-3.5 text-[#0071E3]" />
                      <span>展开全文翻译</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyOnly()}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                        copiedMode === 'summarize'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                          : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
                      }`}
                    >
                      {copiedMode === 'summarize' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedMode === 'summarize' ? '已复制' : '复制'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TRANSLATE VIEW */}
        {mode === 'translate' && (
          <div
            className={
              variant === 'popover'
                ? 'space-y-3'
                : 'flex flex-1 flex-col gap-3'
            }
          >
            {translateLoading && !activeTranslate?.translatedText && (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-white/75 py-10 text-[13px] text-[#6E6E73]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>正在生成保留专业术语的流畅译文…</span>
              </div>
            )}

            {!translateLoading && !activeTranslate?.translatedText && (
              <div
                className={`flex items-center justify-center rounded-2xl border border-dashed border-black/[0.08] bg-white/55 px-4 py-10 text-[13px] text-[#71717A] ${
                  variant === 'popover' ? '' : 'flex-1'
                }`}
              >
                <span>确认原文后，点击上方「翻译」按钮生成译文</span>
              </div>
            )}

            {activeTranslate && activeTranslate.translatedText && (
              <div
                className={`apple-card rounded-2xl bg-white p-4 ${
                  variant === 'popover' ? '' : 'flex flex-1 flex-col'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-[#6E6E73]">
                    {activeTranslate.detectedDirection === 'en_to_zh'
                      ? '英文 → 职场中文（已保留专业术语）'
                      : '中文 → 地道职场英文'}
                  </span>
                  <span className="text-[11px] text-[#86868B]">
                    {translateLoading ? '流式翻译中…' : translateResult?.modelUsed}
                  </span>
                </div>
                <div
                  className={`whitespace-pre-wrap text-[13.5px] leading-[1.7] text-[#1D1D1F] ${
                    variant === 'popover' ? '' : 'flex-1'
                  }`}
                >
                  {activeTranslate.translatedText}
                  {translateLoading && (
                    <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                  )}
                </div>
                {!translateLoading && translateResult && (
                  <div className="mt-3.5 flex items-center justify-end border-t border-black/[0.055] pt-3">
                    <button
                      type="button"
                      onClick={() => void handleCopyOnly()}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                        copiedMode === 'translate'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                          : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09]'
                      }`}
                    >
                      {copiedMode === 'translate' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedMode === 'translate' ? '已复制' : '复制'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Action Bar */}
      <div
        className={`flex items-center justify-between gap-3 ${
          variant === 'popover'
            ? 'border-t border-black/[0.06] px-4 py-2.5'
            : 'px-1 pt-3'
        }`}
      >
        <div className="min-w-0 flex-1">
          {toast ? (
            <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              <Check className="h-3 w-3 shrink-0" />
              <span className="truncate">{toast}</span>
            </span>
          ) : (
            <span className="block truncate text-[11.5px] text-[#86868B]">
              {mode === 'polish'
                ? polishResult?.modelUsed || '就绪'
                : mode === 'reply'
                ? replyResult?.modelUsed || '就绪'
                : mode === 'summarize'
                ? summarizeResult?.modelUsed || '就绪'
                : translateResult?.modelUsed || '就绪'}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {((mode === 'polish' && selectedVariant) ||
            (mode === 'reply' && selectedReplyVariant) ||
            (mode === 'summarize' && summarizeResult) ||
            (mode === 'translate' && translateResult)) && (
            <button
              type="button"
              onClick={() => void handleSaveToCorpus()}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40 ${
                isCurrentSaved
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                  : variant === 'popover' && (mode === 'polish' || mode === 'reply')
                  ? 'bg-black/[0.055] text-[#1D1D1F] hover:bg-black/[0.095]'
                  : 'bg-[#18181B] text-white shadow-sm hover:bg-black'
              }`}
            >
              {isCurrentSaved ? (
                <BookmarkCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              ) : (
                <BookmarkPlus className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{isCurrentSaved ? '已入语料库' : '加入语料库'}</span>
            </button>
          )}

          {variant === 'popover' &&
            ((mode === 'polish' && selectedVariant) ||
              (mode === 'reply' && selectedReplyVariant)) && (
            <button
              type="button"
              onClick={() => void handleReplace()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#18181B] px-3.5 text-[12px] font-medium text-white shadow-sm transition hover:bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40"
            >
              <span>{mode === 'reply' ? '粘贴回复' : '替换原文'}</span>
              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] leading-none">↵</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
