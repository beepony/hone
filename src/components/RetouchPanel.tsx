import {
  ArrowRightLeft,
  BookOpen,
  Check,
  Copy,
  EyeOff,
  FileText,
  Languages,
  Loader2,
  Settings2,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SAMPLE_LONG_EMAIL,
  SAMPLE_POLISH_INPUT,
  ISSUE_TAG_LABELS,
  TONE_META,
} from '../constants/presets';
import { retouchBridge } from '../services/bridge';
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

interface RetouchPanelProps {
  variant: 'popover' | 'playground';
  isActive?: boolean;
  initialText?: string;
  initialSourceApp?: string;
  initialMode?: PopoverMode;
  onRecordSaved?: () => void;
  onOpenSettings?: () => void;
}

const TONE_ORDER: ToneKey[] = ['natural', 'polite', 'formal', 'concise'];

export function RetouchPanel({
  variant,
  isActive = true,
  initialText = '',
  initialSourceApp = 'Microsoft Teams',
  initialMode = 'polish',
  onRecordSaved,
  onOpenSettings,
}: RetouchPanelProps) {
  const [mode, setMode] = useState<PopoverMode>(initialMode);
  const [popoverStage, setPopoverStage] = useState<'capsule' | 'expanded'>(
    variant === 'popover' ? 'capsule' : 'expanded'
  );
  const [showPlaygroundCapsule, setShowPlaygroundCapsule] = useState(false);
  const [inputText, setInputText] = useState<string>(
    initialText || (variant === 'playground' ? SAMPLE_POLISH_INPUT : '')
  );
  const [sourceApp, setSourceApp] = useState<string>(initialSourceApp);
  const [showDiff, setShowDiff] = useState<boolean>(true);
  const [skipHistory, setSkipHistory] = useState<boolean>(false);

  const [polishLoading, setPolishLoading] = useState(false);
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const didInitPlaygroundRef = useRef(false);
  const lastPolishedTextRef = useRef<string>('');
  const lastSummarizedTextRef = useRef<string>('');
  const lastTranslatedTextRef = useRef<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2200);
  }, []);

  const flashCopied = useCallback((targetMode: PopoverMode) => {
    setCopiedMode(targetMode);
    setTimeout(() => setCopiedMode((prev) => (prev === targetMode ? null : prev)), 1800);
  }, []);

  const selectedVariant = useMemo(() => {
    if (!polishResult) return null;
    return (
      polishResult.variants.find((v) => v.tone === selectedTone) ||
      polishResult.variants[0] ||
      null
    );
  }, [polishResult, selectedTone]);

  const executePolish = useCallback(
    async (
      textToRun: string,
      appName: string,
      tweakInstruction?: string,
      preferredTone?: ToneKey
    ) => {
      const trimmed = textToRun.trim();
      if (!trimmed) return;
      setErrorMsg(null);
      setPolishLoading(true);
      setExplainOpen(false);
      setExplanationMap({});
      if (preferredTone) {
        setSelectedTone(preferredTone);
      }
      try {
        const res = await retouchBridge.polish({
          text: trimmed,
          sourceApp: appName,
          tweakInstruction,
        });
        setPolishResult(res);
        lastPolishedTextRef.current = trimmed;
        if (preferredTone) {
          setSelectedTone(preferredTone);
        } else if (res.recommendedTone) {
          setSelectedTone(res.recommendedTone);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setPolishLoading(false);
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
      const res = await retouchBridge.summarize({ text: trimmed });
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
      const res = await retouchBridge.translate({ text: trimmed });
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
        void executePolish(targetText, targetApp);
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
      void executePolish(inputText, sourceApp);
    }
  }, [variant]);

  useEffect(() => {
    if (variant !== 'popover') return;
    const unsubscribe = retouchBridge.onCapturedText((payload) => {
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
        const exp = await retouchBridge.explain({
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
    const existingExplanation = explanationMap[selectedVariant.tone];
    const record: PolishRecord = {
      id: `rec-${Date.now()}`,
      createdAt: new Date().toISOString(),
      sourceApp,
      originalText: inputText.trim(),
      adoptedText: selectedVariant.text,
      adoptedTone: selectedVariant.tone,
      oneLineTip: selectedVariant.tipZh,
      explanation: existingExplanation,
      issueTags: polishResult.issueTags,
      modelUsed: polishResult.modelUsed,
      isStarred: false,
    };
    await retouchBridge.saveRecord(record);
    onRecordSaved?.();
  }, [skipHistory, selectedVariant, polishResult, explanationMap, sourceApp, inputText, onRecordSaved]);

  const handleReplace = useCallback(async () => {
    if (!selectedVariant) return;
    await persistAdoptedRecord();
    if (variant === 'popover') {
      const res = await retouchBridge.replaceText(selectedVariant.text);
      if (res.fallbackCopied) {
        showToast('已复制到剪贴板，按 ⌘/Ctrl+V 粘贴');
      }
    } else {
      await retouchBridge.copyText(selectedVariant.text);
      showToast('已复制润色结果，并存入历史语料库');
    }
  }, [persistAdoptedRecord, selectedVariant, showToast, variant]);

  const handleCopyOnly = useCallback(async () => {
    if (mode === 'polish' && selectedVariant) {
      await persistAdoptedRecord();
      await retouchBridge.copyText(selectedVariant.text);
      flashCopied('polish');
      showToast('已复制润色结果');
    } else if (mode === 'summarize' && summarizeResult) {
      const text = `【核心结论】\n${summarizeResult.tldr}\n\n【关键要点】\n${summarizeResult.keyPoints
        .map((p) => `- ${p}`)
        .join('\n')}\n\n【行动项】\n${summarizeResult.actionItems.map((a) => `- ${a}`).join('\n')}`;
      await retouchBridge.copyText(text);
      flashCopied('summarize');
      showToast('已复制结构化总结');
    } else if (mode === 'translate' && translateResult) {
      await retouchBridge.copyText(translateResult.translatedText);
      flashCopied('translate');
      showToast('已复制译文');
    }
  }, [flashCopied, mode, persistAdoptedRecord, selectedVariant, showToast, summarizeResult, translateResult]);

  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isTyping = activeTag === 'textarea' || activeTag === 'input';

      if (e.key === 'Escape' && variant === 'popover') {
        e.preventDefault();
        void retouchBridge.hidePopover();
        return;
      }

      if (isTyping) return;

      if (mode === 'polish' && polishResult) {
        if (['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          const tone = TONE_ORDER[Number(e.key) - 1];
          setSelectedTone(tone);
        } else if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          void handleReplace();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReplace, isActive, mode, polishResult, variant]);

  const handleSwitchMode = (nextMode: PopoverMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    const trimmed = inputText.trim();
    if (!trimmed) return;
    if (nextMode === 'polish' && (!polishResult || lastPolishedTextRef.current !== trimmed)) {
      void executePolish(inputText, sourceApp);
    } else if (nextMode === 'summarize' && (!summarizeResult || lastSummarizedTextRef.current !== trimmed)) {
      void executeSummarize(inputText);
    } else if (nextMode === 'translate' && (!translateResult || lastTranslatedTextRef.current !== trimmed)) {
      void executeTranslate(inputText);
    }
  };

  const handleCapsuleSelectTone = (tone: ToneKey) => {
    setMode('polish');
    setSelectedTone(tone);
    setShowPlaygroundCapsule(false);
    if (variant === 'popover') {
      setPopoverStage('expanded');
      void retouchBridge.resizePopover(584, 556);
    }
    if (inputText.trim()) {
      void executePolish(inputText, sourceApp, undefined, tone);
    }
  };

  const handleCapsuleSelectMode = (nextMode: 'summarize' | 'translate') => {
    setMode(nextMode);
    setShowPlaygroundCapsule(false);
    if (variant === 'popover') {
      setPopoverStage('expanded');
      void retouchBridge.resizePopover(584, 556);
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
          onClose={() => void retouchBridge.hidePopover()}
          onMenuOpenChange={(open) =>
            void retouchBridge.resizePopover(344, open ? 298 : 68)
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
                ? void retouchBridge.openDashboard('settings')
                : onOpenSettings?.()
            }
            className="rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-black/[0.05] hover:text-[#1D1D1F]"
            title="模型与设置"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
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
              {mode === 'polish' ? '原始英文草稿' : '选中文本 / 长邮件内容'}
            </span>
            <div className="flex items-center gap-1.5">
              {variant === 'playground' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('polish');
                      setSourceApp('Microsoft Teams');
                      setInputText(SAMPLE_POLISH_INPUT);
                      void executePolish(SAMPLE_POLISH_INPUT, 'Microsoft Teams');
                    }}
                    className="rounded-full bg-black/[0.04] px-2.5 py-0.5 text-[11px] text-[#6E6E73] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
                  >
                    Teams 示例
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('summarize');
                      setSourceApp('Microsoft Outlook');
                      setInputText(SAMPLE_LONG_EMAIL);
                      void executeSummarize(SAMPLE_LONG_EMAIL);
                    }}
                    className="rounded-full bg-black/[0.04] px-2.5 py-0.5 text-[11px] text-[#6E6E73] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
                  >
                    长邮件示例
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPlaygroundCapsule((v) => !v)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                      showPlaygroundCapsule
                        ? 'bg-[#0071E3] text-white'
                        : 'bg-[#0071E3]/10 text-[#0071E3] hover:bg-[#0071E3]/15'
                    }`}
                  >
                    预览胶囊条
                  </button>
                </>
              )}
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
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            rows={variant === 'popover' ? 2 : 3}
            placeholder={
              mode === 'polish'
                ? '输入或粘贴你想润色的英文句子…'
                : '粘贴需要总结或翻译的长英文邮件…'
            }
            className={`w-full resize-none bg-transparent leading-[1.65] text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none ${
              variant === 'popover' ? 'text-[13.5px]' : 'text-[15px]'
            }`}
          />
        </div>

        {variant === 'playground' && showPlaygroundCapsule && (
          <div className="flex justify-center py-1">
            <CapsuleBar
              recommendedTone={sourceApp.toLowerCase().includes('outlook') ? 'formal' : 'natural'}
              onSelectTone={handleCapsuleSelectTone}
              onSelectSummarize={() => handleCapsuleSelectMode('summarize')}
              onSelectTranslate={() => handleCapsuleSelectMode('translate')}
              onClose={() => setShowPlaygroundCapsule(false)}
            />
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700">
            请求失败：{errorMsg}
          </div>
        )}

        {/* POLISH VIEW — Apple Writing Tools Style: Tone Rail + Focused Hero Stage */}
        {mode === 'polish' && (
          <div className="space-y-3">
            {polishLoading && (
              <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-black/[0.06] bg-white/85 py-12 text-[13px] text-[#6E6E73]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
                <span>正在生成 4 种地道职场口吻…</span>
              </div>
            )}

            {!polishLoading && polishResult && selectedVariant && (
              <div className="space-y-3">
                {/* Full-width Slim 4-Tone Segmented Control — aligned with output card edges */}
                <div className="grid w-full grid-cols-4 gap-1 rounded-xl bg-black/[0.05] p-1">
                  {polishResult.variants.map((item) => {
                    const meta = TONE_META[item.tone];
                    const active = selectedTone === item.tone;
                    const isRecommended = polishResult.recommendedTone === item.tone;
                    return (
                      <button
                        key={item.tone}
                        type="button"
                        onClick={() => setSelectedTone(item.tone)}
                        className={`flex items-center justify-between rounded-[10px] px-3.5 py-2 text-[12.5px] font-medium transition-all ${
                          active
                            ? 'bg-white text-[#18181B] shadow-sm'
                            : 'text-[#6E6E73] hover:bg-white/45 hover:text-[#18181B]'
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

                {/* Hero Editorial Output Stage */}
                <div
                  className={`apple-card rounded-2xl bg-white ${
                    variant === 'popover' ? 'p-4' : 'p-6'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12px] font-semibold text-[#1D1D1F]">
                        {TONE_META[selectedVariant.tone].label} ·{' '}
                        {TONE_META[selectedVariant.tone].zh}
                      </span>
                      {polishResult.issueTags.slice(0, 3).map((tag) => (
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

                  {/* Subtle Coaching Note */}
                  <div className="mt-4 flex items-start gap-2.5 border-t border-black/[0.055] pt-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                    <p className="text-[12.5px] leading-[1.55] text-[#6E6E73]">
                      {selectedVariant.tipZh}
                    </p>
                  </div>

                  {/* Quiet Action Row */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleExplain()}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                          explainOpen
                            ? 'bg-[#1D1D1F] text-white'
                            : 'bg-[#F5F5F7] text-[#1D1D1F] hover:bg-black/[0.08]'
                        }`}
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{explainOpen ? '收起详细解析' : '为什么这样改更地道'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void executePolish(inputText, sourceApp, '更短一点')}
                        className="rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#6E6E73] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
                      >
                        更短一点
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void executePolish(inputText, sourceApp, '语气再委婉柔和一点')
                        }
                        className="rounded-full bg-[#F5F5F7] px-3 py-1.5 text-[12px] text-[#6E6E73] transition hover:bg-black/[0.07] hover:text-[#1D1D1F]"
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
        className={`flex items-center justify-between ${
          variant === 'popover'
            ? 'border-t border-black/[0.06] px-4 py-2.5'
            : 'px-1 pt-3'
        }`}
      >
        <div className="flex items-center gap-2 text-[11.5px] text-[#86868B]">
          <span>
            {mode === 'polish'
              ? polishResult?.modelUsed || '就绪'
              : mode === 'summarize'
              ? summarizeResult?.modelUsed || '不计入个人写作复盘'
              : translateResult?.modelUsed || '不计入个人写作复盘'}
          </span>
          {toast && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
              <Check className="h-3 w-3" />
              {toast}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {variant === 'popover' && (
            <button
              type="button"
              onClick={() => void retouchBridge.hidePopover()}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[12px] text-[#6E6E73] transition hover:bg-black/[0.05]"
            >
              <span className="kbd-cap">Esc</span>
              <span>关闭</span>
            </button>
          )}

          {mode === 'polish' && selectedVariant && (
            <button
              type="button"
              onClick={() => void handleReplace()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] px-4 py-1.5 text-[12.5px] font-medium text-white shadow-sm transition hover:bg-black"
            >
              <span>{variant === 'popover' ? '替换原文' : '采纳并入库'}</span>
              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10.5px]">↵</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
