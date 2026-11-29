import {
  ArrowRightLeft,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Check,
  Copy,
  EyeOff,
  FileText,
  Languages,
  Loader2,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SAMPLE_POLISH_INPUT,
  ISSUE_TAG_LABELS,
  TONE_META,
  formatPrimaryShortcut,
} from '../constants/presets';
import { honeBridge } from '../services/bridge';
import type {
  ExplanationResult,
  PolishRecord,
  PolishResult,
  PopoverMode,
  SummarizeResult,
  ToneKey,
  TranslateResult,
} from '../types';
import { DiffView } from './DiffView';
import { CapsuleBar } from './CapsuleBar';
import { ExplanationCard } from './ExplanationCard';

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
  const [inputText, setInputText] = useState<string>(
    initialText || (variant === 'playground' ? SAMPLE_POLISH_INPUT : '')
  );
  const [sourceApp, setSourceApp] = useState<string>(initialSourceApp);
  const [showDiff, setShowDiff] = useState<boolean>(true);
  const [skipHistory, setSkipHistory] = useState<boolean>(false);

  const [polishLoading, setPolishLoading] = useState(false);
  const [loadingTone, setLoadingTone] = useState<ToneKey | null>(null);
  const [polishResult, setPolishResult] = useState<PolishResult | null>(null);
  const [selectedTone, setSelectedTone] = useState<ToneKey>('natural');

  const [explainOpen, setExplainOpen] = useState(false);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explanationMap, setExplanationMap] = useState<Partial<Record<ToneKey, ExplanationResult>>>({});

  const [summarizeLoading, setSummarizeLoading] = useState(false);
  const [summarizeResult, setSummarizeResult] = useState<SummarizeResult | null>(null);

  const [translateLoading, setTranslateLoading] = useState(false);
  const [translateResult, setTranslateResult] = useState<TranslateResult | null>(null);

  const [copiedMode, setCopiedMode] = useState<PopoverMode | null>(null);
  const [savedSignatures, setSavedSignatures] = useState<Record<string, boolean>>({});
  const [clearedDraft, setClearedDraft] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const didInitPlaygroundRef = useRef(false);
  const lastPolishedTextRef = useRef<string>('');
  const lastSummarizedTextRef = useRef<string>('');
  const lastTranslatedTextRef = useRef<string>('');
  const clearUndoTimerRef = useRef<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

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

  const formatSummarizeText = useCallback((res: SummarizeResult) => {
    return `【核心结论】\n${res.tldr}\n\n【关键要点】\n${res.keyPoints
      .map((p) => `- ${p}`)
      .join('\n')}\n\n【行动项】\n${res.actionItems.map((a) => `- ${a}`).join('\n')}`;
  }, []);

  const currentRecordSignature = useMemo(() => {
    const trimmed = inputText.trim();
    if (!trimmed) return '';
    if (mode === 'polish' && selectedVariant) {
      return `polish|${trimmed}|${selectedVariant.tone}|${selectedVariant.text}`;
    }
    if (mode === 'summarize' && summarizeResult) {
      return `summarize|${trimmed}|${summarizeResult.tldr}`;
    }
    if (mode === 'translate' && translateResult) {
      return `translate|${trimmed}|${translateResult.translatedText}`;
    }
    return '';
  }, [inputText, mode, selectedVariant, summarizeResult, translateResult]);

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
      setErrorMsg(null);
      setPolishLoading(true);
      setLoadingTone(preferredTone);
      setExplainOpen(false);
      if (!keepExistingVariants) {
        setExplanationMap({});
        setPolishResult(null);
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
        });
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
        setSelectedTone(preferredTone);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setPolishLoading(false);
        setLoadingTone(null);
      }
    },
    []
  );

  const executeSummarize = useCallback(async (textToRun: string) => {
    const trimmed = textToRun.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    setSummarizeLoading(true);
    try {
      const res = await honeBridge.summarize({ text: trimmed });
      setSummarizeResult(res);
      lastSummarizedTextRef.current = trimmed;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSummarizeLoading(false);
    }
  }, []);

  const executeTranslate = useCallback(async (textToRun: string) => {
    const trimmed = textToRun.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    setTranslateLoading(true);
    try {
      const res = await honeBridge.translate({ text: trimmed });
      setTranslateResult(res);
      lastTranslatedTextRef.current = trimmed;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setTranslateLoading(false);
    }
  }, []);

  const runCurrentMode = useCallback(
    (targetMode: PopoverMode, textOverride?: string, appOverride?: string) => {
      const targetText = textOverride ?? inputText;
      const targetApp = appOverride ?? sourceApp;
      if (!targetText.trim()) return;
      if (targetMode === 'polish') {
        void executePolish(targetText, targetApp, undefined, 'natural', false);
      } else if (targetMode === 'summarize') {
        void executeSummarize(targetText);
      } else {
        void executeTranslate(targetText);
      }
    },
    [executePolish, executeSummarize, executeTranslate, inputText, sourceApp]
  );

  useEffect(() => {
    if (variant === 'playground' && !didInitPlaygroundRef.current && inputText.trim() && !polishResult) {
      didInitPlaygroundRef.current = true;
      void executePolish(inputText, sourceApp, undefined, 'natural', false);
    }
  }, [variant]);

  useEffect(() => {
    if (variant !== 'popover') return;
    const unsubscribe = honeBridge.onCapturedText((payload) => {
      setInputText(payload.text);
      setSourceApp(payload.sourceApp || 'Workplace App');
      const nextStage = payload.stage || (payload.mode === 'polish' ? 'capsule' : 'expanded');
      setPopoverStage(nextStage);
      setMode(payload.mode);
      setPolishResult(null);
      setSummarizeResult(null);
      setTranslateResult(null);
      lastPolishedTextRef.current = '';
      lastSummarizedTextRef.current = '';
      lastTranslatedTextRef.current = '';
      setExplainOpen(false);
      setExplanationMap({});
      if (nextStage === 'expanded' && payload.text.trim()) {
        runCurrentMode(payload.mode, payload.text, payload.sourceApp);
      }
    });
    return unsubscribe;
  }, [variant, runCurrentMode]);

  const handleToggleExplain = useCallback(async () => {
    if (!selectedVariant) return;
    const nextOpen = !explainOpen;
    setExplainOpen(nextOpen);
    if (nextOpen && !explanationMap[selectedVariant.tone]) {
      setExplainLoading(true);
      try {
        const exp = await honeBridge.explain({
          originalText: inputText.trim(),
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
  }, [explainOpen, explanationMap, inputText, selectedVariant]);

  const persistAdoptedRecord = useCallback(async () => {
    if (skipHistory || !selectedVariant || !polishResult) return;
    if (currentRecordSignature && savedSignatures[currentRecordSignature]) return;
    const existingExplanation = explanationMap[selectedVariant.tone];
    const record: PolishRecord = {
      id: `rec-${Date.now()}`,
      createdAt: new Date().toISOString(),
      sourceApp,
      recordType: 'polish',
      originalText: inputText.trim(),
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
    inputText,
    onRecordSaved,
  ]);

  const handleSaveToCorpus = useCallback(async () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    if (currentRecordSignature && savedSignatures[currentRecordSignature]) {
      showToast('该条内容已在语料库中');
      return;
    }

    let record: PolishRecord | null = null;
    if (mode === 'polish' && selectedVariant && polishResult) {
      record = {
        id: `rec-${Date.now()}`,
        createdAt: new Date().toISOString(),
        sourceApp,
        recordType: 'polish',
        originalText: trimmed,
        adoptedText: selectedVariant.text,
        adoptedTone: selectedVariant.tone,
        oneLineTip: selectedVariant.tipZh,
        explanation: explanationMap[selectedVariant.tone],
        issueTags: polishResult.issueTags,
        modelUsed: polishResult.modelUsed,
        isStarred: false,
      };
    } else if (mode === 'summarize' && summarizeResult) {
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
      const trimmed = inputText.trim();
      if (!trimmed) return;
      const hasCached =
        lastPolishedTextRef.current === trimmed &&
        Boolean(polishResult?.variants.some((v) => v.tone === tone));
      if (!hasCached) {
        void executePolish(inputText, sourceApp, undefined, tone, true);
      }
    },
    [executePolish, inputText, polishResult, sourceApp]
  );

  const handleReplace = useCallback(async () => {
    if (!selectedVariant) return;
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
  }, [persistAdoptedRecord, selectedVariant, showToast, variant]);

  const handleCopyOnly = useCallback(async () => {
    if (mode === 'polish' && selectedVariant) {
      await persistAdoptedRecord();
      await honeBridge.copyText(selectedVariant.text);
      flashCopied('polish');
      showToast('已复制润色结果');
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
  }, [flashCopied, formatSummarizeText, mode, persistAdoptedRecord, selectedVariant, showToast, summarizeResult, translateResult]);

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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReplace, handleSelectTone, isActive, mode, polishResult, variant]);

  const handleSwitchMode = (nextMode: PopoverMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    const trimmed = inputText.trim();
    if (!trimmed) return;
    if (nextMode === 'polish' && (!polishResult || lastPolishedTextRef.current !== trimmed)) {
      void executePolish(inputText, sourceApp, undefined, 'natural', false);
    } else if (nextMode === 'summarize' && (!summarizeResult || lastSummarizedTextRef.current !== trimmed)) {
      void executeSummarize(inputText);
    } else if (nextMode === 'translate' && (!translateResult || lastTranslatedTextRef.current !== trimmed)) {
      void executeTranslate(inputText);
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

  const handleCapsuleSelectMode = (nextMode: 'summarize' | 'translate') => {
    setMode(nextMode);
    if (variant === 'popover') {
      setPopoverStage('expanded');
      void honeBridge.resizePopover(584, 556);
    }
    if (inputText.trim()) {
      if (nextMode === 'summarize') void executeSummarize(inputText);
      else void executeTranslate(inputText);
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
          onSelectSummarize={() => handleCapsuleSelectMode('summarize')}
          onSelectTranslate={() => handleCapsuleSelectMode('translate')}
          onClose={() => void honeBridge.hidePopover()}
          onMenuOpenChange={(open) =>
            void honeBridge.resizePopover(344, open ? 298 : 68)
          }
        />
      </div>
    );
  }

  const isLoading = polishLoading || summarizeLoading || translateLoading;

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
        <div className="app-no-drag inline-flex rounded-xl bg-black/[0.05] p-0.5">
          {(
            [
              { key: 'polish', label: '润色', icon: Sparkles },
              { key: 'summarize', label: '总结', icon: FileText },
              { key: 'translate', label: '翻译', icon: Languages },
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
        className={`flex-1 space-y-4 overflow-y-auto ${
          variant === 'popover' ? 'px-4 py-3.5' : 'px-1 py-1'
        }`}
      >
        {/* Input Area */}
        <div
          className={`transition ${
            variant === 'popover'
              ? 'rounded-2xl border border-black/[0.065] bg-white/95 px-3.5 py-3 focus-within:border-[#0071E3]/40'
              : 'rounded-2xl border border-black/[0.06] bg-white/80 px-5 py-4 shadow-[0_1px_2px_rgba(0,0,0,0.015)] focus-within:border-black/[0.15] focus-within:bg-white'
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-wide text-[#86868B] uppercase">
              {mode === 'polish' ? '原文草稿' : '原文内容'}
            </span>
            <div className="flex items-center gap-1.5">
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
            }}
            rows={variant === 'popover' ? 2 : 3}
            placeholder={
              mode === 'polish'
                ? '输入或粘贴需要润色的原文…'
                : '输入或粘贴需要总结或翻译的原文…'
            }
            className={`w-full resize-none bg-transparent leading-[1.65] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none ${
              variant === 'popover' ? 'text-[13.5px]' : 'text-[15px]'
            }`}
          />
          {(inputText.length > 0 || clearedDraft) && (
            <div className="mt-1 flex items-center justify-end gap-2">
              {inputText.length > 0 ? (
                <button
                  type="button"
                  onClick={handleClearInput}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-[#A1A1AA] transition hover:bg-black/[0.045] hover:text-[#52525B]"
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

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700">
            请求失败：{errorMsg}
          </div>
        )}

        {/* POLISH VIEW — Apple Writing Tools Style: Tone Rail + Focused Hero Stage */}
        {mode === 'polish' && (
          <div className="space-y-3">
            {polishLoading && !polishResult && (
              <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 py-12 text-[13px] text-[#6E6E73]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>正在生成「{TONE_META[loadingTone || selectedTone].zh}」口吻…</span>
              </div>
            )}

            {polishResult && (
              <div className="space-y-3">
                {/* Full-width Slim 4-Tone Segmented Control — aligned with output card edges */}
                <div className="grid w-full grid-cols-4 gap-1 rounded-xl bg-black/[0.05] p-1">
                  {TONE_ORDER.map((toneKey) => {
                    const meta = TONE_META[toneKey];
                    const active = selectedTone === toneKey;
                    const isGenerated = polishResult.variants.some((v) => v.tone === toneKey);
                    const isRecommended = polishResult.recommendedTone === toneKey;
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
                              active ? 'text-[#71717A]' : 'text-[#A1A1AA]'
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
                  <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 py-12 text-[13px] text-[#6E6E73]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                    <span>正在实时生成「{TONE_META[loadingTone || selectedTone].zh}」口吻…</span>
                  </div>
                )}

                {/* Hero Editorial Output Stage */}
                {!polishLoading && selectedVariant && (
                  <div className="space-y-3">
                    {/* Polished Text Output Card (Result + Secondary Refinement + Copy) */}
                    <div
                      className={`apple-card rounded-2xl bg-white ${
                        variant === 'popover' ? 'p-4' : 'p-6'
                      }`}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-[#1D1D1F]">
                          {TONE_META[selectedVariant.tone].label} ·{' '}
                          {TONE_META[selectedVariant.tone].zh}
                        </span>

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
                      </div>

                      <div className="py-1">
                        {showDiff ? (
                          <DiffView
                            original={inputText.trim()}
                            revised={selectedVariant.text}
                            className={
                              variant === 'popover'
                                ? 'text-[14.5px] leading-[1.68] tracking-[-0.005em]'
                                : 'text-[16.5px] leading-[1.75] tracking-[-0.01em]'
                            }
                          />
                        ) : (
                          <p
                            className={`text-[#18181B] ${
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
                          <span className="mr-0.5 text-[11px] font-medium text-[#A1A1AA]">
                            二次微调
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void executePolish(inputText, sourceApp, '更短一点', selectedTone, true)
                            }
                            className="rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#52525B] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
                          >
                            更短一点
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void executePolish(
                                inputText,
                                sourceApp,
                                '语气再委婉柔和一点',
                                selectedTone,
                                true
                              )
                            }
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

        {/* SUMMARIZE VIEW */}
        {mode === 'summarize' && (
          <div className="space-y-3">
            {summarizeLoading && (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-white/75 py-10 text-[13px] text-[#6E6E73]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>正在提炼长邮件结论、要点与待办事项…</span>
              </div>
            )}

            {!summarizeLoading && summarizeResult && (
              <div className="apple-card space-y-3 rounded-2xl bg-white p-4">
                <div className="rounded-2xl border border-[#0071E3]/20 bg-[#0071E3]/[0.04] p-3.5">
                  <div className="mb-1 text-[11.5px] font-semibold text-[#0071E3]">
                    一句话结论（TL;DR）
                  </div>
                  <p className="text-[13.5px] leading-[1.65] text-[#1D1D1F]">
                    {summarizeResult.tldr}
                  </p>
                </div>

                <div className="rounded-2xl border border-black/[0.06] bg-white p-3.5">
                  <div className="mb-2 text-[12px] font-semibold text-[#1D1D1F]">关键信息要点</div>
                  <ul className="space-y-1.5 text-[13px] leading-[1.6] text-[#424245]">
                    {summarizeResult.keyPoints.map((pt, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-2xl border border-amber-200/70 bg-amber-50/50 p-3.5">
                  <div className="mb-2 text-[12px] font-semibold text-amber-900">
                    行动项与时间点（Action Items）
                  </div>
                  <ul className="space-y-1.5 text-[13px] leading-[1.6] text-amber-950/90">
                    {summarizeResult.actionItems.map((act, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-semibold text-amber-700">{i + 1}.</span>
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-black/[0.055] pt-3">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('translate')}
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
              </div>
            )}
          </div>
        )}

        {/* TRANSLATE VIEW */}
        {mode === 'translate' && (
          <div className="space-y-3">
            {translateLoading && (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-black/[0.06] bg-white/75 py-10 text-[13px] text-[#6E6E73]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>正在生成保留专业术语的流畅译文…</span>
              </div>
            )}

            {!translateLoading && translateResult && (
              <div className="apple-card rounded-2xl bg-white p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-[#6E6E73]">
                    {translateResult.detectedDirection === 'en_to_zh'
                      ? '英文 → 职场中文（已保留 IT/运维术语）'
                      : '中文 → 地道职场英文'}
                  </span>
                  <span className="text-[11px] text-[#86868B]">{translateResult.modelUsed}</span>
                </div>
                <div className="whitespace-pre-wrap text-[13.5px] leading-[1.7] text-[#1D1D1F]">
                  {translateResult.translatedText}
                </div>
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
                : mode === 'summarize'
                ? summarizeResult?.modelUsed || '就绪'
                : translateResult?.modelUsed || '就绪'}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {((mode === 'polish' && selectedVariant) ||
            (mode === 'summarize' && summarizeResult) ||
            (mode === 'translate' && translateResult)) && (
            <button
              type="button"
              onClick={() => void handleSaveToCorpus()}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[12px] font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40 ${
                isCurrentSaved
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                  : variant === 'popover' && mode === 'polish'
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

          {variant === 'popover' && mode === 'polish' && selectedVariant && (
            <button
              type="button"
              onClick={() => void handleReplace()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#18181B] px-3.5 text-[12px] font-medium text-white shadow-sm transition hover:bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/40"
            >
              <span>替换原文</span>
              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] leading-none">↵</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
