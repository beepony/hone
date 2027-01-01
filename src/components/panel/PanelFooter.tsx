import { BookmarkCheck, BookmarkPlus, Check } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider';
import { useCompact } from './ui';
import type { HonePanelController } from './useHonePanel';

export function PanelFooter({ panel }: { panel: HonePanelController }) {
  const { t } = useI18n();
  const compact = useCompact();
  const { mode, isCurrentSaved, canUpdateWithExplanation } = panel;
  const currentResult = {
    polish: panel.polishResult,
    reply: panel.replyResult,
    summarize: panel.summarizeResult,
    translate: panel.translateResult,
  }[mode];
  const canReplace = Boolean(
    mode === 'polish' ? panel.selectedVariant : mode === 'reply' && panel.selectedReplyVariant
  );
  const canSave =
    canReplace || ((mode === 'summarize' || mode === 'translate') && Boolean(currentResult));
  const showReplace = compact && canReplace;
  const SaveIcon = isCurrentSaved ? BookmarkCheck : BookmarkPlus;

  const saveToneClass = isCurrentSaved
    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
    : canUpdateWithExplanation
    ? 'bg-[#0071E3]/10 text-[#0071E3] hover:bg-[#0071E3]/15 dark:bg-[#0A84FF]/15 dark:text-[#60A5FA] dark:hover:bg-[#0A84FF]/25'
    : showReplace
    ? 'bg-black/[0.055] text-[#1D1D1F] hover:bg-black/[0.095] dark:bg-white/[0.1] dark:text-[#F5F5F7] dark:hover:bg-white/[0.16]'
    : 'bg-[#18181B] text-white hover:bg-black dark:bg-[#F5F5F7] dark:text-[#111113] dark:hover:bg-white';

  return (
    <div
      className={`flex min-h-8 items-center justify-between gap-3 ${
        compact ? 'border-t border-black/[0.06] px-4 py-2.5 dark:border-white/[0.08]' : 'px-1 pt-3'
      }`}
    >
      <div role="status" className={`min-w-0 flex-1 ${compact ? 'text-[11.5px]' : 'text-[12px]'}`}>
        {panel.toast ? (
          <span className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{panel.toast}</span>
          </span>
        ) : (
          <span className="block truncate text-[#71717A] dark:text-[#A1A1AA]">
            {currentResult?.modelUsed}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {canSave && (
          <button
            type="button"
            onClick={() => void panel.handleSaveToCorpus()}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors ${
              compact ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[12.5px]'
            } ${saveToneClass}`}
          >
            <SaveIcon className="h-3.5 w-3.5" />
            <span>
              {isCurrentSaved
                ? t('panel.savedToCorpus')
                : canUpdateWithExplanation
                ? t('panel.updateCorpusWithExplain')
                : t('panel.saveToCorpus')}
            </span>
          </button>
        )}
        {showReplace && (
          <button
            type="button"
            onClick={() => void panel.handleReplace()}
            className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#18181B] px-3.5 text-[12px] font-medium text-white transition-colors hover:bg-black dark:bg-[#F5F5F7] dark:text-[#111113] dark:hover:bg-white"
          >
            <span>{mode === 'reply' ? t('panel.pasteReply') : t('panel.replaceOriginal')}</span>
            <kbd className="font-sans text-[11px] leading-none opacity-65">↵</kbd>
          </button>
        )}
      </div>
    </div>
  );
}
