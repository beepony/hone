import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SAMPLE_POLISH_INPUT, formatPrimaryShortcut } from '../../constants/presets';
import {
  getDirectionLabel,
  getLocalizedSampleExplanations,
  getLocalizedSamplePolish,
  getQuickReplyPresets,
} from '../../i18n';
import { useI18n } from '../../i18n/I18nProvider';
import { honeBridge } from '../../services/bridge';
import type {
  ExplanationResult,
  PolishRecord,
  PolishResult,
  PopoverMode,
  PopoverWorkspaceSnapshot,
  QuickReplyResult,
  SummarizeResult,
  ToneKey,
  TranslateResult,
  TranslationDirection,
} from '../../types';
import { hasMeaningfulPopoverSnapshot } from '../../utils/popoverSnapshot';

export interface HonePanelProps {
  variant: 'popover' | 'playground';
  isActive?: boolean;
  initialText?: string;
  initialSourceApp?: string;
  initialMode?: PopoverMode;
  onRecordSaved?: () => void;
  onOpenSettings?: () => void;
  savedExpressionKeys?: Set<string>;
  onSaveExpression?: (item: { expression: string; tip: string; scenario?: string }) => void;
}

interface SavedRecordMeta {
  id: string;
  hasExplanation: boolean;
}

export const TONE_ORDER: ToneKey[] = ['natural', 'polite', 'formal', 'concise'];

export function useHonePanel({
  variant,
  isActive = true,
  initialText = '',
  initialSourceApp = 'Notes',
  initialMode = 'polish',
  onRecordSaved,
}: HonePanelProps) {
  const { locale, t } = useI18n();
  const [mode, setMode] = useState<PopoverMode>(initialMode);
  const [popoverStage, setPopoverStage] = useState<'capsule' | 'expanded'>(
    variant === 'popover' ? 'capsule' : 'expanded'
  );
  const useStaticSample = variant === 'playground' && !initialText;
  const showingStaticSampleRef = useRef<boolean>(useStaticSample);
  const [inputText, setInputText] = useState<string>(
    useStaticSample ? SAMPLE_POLISH_INPUT : initialText
  );
  const [sourceApp, setSourceApp] = useState<string>(initialSourceApp);
  const [showDiff, setShowDiff] = useState<boolean>(true);
  const [skipHistory, setSkipHistory] = useState<boolean>(false);

  const [polishLoading, setPolishLoading] = useState(false);
  const [loadingTone, setLoadingTone] = useState<ToneKey | null>(null);
  const [polishResult, setPolishResult] = useState<PolishResult | null>(() =>
    useStaticSample ? getLocalizedSamplePolish(locale) : null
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
    () => (useStaticSample ? { ...getLocalizedSampleExplanations(locale) } : {})
  );

  useEffect(() => {
    if (!showingStaticSampleRef.current) return;
    setPolishResult(getLocalizedSamplePolish(locale));
    setExplanationMap({ ...getLocalizedSampleExplanations(locale) });
  }, [locale]);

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
    detectedDirection?: TranslationDirection;
    translatedText: string;
  } | null>(null);

  const [copiedMode, setCopiedMode] = useState<PopoverMode | null>(null);
  const [savedRecords, setSavedRecords] = useState<Record<string, SavedRecordMeta>>({});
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
  const lastSnapshotTimestampRef = useRef<number>(0);
  const lastAppliedSnapshotAtRef = useRef<number>(0);
  const clearUndoTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const replyIntentRef = useRef<HTMLInputElement | null>(null);
  const activeRequestIdsRef = useRef<Record<PopoverMode, string>>({
    polish: '',
    reply: '',
    summarize: '',
    translate: '',
  });

  const cancelRequest = (targetMode: PopoverMode) => {
    const requestId = activeRequestIdsRef.current[targetMode];
    if (!requestId) return;
    activeRequestIdsRef.current[targetMode] = '';
    void honeBridge.cancelRequest(requestId);
  };

  const discardPendingRequests = () => {
    for (const targetMode of ['polish', 'reply', 'summarize', 'translate'] as const) {
      cancelRequest(targetMode);
    }
    setPolishLoading(false);
    setLoadingTone(null);
    setPolishStreamText('');
    setReplyLoading(false);
    setReplyLoadingTone(null);
    setReplyStreamText('');
    setSummarizeLoading(false);
    setSummarizeStream(null);
    setTranslateLoading(false);
    setTranslateStream(null);
  };

  const nextRequestId = (targetMode: PopoverMode) => {
    cancelRequest(targetMode);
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

  const formatSummarizeText = useCallback(
    (res: SummarizeResult) => {
      return `${t('panel.summarizeCopyTldr')}\n${res.tldr}\n\n${t('panel.summarizeCopyPoints')}\n${res.keyPoints
        .map((p) => `- ${p}`)
        .join('\n')}\n\n${t('panel.summarizeCopyActions')}\n${res.actionItems
        .map((a) => `- ${a}`)
        .join('\n')}`;
    },
    [t]
  );

  const quickReplyPresets = useMemo(() => getQuickReplyPresets(locale), [locale]);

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

  const currentSavedRecord = currentRecordSignature
    ? savedRecords[currentRecordSignature]
    : undefined;
  const currentExplanation =
    mode === 'polish' && selectedVariant
      ? explanationMap[selectedVariant.tone]
      : undefined;
  const canUpdateWithExplanation = Boolean(
    currentSavedRecord && !currentSavedRecord.hasExplanation && currentExplanation
  );
  const isCurrentSaved = Boolean(currentSavedRecord && !canUpdateWithExplanation);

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
      showingStaticSampleRef.current = false;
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
          activeRequestIdsRef.current.polish = '';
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
          activeRequestIdsRef.current.reply = '';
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
        activeRequestIdsRef.current.summarize = '';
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
        activeRequestIdsRef.current.translate = '';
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
      discardPendingRequests();
      setErrorMsg(null);
      setInputText(payload.text);
      setSourceApp(payload.sourceApp || 'Workplace App');
      setCaptureError(payload.text.trim() ? null : payload.captureError || null);
      const nextStage = payload.stage || (payload.mode === 'polish' ? 'capsule' : 'expanded');
      setPopoverStage(nextStage);
      setMode(payload.mode);
      showingStaticSampleRef.current = false;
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

  const buildPopoverSnapshot = useCallback((): PopoverWorkspaceSnapshot => {
    const nextCapturedAt = Math.max(Date.now(), lastSnapshotTimestampRef.current + 1);
    lastSnapshotTimestampRef.current = nextCapturedAt;
    return {
      mode,
      inputText,
      sourceApp,
      polishResult,
      polishedSourceText,
      selectedTone,
      replyIntent,
      replyResult,
      selectedReplyTone,
      explanationMap,
      summarizeResult,
      translateResult,
      capturedAt: nextCapturedAt,
    };
  }, [
    explanationMap,
    inputText,
    mode,
    polishResult,
    polishedSourceText,
    replyIntent,
    replyResult,
    selectedReplyTone,
    selectedTone,
    sourceApp,
    summarizeResult,
    translateResult,
  ]);

  const syncPopoverStateToMain = useCallback(async () => {
    if (variant !== 'popover') return;
    const snapshot = buildPopoverSnapshot();
    if (!hasMeaningfulPopoverSnapshot(snapshot)) return;
    await honeBridge.syncPopoverSnapshot(snapshot);
  }, [buildPopoverSnapshot, variant]);

  const dismissPopover = useCallback(async () => {
    await syncPopoverStateToMain();
    await honeBridge.hidePopover();
  }, [syncPopoverStateToMain]);

  useEffect(() => {
    if (variant !== 'popover') return;
    const snapshot = buildPopoverSnapshot();
    if (!hasMeaningfulPopoverSnapshot(snapshot)) return;
    void honeBridge.syncPopoverSnapshot(snapshot);
  }, [buildPopoverSnapshot, variant]);

  const applyPopoverSnapshot = useCallback((snapshot: PopoverWorkspaceSnapshot) => {
    if (!hasMeaningfulPopoverSnapshot(snapshot)) return;
    if (snapshot.capturedAt <= lastAppliedSnapshotAtRef.current) return;
    lastAppliedSnapshotAtRef.current = snapshot.capturedAt;
    showingStaticSampleRef.current = false;
    setMode(snapshot.mode);
    setInputText(snapshot.inputText);
    setSourceApp(snapshot.sourceApp || 'Workplace App');
    setPolishResult(snapshot.polishResult);
    setPolishedSourceText(snapshot.polishedSourceText);
    setSelectedTone(snapshot.selectedTone);
    setReplyIntent(snapshot.replyIntent);
    setReplyResult(snapshot.replyResult);
    setSelectedReplyTone(snapshot.selectedReplyTone);
    setExplanationMap(snapshot.explanationMap || {});
    setSummarizeResult(snapshot.summarizeResult);
    setTranslateResult(snapshot.translateResult);
    setExplainOpen(false);
    setErrorMsg(null);
    setClearedDraft(null);
    setCaptureError(null);
    discardPendingRequests();

    const trimmedInput = snapshot.inputText.trim();
    const polishedSource = snapshot.polishedSourceText || trimmedInput;
    activePolishTextRef.current = polishedSource;
    lastPolishedTextRef.current = snapshot.polishResult ? polishedSource : '';
    lastReplyKeyRef.current = snapshot.replyResult
      ? `${trimmedInput}|||${snapshot.replyIntent.trim()}`
      : '';
    lastSummarizedTextRef.current = snapshot.summarizeResult ? trimmedInput : '';
    lastTranslatedTextRef.current = snapshot.translateResult ? trimmedInput : '';
  }, []);

  useEffect(() => {
    if (variant !== 'playground') return;
    let cancelled = false;
    void honeBridge.getPopoverSnapshot().then((snapshot) => {
      if (!cancelled && snapshot) {
        applyPopoverSnapshot(snapshot);
      }
    });
    const unsubscribe = honeBridge.onPopoverSnapshot((snapshot) => {
      applyPopoverSnapshot(snapshot);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [applyPopoverSnapshot, variant]);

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
        if (lastPolishedTextRef.current !== originalForExplain) return;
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
    const existingSaved = currentRecordSignature
      ? savedRecords[currentRecordSignature]
      : undefined;
    const existingExplanation = explanationMap[selectedVariant.tone];
    const isUpdatingWithExplanation = Boolean(
      existingSaved && !existingSaved.hasExplanation && existingExplanation
    );
    if (existingSaved && !isUpdatingWithExplanation) return;
    const record: PolishRecord = {
      id: existingSaved?.id || `rec-${Date.now()}`,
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
      setSavedRecords((prev) => ({
        ...prev,
        [currentRecordSignature]: {
          id: record.id,
          hasExplanation: Boolean(record.explanation),
        },
      }));
    }
    onRecordSaved?.();
  }, [
    skipHistory,
    selectedVariant,
    polishResult,
    currentRecordSignature,
    savedRecords,
    explanationMap,
    sourceApp,
    polishedSourceText,
    onRecordSaved,
  ]);

  const handleSaveToCorpus = useCallback(async () => {
    const trimmed = inputText.trim();
    const existingSaved = currentRecordSignature
      ? savedRecords[currentRecordSignature]
      : undefined;
    const explanationForSelected =
      mode === 'polish' && selectedVariant
        ? explanationMap[selectedVariant.tone]
        : undefined;
    const isUpdatingWithExplanation = Boolean(
      existingSaved && !existingSaved.hasExplanation && explanationForSelected
    );
    if (existingSaved && !isUpdatingWithExplanation) {
      showToast(t('panel.toast.alreadySaved'));
      return;
    }

    let record: PolishRecord | null = null;
    if (mode === 'polish' && selectedVariant && polishResult) {
      const polishOriginal = polishedSourceText || lastPolishedTextRef.current;
      if (!polishOriginal) return;
      record = {
        id: existingSaved?.id || `rec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        sourceApp,
        recordType: 'polish',
        originalText: polishOriginal,
        adoptedText: selectedVariant.text,
        adoptedTone: selectedVariant.tone,
        oneLineTip: selectedVariant.tipZh,
        explanation: explanationForSelected,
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
          ? `${t('panel.replyIntentPrefix')}${replyIntent.trim()}\n---\n${trimmed}`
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
        oneLineTip: getDirectionLabel(locale, translateResult.detectedDirection, true),
        issueTags: [],
        modelUsed: translateResult.modelUsed,
        isStarred: false,
      };
    }

    if (!record) return;
    await honeBridge.saveRecord(record);
    if (currentRecordSignature) {
      setSavedRecords((prev) => ({
        ...prev,
        [currentRecordSignature]: {
          id: record.id,
          hasExplanation: Boolean(record.explanation),
        },
      }));
    }
    onRecordSaved?.();
    showToast(
      isUpdatingWithExplanation
        ? t('panel.toast.updatedWithExplain')
        : t('panel.toast.saved')
    );
  }, [
    inputText,
    currentRecordSignature,
    savedRecords,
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
    locale,
    t,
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
        await syncPopoverStateToMain();
        const res = await honeBridge.replaceText(selectedVariant.text);
        if (res.fallbackCopied) {
          showToast(t('panel.toast.replaceFallback', { shortcut: formatPrimaryShortcut('V') }));
        }
      } else {
        await honeBridge.copyText(selectedVariant.text);
        showToast(t('panel.toast.copiedPolishAndSaved'));
      }
    } else if (mode === 'reply' && selectedReplyVariant) {
      if (variant === 'popover') {
        await syncPopoverStateToMain();
        const res = await honeBridge.replaceText(selectedReplyVariant.text);
        if (res.fallbackCopied) {
          showToast(t('panel.toast.replyFallback', { shortcut: formatPrimaryShortcut('V') }));
        }
      } else {
        await honeBridge.copyText(selectedReplyVariant.text);
        showToast(t('panel.toast.copiedReply'));
      }
    }
  }, [
    mode,
    persistAdoptedRecord,
    selectedReplyVariant,
    selectedVariant,
    showToast,
    syncPopoverStateToMain,
    t,
    variant,
  ]);

  const handleCopyOnly = useCallback(async () => {
    if (mode === 'polish' && selectedVariant) {
      await persistAdoptedRecord();
      await honeBridge.copyText(selectedVariant.text);
      flashCopied('polish');
      showToast(t('panel.toast.copiedPolish'));
    } else if (mode === 'reply' && selectedReplyVariant) {
      await honeBridge.copyText(selectedReplyVariant.text);
      flashCopied('reply');
      showToast(t('panel.toast.copiedReply'));
    } else if (mode === 'summarize' && summarizeResult) {
      const text = formatSummarizeText(summarizeResult);
      await honeBridge.copyText(text);
      flashCopied('summarize');
      showToast(t('panel.toast.copiedSummarize'));
    } else if (mode === 'translate' && translateResult) {
      await honeBridge.copyText(translateResult.translatedText);
      flashCopied('translate');
      showToast(t('panel.toast.copiedTranslate'));
    }
  }, [
    flashCopied,
    formatSummarizeText,
    mode,
    persistAdoptedRecord,
    selectedReplyVariant,
    selectedVariant,
    showToast,
    summarizeResult,
    t,
    translateResult,
  ]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isTyping = activeTag === 'textarea' || activeTag === 'input';

      if (e.key === 'Escape' && variant === 'popover') {
        e.preventDefault();
        void dismissPopover();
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
  }, [
    dismissPopover,
    handleReplace,
    handleSelectReplyTone,
    handleSelectTone,
    isActive,
    mode,
    polishResult,
    replyResult,
    variant,
  ]);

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
      setToast(t('panel.clipboardEmpty'));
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

  const tweakPolish = (instruction: string) => {
    if (!polishedSourceText) return;
    void executePolish(polishedSourceText, sourceApp, instruction, selectedTone, true);
  };

  const generateReply = (intent = replyIntent) => {
    if (intent !== replyIntent) setReplyIntent(intent);
    void executeQuickReply(inputText, intent, sourceApp, undefined, selectedReplyTone, false);
  };

  const tweakReply = (instruction: string) => {
    void executeQuickReply(inputText, replyIntent, sourceApp, instruction, selectedReplyTone, true);
  };

  const translateCurrentDraft = () => {
    setMode('translate');
    setErrorMsg(null);
    const trimmed = inputText.trim();
    if (trimmed && (!translateResult || lastTranslatedTextRef.current !== trimmed)) {
      void executeTranslate(inputText);
    }
  };

  const isLoading = polishLoading || replyLoading || summarizeLoading || translateLoading;
  const activeSummarize = summarizeLoading && summarizeStream ? summarizeStream : summarizeResult;
  const activeTranslate = translateLoading && translateStream ? translateStream : translateResult;
  const isPolishUnchanged = Boolean(
    selectedVariant && polishedSourceText && selectedVariant.text.trim() === polishedSourceText
  );

  return {
    mode,
    popoverStage,
    inputText,
    setInputText,
    sourceApp,
    showDiff,
    setShowDiff,
    skipHistory,
    setSkipHistory,
    polishLoading,
    loadingTone,
    polishResult,
    polishedSourceText,
    selectedTone,
    polishStreamText,
    selectedVariant,
    replyIntent,
    setReplyIntent,
    replyLoading,
    replyLoadingTone,
    replyResult,
    selectedReplyTone,
    replyStreamText,
    selectedReplyVariant,
    quickReplyPresets,
    explainOpen,
    explainLoading,
    explanationMap,
    summarizeLoading,
    summarizeResult,
    translateLoading,
    translateResult,
    copiedMode,
    clearedDraft,
    setClearedDraft,
    captureError,
    setCaptureError,
    errorMsg,
    toast,
    isCurrentSaved,
    canUpdateWithExplanation,
    textareaRef,
    replyIntentRef,
    isLoading,
    activeSummarize,
    activeTranslate,
    isPolishUnchanged,
    handleClearInput,
    handleUndoClearInput,
    runCurrentMode,
    dismissPopover,
    handleToggleExplain,
    handleSaveToCorpus,
    handleSelectTone,
    handleSelectReplyTone,
    handleReplace,
    handleCopyOnly,
    handleSwitchMode,
    handleCapsuleSelectTone,
    handleCapsuleSelectMode,
    handlePasteFromClipboard,
    tweakPolish,
    generateReply,
    tweakReply,
    translateCurrentDraft,
  };
}

export type HonePanelController = ReturnType<typeof useHonePanel>;
