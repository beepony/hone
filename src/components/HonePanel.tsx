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
  formatPrimaryShortcut,
} from '../constants/presets';
import {
  getDirectionLabel,
  getIssueTagLabel,
  getLocalizedSampleExplanations,
  getLocalizedSamplePolish,
  getQuickReplyPresets,
  getToneMeta,
} from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import { honeBridge } from '../services/bridge';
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
} from '../types';
import { hasMeaningfulPopoverSnapshot } from '../utils/popoverSnapshot';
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
  savedExpressionKeys?: Set<string>;
  onSaveExpression?: (item: { expression: string; tip: string; scenario?: string }) => void;
}

interface SavedRecordMeta {
  id: string;
  hasExplanation: boolean;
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
  savedExpressionKeys,
  onSaveExpression,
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
          onClose={() => void dismissPopover()}
          onMenuOpenChange={(open) =>
            void honeBridge.resizePopover(484, open ? 298 : 68)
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
            ? 'app-drag border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]'
            : 'px-1 pb-3.5'
        }`}
      >
        {/* Apple Segmented Control */}
        <div
          data-testid="mode-segmented-control"
          className={`app-no-drag inline-flex bg-black/[0.05] dark:bg-white/[0.08] ${
            variant === 'popover' ? 'rounded-xl p-0.5' : 'rounded-[14px] p-1'
          }`}
        >
          {(
            [
              { key: 'polish', label: t('mode.polish'), icon: Sparkles },
              { key: 'translate', label: t('mode.translate'), icon: Languages },
              { key: 'reply', label: t('mode.reply'), icon: Reply },
              { key: 'summarize', label: t('mode.summarize'), icon: FileText },
            ] as const
          ).map(({ key, label, icon: Icon }) => {
            const active = mode === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSwitchMode(key)}
                className={`flex items-center whitespace-nowrap font-medium transition-all ${
                  variant === 'popover'
                    ? 'gap-1.5 rounded-[9px] px-2.5 py-1 text-[12.5px]'
                    : 'gap-1.5 rounded-[10px] px-3.5 py-1.5 text-[13.5px]'
                } ${
                  active
                    ? 'bg-white text-[#1D1D1F] shadow-sm dark:bg-[#2C2C30] dark:text-[#F5F5F7]'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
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
          <span
            className={`rounded-full bg-black/[0.045] font-medium text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#A1A1AA] ${
              variant === 'popover' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-[12px]'
            }`}
          >
            {sourceApp}
          </span>
          {mode === 'polish' && (
            <button
              type="button"
              onClick={() => setSkipHistory((v) => !v)}
              title={t('panel.skipHistoryTitle')}
              className={`flex items-center whitespace-nowrap rounded-full font-medium transition ${
                variant === 'popover'
                  ? 'gap-1 px-2 py-1 text-[11px]'
                  : 'gap-1 px-2.5 py-1 text-[12px]'
              } ${
                skipHistory
                  ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/35'
                  : 'text-[#86868B] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span>{skipHistory ? t('panel.skipHistoryOn') : t('panel.skipHistoryOff')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="panel-settings-btn"
            onClick={() =>
              variant === 'popover'
                ? void honeBridge.openDashboard('settings')
                : onOpenSettings?.()
            }
            className={`rounded-lg text-[#6E6E73] transition hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7] ${
              variant === 'popover' ? 'p-1.5' : 'p-1.5'
            }`}
            title={t('panel.settingsTitle')}
          >
            <Settings2 className="h-4 w-4" />
          </button>
          {variant === 'popover' && (
            <button
              type="button"
              onClick={() => void dismissPopover()}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.045] text-[#6E6E73] transition hover:bg-black/[0.1] hover:text-[#1D1D1F] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40 dark:bg-white/[0.08] dark:text-[#A1A1AA] dark:hover:bg-white/[0.16] dark:hover:text-[#F5F5F7]"
              title={t('panel.closeWindowTitle')}
              aria-label={t('panel.closeWindowAria')}
            >
              <X className="h-4 w-4" />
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
              ? 'rounded-2xl border border-black/[0.065] bg-white/95 px-3.5 py-3 focus-within:border-[#0071E3]/40 dark:border-white/[0.09] dark:bg-[#1C1C1E]/95 dark:focus-within:border-[#0A84FF]/55'
              : 'flex h-[clamp(164px,22vh,220px)] shrink-0 flex-col rounded-2xl border border-black/[0.06] bg-white/80 px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.015)] focus-within:border-black/[0.15] focus-within:bg-white dark:border-white/[0.08] dark:bg-[#1C1C1E]/88 dark:focus-within:border-white/[0.18] dark:focus-within:bg-[#1E1E22]'
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between">
            <span
              className={`font-medium tracking-wide text-[#86868B] uppercase dark:text-[#A1A1AA] ${
                variant === 'popover' ? 'text-[11px]' : 'text-[12px]'
              }`}
            >
              {mode === 'polish'
                ? t('panel.draftLabel.polish')
                : mode === 'reply'
                ? t('panel.draftLabel.reply')
                : t('panel.draftLabel.default')}
            </span>
            <div className="flex items-center gap-1.5">
              {mode !== 'reply' && (
                <button
                  type="button"
                  disabled={isLoading || !inputText.trim()}
                  onClick={() => runCurrentMode(mode)}
                  className={`inline-flex items-center rounded-full bg-[#1D1D1F] font-medium text-white transition hover:bg-black disabled:opacity-40 dark:bg-[#F5F5F7] dark:text-[#111113] dark:hover:bg-white ${
                    variant === 'popover'
                      ? 'gap-1 px-2.5 py-1 text-[11.5px]'
                      : 'gap-1.5 px-3.5 py-1 text-[12.5px]'
                  }`}
                >
                  {isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {mode === 'polish'
                      ? t('mode.polish')
                      : mode === 'summarize'
                      ? t('mode.summarize')
                      : t('mode.translate')}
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
                ? t('panel.placeholder.polish')
                : mode === 'reply'
                ? t('panel.placeholder.reply')
                : t('panel.placeholder.default')
            }
            className={`w-full resize-none bg-transparent text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none dark:text-[#F5F5F7] dark:placeholder:text-[#71717A] ${
              variant === 'popover'
                ? 'text-[13.5px] leading-[1.6]'
                : 'min-h-0 flex-1 text-[15px] leading-[1.65]'
            }`}
          />
          {(inputText.length > 0 || clearedDraft) && (
            <div className="mt-1 flex items-center justify-end gap-2">
              {inputText.length > 0 ? (
                <button
                  type="button"
                  onClick={handleClearInput}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[#71717A] transition hover:bg-black/[0.045] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7] ${
                    variant === 'popover' ? 'text-[11px]' : 'text-[12px]'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('panel.clear')}</span>
                </button>
              ) : (
                clearedDraft && (
                  <div
                    className={`inline-flex items-center gap-2 text-[#86868B] dark:text-[#A1A1AA] ${
                      variant === 'popover' ? 'text-[11px]' : 'text-[12px]'
                    }`}
                  >
                    <span>{t('panel.cleared')}</span>
                    <button
                      type="button"
                      onClick={handleUndoClearInput}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[#0071E3] transition hover:bg-[#0071E3]/[0.08] dark:text-[#3898FF] dark:hover:bg-[#0A84FF]/15"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t('panel.undo')}</span>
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
                ? 'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200'
                : 'border-black/[0.06] bg-black/[0.025] text-[#52525B] dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#D4D4D8]'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <ShieldAlert
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  captureError === 'accessibility'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-[#86868B] dark:text-[#A1A1AA]'
                }`}
              />
              <span className="leading-relaxed">
                {captureError === 'accessibility'
                  ? t('panel.captureErr.accessibility')
                  : t('panel.captureErr.empty')}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {captureError === 'accessibility' && (
                <button
                  type="button"
                  onClick={() => void honeBridge.openAccessibilitySettings()}
                  className="rounded-full bg-amber-600 px-2.5 py-1 text-[11.5px] font-medium text-white transition hover:bg-amber-700"
                >
                  {t('panel.openAccessibility')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePasteFromClipboard()}
                className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#2C2C30] dark:text-[#F5F5F7] dark:hover:bg-[#3A3A40]"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>{t('panel.pasteClipboard')}</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300">
            {t('panel.requestFailed', { error: errorMsg })}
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
                  className={`grid w-full shrink-0 grid-cols-4 gap-1 bg-black/[0.05] p-1 dark:bg-white/[0.08] ${
                    variant === 'popover' ? 'rounded-xl' : 'rounded-[14px]'
                  }`}
                >
                  {TONE_ORDER.map((toneKey) => {
                    const meta = getToneMeta(locale, toneKey);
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
                        className={`flex items-center justify-between font-medium transition-all ${
                          variant === 'popover'
                            ? 'rounded-[9px] px-2.5 py-1.5 text-[12.5px]'
                            : 'rounded-[10px] px-3.5 py-2 text-[13px]'
                        } ${
                          active
                            ? 'bg-white text-[#18181B] shadow-sm dark:bg-[#2C2C30] dark:text-[#F5F5F7]'
                            : isGenerated
                            ? 'text-[#3F3F46] hover:bg-white/55 hover:text-[#18181B] dark:text-[#D4D4D8] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]'
                            : 'text-[#71717A] hover:bg-white/45 hover:text-[#18181B] dark:text-[#8E8E93] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="font-semibold tracking-tight">{meta.label}</span>
                          {meta.showSubLabel && (
                            <span
                              className={`font-normal ${
                                variant === 'popover' ? 'text-[11px]' : 'text-[11.5px]'
                              } ${
                                active
                                  ? 'text-[#52525B] dark:text-[#D4D4D8]'
                                  : 'text-[#71717A] dark:text-[#8E8E93]'
                              }`}
                            >
                              {meta.shortLabel}
                            </span>
                          )}
                          {isRecommended && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]"
                              title={t('panel.recommendedToneTitle')}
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
                      className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
                        variant === 'popover' ? 'p-4' : 'flex flex-1 flex-col p-6'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] ${
                            variant === 'popover' ? 'text-[12px]' : 'text-[13px]'
                          }`}
                        >
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0071E3]" />
                          <span>
                            {getToneMeta(locale, loadingTone || selectedTone).heading}
                          </span>
                        </span>
                        <span className="text-[11.5px] text-[#0071E3] dark:text-[#3898FF]">
                          {t('panel.streaming')}
                        </span>
                      </div>
                      <p
                        className={`whitespace-pre-wrap text-[#18181B] dark:text-[#F5F5F7] ${
                          variant === 'popover'
                            ? 'text-[14.5px] leading-[1.65] tracking-[-0.005em]'
                            : 'text-[16px] leading-[1.72] tracking-[-0.01em]'
                        }`}
                      >
                        {polishStreamText}
                        <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                      </p>
                    </div>
                  ) : (
                    <div
                      className={`flex items-center justify-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 py-12 text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#1C1C1E]/90 dark:text-[#A1A1AA] ${
                        variant === 'popover' ? 'text-[12.5px]' : 'flex-1 text-[13.5px]'
                      }`}
                    >
                      <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                      <span>
                        {t('panel.generatingTone', {
                          tone: getToneMeta(locale, loadingTone || selectedTone).localizedLabel,
                        })}
                      </span>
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
                      className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
                        variant === 'popover' ? 'p-4' : 'flex flex-1 flex-col p-6'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] ${
                            variant === 'popover' ? 'text-[12px]' : 'text-[13px]'
                          }`}
                        >
                          {getToneMeta(locale, selectedVariant.tone).heading}
                        </span>

                        {isPolishUnchanged ? (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full bg-emerald-50 font-medium text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30 ${
                              variant === 'popover'
                                ? 'px-2 py-0.5 text-[11px]'
                                : 'px-2.5 py-1 text-[12px]'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>{t('panel.unchangedBadge')}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowDiff((v) => !v)}
                            className={`inline-flex items-center gap-1.5 rounded-full font-medium transition ${
                              variant === 'popover'
                                ? 'px-2 py-0.5 text-[11px]'
                                : 'px-2.5 py-1 text-[12px]'
                            } ${
                              showDiff
                                ? 'bg-[#0071E3]/10 text-[#0071E3] dark:bg-[#0A84FF]/20 dark:text-[#3898FF]'
                                : 'bg-black/[0.04] text-[#6E6E73] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
                            }`}
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            <span>{t('panel.diffToggle')}</span>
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
                                ? 'text-[14.5px] leading-[1.65] tracking-[-0.005em]'
                                : 'text-[16px] leading-[1.72] tracking-[-0.01em]'
                            }
                          />
                        ) : (
                          <p
                            className={`whitespace-pre-wrap text-[#18181B] dark:text-[#F5F5F7] ${
                              variant === 'popover'
                                ? 'text-[14.5px] leading-[1.65] tracking-[-0.005em]'
                                : 'text-[16px] leading-[1.72] tracking-[-0.01em]'
                            }`}
                          >
                            {selectedVariant.text}
                          </p>
                        )}
                      </div>

                      {/* Secondary Refinement & Copy Row */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.055] pt-3.5 dark:border-white/[0.08]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`mr-0.5 font-medium text-[#71717A] dark:text-[#A1A1AA] ${
                              variant === 'popover' ? 'text-[11px]' : 'text-[12px]'
                            }`}
                          >
                            {t('panel.tweakLabel')}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (!polishedSourceText) return;
                              void executePolish(
                                polishedSourceText,
                                sourceApp,
                                t('panel.tweakShorterInstruction'),
                                selectedTone,
                                true
                              );
                            }}
                            className={`rounded-full bg-[#F5F5F7] text-[#52525B] transition hover:bg-black/[0.07] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-white/[0.14] dark:hover:text-[#F5F5F7] ${
                              variant === 'popover'
                                ? 'px-2.5 py-1 text-[11.5px]'
                                : 'px-3 py-1 text-[12px]'
                            }`}
                          >
                            {t('panel.tweakShorter')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!polishedSourceText) return;
                              void executePolish(
                                polishedSourceText,
                                sourceApp,
                                t('panel.tweakSofterInstruction'),
                                selectedTone,
                                true
                              );
                            }}
                            className={`rounded-full bg-[#F5F5F7] text-[#52525B] transition hover:bg-black/[0.07] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-white/[0.14] dark:hover:text-[#F5F5F7] ${
                              variant === 'popover'
                                ? 'px-2.5 py-1 text-[11.5px]'
                                : 'px-3 py-1 text-[12px]'
                            }`}
                          >
                            {t('panel.tweakSofter')}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleCopyOnly()}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium transition ${
                            variant === 'popover'
                              ? 'px-2.5 py-1 text-[11.5px]'
                              : 'px-3 py-1 text-[12.5px]'
                          } ${
                            copiedMode === 'polish'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                              : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]'
                          }`}
                        >
                          {copiedMode === 'polish' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedMode === 'polish' ? t('panel.copied') : t('panel.copy')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Standalone Polish Analysis & Explanation Card */}
                    <div
                      className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
                        variant === 'popover' ? 'p-3.5' : 'px-5 py-4'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] ${
                              variant === 'popover' ? 'text-[12px]' : 'text-[13px]'
                            }`}
                          >
                            <BookOpen className="h-3.5 w-3.5 text-[#0071E3] dark:text-[#3898FF]" />
                            <span>{t('panel.analysisTitle')}</span>
                          </span>
                          {polishResult.issueTags.map((tag) => (
                            <span
                              key={tag}
                              className={`rounded-full bg-[#F5F5F7] font-medium text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#A1A1AA] ${
                                variant === 'popover'
                                  ? 'px-2 py-0.5 text-[10.5px]'
                                  : 'px-2 py-0.5 text-[11.5px]'
                              }`}
                            >
                              {getIssueTagLabel(locale, tag)}
                            </span>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleToggleExplain()}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium transition ${
                            variant === 'popover'
                              ? 'px-2.5 py-1 text-[11.5px]'
                              : 'px-3 py-1 text-[12px]'
                          } ${
                            explainOpen
                              ? 'bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#111113]'
                              : 'bg-[#0071E3]/10 text-[#0071E3] hover:bg-[#0071E3]/15 dark:bg-[#0A84FF]/20 dark:text-[#3898FF] dark:hover:bg-[#0A84FF]/30'
                          }`}
                        >
                          <span>
                            {explainOpen ? t('panel.explainOpen') : t('panel.explainClosed')}
                          </span>
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-start gap-2">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                        <p
                          className={`leading-[1.65] text-[#52525B] dark:text-[#D4D4D8] ${
                            variant === 'popover' ? 'text-[12.5px]' : 'text-[13px]'
                          }`}
                        >
                          {selectedVariant.tipZh}
                        </p>
                      </div>

                      {explainOpen && (
                        <ExplanationCard
                          explanation={explanationMap[selectedVariant.tone]}
                          loading={explainLoading}
                          savedExpressionKeys={savedExpressionKeys}
                          onSaveExpression={
                            onSaveExpression
                              ? (item) =>
                                  onSaveExpression({
                                    ...item,
                                    scenario: sourceApp,
                                  })
                              : undefined
                          }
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
                  ? 'rounded-2xl border border-[#0071E3]/25 bg-white/95 px-3.5 py-3 focus-within:border-[#0071E3]/50 dark:border-[#0A84FF]/35 dark:bg-[#1C1C1E]/95 dark:focus-within:border-[#0A84FF]/60'
                  : 'rounded-2xl border border-[#0071E3]/20 bg-white/90 px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.015)] focus-within:border-[#0071E3]/45 focus-within:bg-white dark:border-[#0A84FF]/30 dark:bg-[#1C1C1E]/90 dark:focus-within:border-[#0A84FF]/55 dark:focus-within:bg-[#1E1E22]'
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold tracking-wide text-[#0071E3] uppercase dark:text-[#3898FF] ${
                    variant === 'popover' ? 'text-[11px]' : 'text-[12px]'
                  }`}
                >
                  <Reply className="h-3.5 w-3.5" />
                  <span>{t('panel.replyIntentLabel')}</span>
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
                  className={`inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] font-medium text-white shadow-sm transition hover:bg-[#0062C4] disabled:opacity-40 ${
                    variant === 'popover'
                      ? 'px-2.5 py-1 text-[11.5px]'
                      : 'px-3.5 py-1 text-[12.5px]'
                  }`}
                >
                  {replyLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <SendHorizontal className="h-3.5 w-3.5" />
                  )}
                  <span>{t('panel.generateReply')}</span>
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
                  placeholder={t('panel.replyIntentPlaceholder')}
                  className={`w-full rounded-xl bg-[#F5F5F7]/85 pr-8 pl-3.5 text-[#18181B] placeholder:text-[#9CA3AF] focus:bg-white focus:ring-2 focus:ring-[#0071E3]/20 focus:outline-none dark:bg-white/[0.07] dark:text-[#F5F5F7] dark:placeholder:text-[#71717A] dark:focus:bg-[#26262B] dark:focus:ring-[#0A84FF]/30 ${
                    variant === 'popover' ? 'py-1.5 text-[13px]' : 'py-2 text-[14px]'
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
                {quickReplyPresets.map((preset) => (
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
                    className={`rounded-full bg-[#F5F5F7] font-medium text-[#52525B] transition hover:bg-[#0071E3]/10 hover:text-[#0071E3] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-[#0A84FF]/20 dark:hover:text-[#3898FF] ${
                      variant === 'popover'
                        ? 'px-2.5 py-1 text-[12px]'
                        : 'px-2.5 py-1 text-[12px]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4-Tone Segmented Control for Quick Reply */}
            {(replyResult || replyLoading) && (
              <div
                className={`grid w-full grid-cols-4 gap-1 bg-black/[0.05] p-1 dark:bg-white/[0.08] ${
                  variant === 'popover' ? 'rounded-xl' : 'rounded-[14px]'
                }`}
              >
                {TONE_ORDER.map((toneKey) => {
                  const meta = getToneMeta(locale, toneKey);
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
                      className={`flex items-center justify-between font-medium transition-all ${
                        variant === 'popover'
                            ? 'rounded-[9px] px-2.5 py-1.5 text-[12.5px]'
                            : 'rounded-[10px] px-3.5 py-2 text-[13px]'
                      } ${
                        active
                          ? 'bg-white text-[#18181B] shadow-sm dark:bg-[#2C2C30] dark:text-[#F5F5F7]'
                          : isGenerated
                          ? 'text-[#3F3F46] hover:bg-white/55 hover:text-[#18181B] dark:text-[#D4D4D8] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]'
                          : 'text-[#71717A] hover:bg-white/45 hover:text-[#18181B] dark:text-[#8E8E93] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span className="font-semibold tracking-tight">{meta.label}</span>
                        {meta.showSubLabel && (
                          <span
                            className={`font-normal ${
                              variant === 'popover' ? 'text-[11px]' : 'text-[11.5px]'
                            } ${
                              active
                                ? 'text-[#52525B] dark:text-[#D4D4D8]'
                                : 'text-[#71717A] dark:text-[#8E8E93]'
                            }`}
                          >
                            {meta.shortLabel}
                          </span>
                        )}
                        {isRecommended && (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]"
                            title={t('panel.recommendedToneTitle')}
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
                  className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
                    variant === 'popover' ? 'p-4' : 'p-6'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] ${
                        variant === 'popover' ? 'text-[12px]' : 'text-[13px]'
                      }`}
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0071E3]" />
                      <span>
                        {getToneMeta(locale, replyLoadingTone || selectedReplyTone).heading}
                      </span>
                    </span>
                    <span className="text-[11.5px] text-[#0071E3] dark:text-[#3898FF]">
                      {t('panel.streaming')}
                    </span>
                  </div>
                  <p
                    className={`whitespace-pre-wrap text-[#18181B] dark:text-[#F5F5F7] ${
                      variant === 'popover'
                        ? 'text-[14.5px] leading-[1.65]'
                        : 'text-[15.5px] leading-[1.72]'
                    }`}
                  >
                    {replyStreamText}
                    <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 py-10 text-[13px] text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#1C1C1E]/90 dark:text-[#A1A1AA]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                  <span>
                    {t('panel.generatingReply', {
                      tone: getToneMeta(locale, replyLoadingTone || selectedReplyTone).localizedLabel,
                    })}
                  </span>
                </div>
              )
            )}

            {!replyLoading && selectedReplyVariant && (
              <div
                className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
                  variant === 'popover' ? 'p-4' : 'flex flex-1 flex-col p-6'
                }`}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span
                    className={`font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] ${
                      variant === 'popover' ? 'text-[12px]' : 'text-[13px]'
                    }`}
                  >
                    {getToneMeta(locale, selectedReplyVariant.tone).heading}
                  </span>
                  <span className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">
                    {replyResult?.modelUsed}
                  </span>
                </div>

                <div
                  className={`whitespace-pre-wrap py-1 text-[#18181B] dark:text-[#F5F5F7] ${
                    variant === 'popover'
                      ? 'text-[14.5px] leading-[1.65] tracking-[-0.005em]'
                      : 'text-[15.5px] leading-[1.72] tracking-[-0.01em]'
                  }`}
                >
                  {selectedReplyVariant.text}
                </div>

                {selectedReplyVariant.tipZh && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#F5F5F7]/80 px-3.5 py-2.5 dark:bg-white/[0.06]">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                    <p
                      className={`leading-[1.62] text-[#52525B] dark:text-[#D4D4D8] ${
                        variant === 'popover' ? 'text-[12px]' : 'text-[12.5px]'
                      }`}
                    >
                      {selectedReplyVariant.tipZh}
                    </p>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.055] pt-3.5 dark:border-white/[0.08]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`mr-0.5 font-medium text-[#71717A] dark:text-[#A1A1AA] ${
                        variant === 'popover' ? 'text-[11px]' : 'text-[12px]'
                      }`}
                    >
                      {t('panel.tweakLabel')}
                    </span>
                    {[
                      {
                        key: 'shorter',
                        label: t('panel.tweakShorter'),
                        instruction: t('panel.tweakShorterInstruction'),
                      },
                      {
                        key: 'softer',
                        label: t('panel.tweakSofter'),
                        instruction: t('panel.tweakSofterInstruction'),
                      },
                      {
                        key: 'direct',
                        label: t('panel.tweakDirect'),
                        instruction: t('panel.tweakDirectInstruction'),
                      },
                    ].map((item) => (
                      <button
                        key={item.key}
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
                        className={`rounded-full bg-[#F5F5F7] text-[#52525B] transition hover:bg-black/[0.07] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-white/[0.14] dark:hover:text-[#F5F5F7] ${
                          variant === 'popover'
                            ? 'px-2.5 py-1 text-[11.5px]'
                            : 'px-3 py-1 text-[12px]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyOnly()}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium transition ${
                      variant === 'popover'
                          ? 'px-2.5 py-1 text-[11.5px]'
                          : 'px-3 py-1 text-[12.5px]'
                    } ${
                      copiedMode === 'reply'
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                        : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]'
                    }`}
                  >
                    {copiedMode === 'reply' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedMode === 'reply' ? t('panel.copied') : t('panel.copy')}</span>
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
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-white/75 py-10 text-[13px] text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#1C1C1E]/90 dark:text-[#A1A1AA]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>{t('panel.summarizeLoading')}</span>
              </div>
            )}

            {!summarizeLoading && !activeSummarize && (
              <div
                className={`flex items-center justify-center rounded-2xl border border-dashed border-black/[0.08] bg-white/55 px-4 py-10 text-[#71717A] dark:border-white/[0.12] dark:bg-[#1C1C1E]/60 dark:text-[#A1A1AA] ${
                  variant === 'popover' ? 'text-[12.5px]' : 'flex-1 text-[13.5px]'
                }`}
              >
                <span>{t('panel.summarizeEmpty')}</span>
              </div>
            )}

            {activeSummarize && (
              <div
                className={`apple-card space-y-3.5 rounded-2xl bg-white dark:bg-[#1C1C1E] ${
                  variant === 'popover' ? 'p-4' : 'flex-1 p-5'
                }`}
              >
                <div className="rounded-2xl border border-[#0071E3]/20 bg-[#0071E3]/[0.04] p-4 dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/10">
                  <div className="mb-1.5 flex items-center justify-between text-[12.5px] font-semibold text-[#0071E3] dark:text-[#3898FF]">
                    <span>{t('panel.tldrTitle')}</span>
                    {summarizeLoading && (
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-medium">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {t('panel.streamingSummarize')}
                      </span>
                    )}
                  </div>
                  <p
                    className={`leading-[1.7] text-[#1D1D1F] dark:text-[#F5F5F7] ${
                      variant === 'popover' ? 'text-[13.5px]' : 'text-[14.5px]'
                    }`}
                  >
                    {activeSummarize.tldr}
                    {summarizeLoading && activeSummarize.keyPoints.length === 0 && (
                      <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                    )}
                  </p>
                </div>

                {activeSummarize.keyPoints.length > 0 && (
                  <div className="rounded-2xl border border-black/[0.06] bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.03]">
                    <div className="mb-1.5 text-[12.5px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {t('panel.keyPointsTitle')}
                    </div>
                    <ul
                      className={`space-y-2 leading-[1.68] text-[#424245] dark:text-[#D4D4D8] ${
                        variant === 'popover' ? 'text-[13px]' : 'text-[13.5px]'
                      }`}
                    >
                      {activeSummarize.keyPoints.map((pt, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeSummarize.actionItems.length > 0 && (
                  <div className="rounded-2xl border border-amber-200/70 bg-amber-50/50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
                    <div className="mb-1.5 text-[12.5px] font-semibold text-amber-900 dark:text-amber-300">
                      {t('panel.actionItemsTitle')}
                    </div>
                    <ul
                      className={`space-y-2 leading-[1.68] text-amber-950/90 dark:text-amber-100/90 ${
                        variant === 'popover' ? 'text-[13px]' : 'text-[13.5px]'
                      }`}
                    >
                      {activeSummarize.actionItems.map((act, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            {i + 1}.
                          </span>
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!summarizeLoading && summarizeResult && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-black/[0.055] pt-3.5 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('reply')}
                      className={`inline-flex items-center gap-1.5 rounded-full bg-[#0071E3]/10 font-medium text-[#0071E3] transition hover:bg-[#0071E3]/15 dark:bg-[#0A84FF]/20 dark:text-[#3898FF] dark:hover:bg-[#0A84FF]/30 ${
                        variant === 'popover'
                          ? 'px-2.5 py-1 text-[11.5px]'
                          : 'px-3 py-1 text-[12.5px]'
                      }`}
                    >
                      <Reply className="h-3.5 w-3.5" />
                      <span>{t('panel.quickReplyAction')}</span>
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
                      className={`inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] font-medium text-[#1D1D1F] transition hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] ${
                        variant === 'popover'
                          ? 'px-2.5 py-1 text-[11.5px]'
                          : 'px-3 py-1 text-[12.5px]'
                      }`}
                    >
                      <Languages className="h-3.5 w-3.5 text-[#0071E3] dark:text-[#3898FF]" />
                      <span>{t('panel.fullTranslateAction')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyOnly()}
                      className={`inline-flex items-center gap-1.5 rounded-full font-medium transition ${
                        variant === 'popover'
                          ? 'px-2.5 py-1 text-[11.5px]'
                          : 'px-3 py-1 text-[12.5px]'
                      } ${
                        copiedMode === 'summarize'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                          : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]'
                      }`}
                    >
                      {copiedMode === 'summarize' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedMode === 'summarize' ? t('panel.copied') : t('panel.copy')}</span>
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
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-white/75 py-10 text-[13px] text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#1C1C1E]/90 dark:text-[#A1A1AA]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>{t('panel.translateLoading')}</span>
              </div>
            )}

            {!translateLoading && !activeTranslate?.translatedText && (
              <div
                className={`flex items-center justify-center rounded-2xl border border-dashed border-black/[0.08] bg-white/55 px-4 py-10 text-[#71717A] dark:border-white/[0.12] dark:bg-[#1C1C1E]/60 dark:text-[#A1A1AA] ${
                  variant === 'popover' ? 'text-[12.5px]' : 'flex-1 text-[13.5px]'
                }`}
              >
                <span>{t('panel.translateEmpty')}</span>
              </div>
            )}

            {activeTranslate && activeTranslate.translatedText && (
              <div
                className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
                  variant === 'popover' ? 'p-4' : 'flex flex-1 flex-col p-6'
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <span
                    className={`font-medium text-[#6E6E73] dark:text-[#A1A1AA] ${
                      variant === 'popover' ? 'text-[11.5px]' : 'text-[12.5px]'
                    }`}
                  >
                    {getDirectionLabel(locale, activeTranslate.detectedDirection || 'auto_to_en')}
                  </span>
                  <span className="text-[11.5px] text-[#86868B] dark:text-[#A1A1AA]">
                    {translateLoading ? t('panel.streamingTranslate') : translateResult?.modelUsed}
                  </span>
                </div>
                <div
                  className={`whitespace-pre-wrap text-[#1D1D1F] dark:text-[#F5F5F7] ${
                    variant === 'popover'
                      ? 'text-[14px] leading-[1.65]'
                      : 'flex-1 text-[15.5px] leading-[1.72]'
                  }`}
                >
                  {activeTranslate.translatedText}
                  {translateLoading && (
                    <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
                  )}
                </div>
                {!translateLoading && translateResult && (
                  <div className="mt-4 flex items-center justify-end border-t border-black/[0.055] pt-3.5 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => void handleCopyOnly()}
                      className={`inline-flex items-center gap-1.5 rounded-full font-medium transition ${
                        variant === 'popover'
                          ? 'px-2.5 py-1 text-[11.5px]'
                          : 'px-3 py-1 text-[12.5px]'
                      } ${
                        copiedMode === 'translate'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                          : 'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]'
                      }`}
                    >
                      {copiedMode === 'translate' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedMode === 'translate' ? t('panel.copied') : t('panel.copy')}</span>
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
            ? 'border-t border-black/[0.06] px-4 py-2.5 dark:border-white/[0.08]'
            : 'px-1 pt-3.5'
        }`}
      >
        <div className="min-w-0 flex-1">
          {toast ? (
            <span
              className={`inline-flex max-w-full items-center gap-1.5 rounded-full bg-emerald-50 font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 ${
                variant === 'popover' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-[11.5px]'
              }`}
            >
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{toast}</span>
            </span>
          ) : (
            <span
              className={`block truncate text-[#86868B] dark:text-[#A1A1AA] ${
                variant === 'popover' ? 'text-[11.5px]' : 'text-[12px]'
              }`}
            >
              {mode === 'polish'
                ? polishResult?.modelUsed || t('panel.ready')
                : mode === 'reply'
                ? replyResult?.modelUsed || t('panel.ready')
                : mode === 'summarize'
                ? summarizeResult?.modelUsed || t('panel.ready')
                : translateResult?.modelUsed || t('panel.ready')}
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
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40 ${
                variant === 'popover'
                  ? 'h-7 px-3 text-[12px]'
                  : 'h-8 px-3.5 text-[12.5px]'
              } ${
                isCurrentSaved
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                  : canUpdateWithExplanation
                  ? 'bg-[#0071E3]/10 text-[#0071E3] ring-1 ring-[#0071E3]/25 hover:bg-[#0071E3]/15 dark:bg-[#0A84FF]/15 dark:text-[#60A5FA] dark:ring-[#0A84FF]/35 dark:hover:bg-[#0A84FF]/25'
                  : variant === 'popover' && (mode === 'polish' || mode === 'reply')
                  ? 'bg-black/[0.055] text-[#1D1D1F] hover:bg-black/[0.095] dark:bg-white/[0.1] dark:text-[#F5F5F7] dark:hover:bg-white/[0.16]'
                  : 'bg-[#18181B] text-white shadow-sm hover:bg-black dark:bg-[#F5F5F7] dark:text-[#111113] dark:hover:bg-white'
              }`}
            >
              {isCurrentSaved ? (
                <BookmarkCheck
                  className={`shrink-0 text-emerald-600 dark:text-emerald-400 ${
                    variant === 'popover' ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5'
                  }`}
                />
              ) : (
                <BookmarkPlus
                  className="h-3.5 w-3.5 shrink-0"
                />
              )}
              <span>
                {isCurrentSaved
                  ? t('panel.savedToCorpus')
                  : canUpdateWithExplanation
                  ? t('panel.updateCorpusWithExplain')
                  : t('panel.saveToCorpus')}
              </span>
            </button>
          )}

          {variant === 'popover' &&
            ((mode === 'polish' && selectedVariant) ||
              (mode === 'reply' && selectedReplyVariant)) && (
            <button
              type="button"
              onClick={() => void handleReplace()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#18181B] px-3.5 text-[12.5px] font-medium text-white shadow-sm transition hover:bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40 dark:bg-[#F5F5F7] dark:text-[#111113] dark:hover:bg-white"
            >
              <span>{mode === 'reply' ? t('panel.pasteReply') : t('panel.replaceOriginal')}</span>
              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] leading-none dark:bg-black/15">
                ↵
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
