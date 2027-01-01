import { Check, Copy, Loader2 } from 'lucide-react';
import { createContext, useContext, type ReactNode } from 'react';
import { getToneMeta } from '../../i18n';
import { useI18n } from '../../i18n/I18nProvider';
import type { ToneKey } from '../../types';
import { TONE_ORDER } from './useHonePanel';

/** True inside the floating popover, where every control uses its denser size. */
export const CompactContext = createContext(false);
export const useCompact = () => useContext(CompactContext);

type ActionTone = 'neutral' | 'accent' | 'inverse' | 'success';

const ACTION_TONE_CLASS: Record<ActionTone, string> = {
  neutral:
    'bg-black/[0.05] text-[#1D1D1F] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]',
  accent:
    'bg-[#0071E3]/10 text-[#0071E3] hover:bg-[#0071E3]/15 dark:bg-[#0A84FF]/20 dark:text-[#3898FF] dark:hover:bg-[#0A84FF]/30',
  inverse: 'bg-[#1D1D1F] text-white dark:bg-[#F5F5F7] dark:text-[#111113]',
  success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
};

export function ActionButton({
  tone = 'neutral',
  onClick,
  children,
}: {
  tone?: ActionTone;
  onClick: () => void;
  children: ReactNode;
}) {
  const compact = useCompact();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-medium transition-colors ${
        compact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1 text-[12.5px]'
      } ${ACTION_TONE_CLASS[tone]}`}
    >
      {children}
    </button>
  );
}

export function CopyButton({ copied, onClick }: { copied: boolean; onClick: () => void }) {
  const { t } = useI18n();
  const Icon = copied ? Check : Copy;
  return (
    <ActionButton tone={copied ? 'success' : 'neutral'} onClick={onClick}>
      <Icon className="h-3.5 w-3.5" />
      <span>{copied ? t('panel.copied') : t('panel.copy')}</span>
    </ActionButton>
  );
}

export function StageLayout({ testId, children }: { testId?: string; children: ReactNode }) {
  const compact = useCompact();
  return (
    <div data-testid={testId} className={compact ? 'space-y-3' : 'flex flex-1 flex-col gap-3'}>
      {children}
    </div>
  );
}

export function ResultCard({ children }: { children: ReactNode }) {
  const compact = useCompact();
  return (
    <div
      className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
        compact ? 'p-4' : 'flex flex-1 flex-col p-6'
      }`}
    >
      {children}
    </div>
  );
}

export function ResultHeading({ children }: { children: ReactNode }) {
  const compact = useCompact();
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] ${
        compact ? 'text-[12px]' : 'text-[13px]'
      }`}
    >
      {children}
    </span>
  );
}

export function useResultTextClass(): string {
  return useCompact()
    ? 'text-[14.5px] leading-[1.65] tracking-[-0.005em]'
    : 'text-[16px] leading-[1.72] tracking-[-0.01em]';
}

export function ResultText({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return (
    <p
      className={`whitespace-pre-wrap text-[#18181B] dark:text-[#F5F5F7] ${useResultTextClass()}`}
    >
      {text}
      {streaming && <StreamingCaret />}
    </p>
  );
}

export function StreamingCaret() {
  return (
    <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[#0071E3] align-middle" />
  );
}

export function LoadingState({ label }: { label: string }) {
  const compact = useCompact();
  return (
    <div
      role="status"
      className={`flex items-center justify-center gap-2.5 py-12 text-[#6E6E73] dark:text-[#A1A1AA] ${
        compact ? 'text-[12.5px]' : 'flex-1 text-[13.5px]'
      }`}
    >
      <Loader2 className="h-4 w-4 animate-spin text-[#0071E3]" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ label }: { label: string }) {
  const compact = useCompact();
  return (
    <p
      className={`flex items-center justify-center px-4 py-12 text-center text-[#71717A] dark:text-[#A1A1AA] ${
        compact ? 'text-[12.5px]' : 'flex-1 text-[13.5px]'
      }`}
    >
      {label}
    </p>
  );
}

/** Streaming or waiting state shared by the two tone-based modes. */
export function ToneProgress({
  tone,
  streamText,
  loadingLabel,
}: {
  tone: ToneKey;
  streamText: string;
  loadingLabel: string;
}) {
  const { locale, t } = useI18n();
  if (!streamText) return <LoadingState label={loadingLabel} />;
  return (
    <ResultCard>
      <div className="mb-3 flex items-center justify-between gap-2">
        <ResultHeading>{getToneMeta(locale, tone).heading}</ResultHeading>
        <span className="text-[11.5px] text-[#0071E3] dark:text-[#3898FF]">
          {t('panel.streaming')}
        </span>
      </div>
      <ResultText text={streamText} streaming />
    </ResultCard>
  );
}

export function ToneBar({
  testId,
  selectedTone,
  recommendedTone,
  variants,
  onSelect,
}: {
  testId?: string;
  selectedTone: ToneKey;
  recommendedTone?: ToneKey;
  variants?: ReadonlyArray<{ tone: ToneKey }>;
  onSelect: (tone: ToneKey) => void;
}) {
  const { locale, t } = useI18n();
  const compact = useCompact();
  return (
    <div
      data-testid={testId}
      className={`grid w-full shrink-0 grid-cols-4 gap-1 bg-black/[0.05] p-1 dark:bg-white/[0.08] ${
        compact ? 'rounded-xl' : 'rounded-[14px]'
      }`}
    >
      {TONE_ORDER.map((tone) => {
        const meta = getToneMeta(locale, tone);
        const active = selectedTone === tone;
        const isGenerated = variants?.some((variant) => variant.tone === tone);
        return (
          <button
            key={tone}
            type="button"
            aria-pressed={active}
            title={meta.localizedLabel}
            onClick={() => onSelect(tone)}
            className={`flex items-center justify-between font-medium transition-colors ${
              compact
                ? 'rounded-[9px] px-2.5 py-1.5 text-[12.5px]'
                : 'rounded-[10px] px-3.5 py-2 text-[13px]'
            } ${
              active
                ? 'segment-active'
                : `hover:bg-white/55 hover:text-[#18181B] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7] ${
                    isGenerated
                      ? 'text-[#3F3F46] dark:text-[#D4D4D8]'
                      : 'text-[#71717A] dark:text-[#A1A1AA]'
                  }`
            }`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <span className="font-semibold tracking-tight">{meta.label}</span>
              {meta.showSubLabel && !compact && (
                <span className="text-[11.5px] font-normal opacity-75">{meta.shortLabel}</span>
              )}
              {recommendedTone === tone && (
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
  );
}

/** Divider row under a result: quick rewrites on the left, copy on the right. */
export function RefineRow({
  tweaks,
  onTweak,
  copied,
  onCopy,
}: {
  tweaks: Array<'Shorter' | 'Softer' | 'Direct'>;
  onTweak: (instruction: string) => void;
  copied: boolean;
  onCopy: () => void;
}) {
  const { t } = useI18n();
  const compact = useCompact();
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.055] pt-3.5 dark:border-white/[0.08]">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`mr-0.5 font-medium text-[#71717A] dark:text-[#A1A1AA] ${
            compact ? 'text-[11px]' : 'text-[12px]'
          }`}
        >
          {t('panel.tweakLabel')}
        </span>
        {tweaks.map((tweak) => (
          <ActionButton key={tweak} onClick={() => onTweak(t(`panel.tweak${tweak}Instruction`))}>
            {t(`panel.tweak${tweak}`)}
          </ActionButton>
        ))}
      </div>
      <CopyButton copied={copied} onClick={onCopy} />
    </div>
  );
}
