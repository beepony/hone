import { Loader2, RotateCcw, Trash2, Wand2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider';
import type { PopoverMode } from '../../types';
import { useCompact } from './ui';
import type { HonePanelController } from './useHonePanel';

const COPY_KEY: Record<PopoverMode, 'polish' | 'reply' | 'default'> = {
  polish: 'polish',
  reply: 'reply',
  translate: 'default',
  summarize: 'default',
};

export function DraftCard({ panel }: { panel: HonePanelController }) {
  const { t } = useI18n();
  const compact = useCompact();
  const { mode, inputText, clearedDraft, isLoading } = panel;
  const smallText = compact ? 'text-[11px]' : 'text-[12px]';

  return (
    <div
      data-testid="draft-input-card"
      className={`rounded-2xl border border-black/[0.065] bg-white transition-colors dark:border-white/[0.09] dark:bg-[#1C1C1E] ${
        compact
          ? 'px-3.5 py-3 focus-within:border-[#0071E3]/40 dark:focus-within:border-[#0A84FF]/55'
          : 'flex h-[clamp(164px,22vh,220px)] shrink-0 flex-col px-5 py-4 focus-within:border-black/[0.15] dark:focus-within:border-white/[0.2]'
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between">
        <label
          htmlFor="hone-draft-input"
          className={`font-medium text-[#71717A] dark:text-[#A1A1AA] ${smallText}`}
        >
          {t(`panel.draftLabel.${COPY_KEY[mode]}`)}
        </label>
        {mode !== 'reply' && (
          <button
            type="button"
            disabled={isLoading || !inputText.trim()}
            onClick={() => panel.runCurrentMode(mode)}
            className={`inline-flex items-center rounded-full bg-[#1D1D1F] font-medium text-white transition-colors hover:bg-black disabled:opacity-40 dark:bg-[#F5F5F7] dark:text-[#111113] dark:hover:bg-white ${
              compact ? 'gap-1 px-2.5 py-1 text-[11.5px]' : 'gap-1.5 px-3.5 py-1 text-[12.5px]'
            }`}
          >
            {isLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            <span>{t(`mode.${mode}`)}</span>
          </button>
        )}
      </div>

      <textarea
        id="hone-draft-input"
        name="draft"
        ref={panel.textareaRef}
        value={inputText}
        onChange={(event) => {
          panel.setInputText(event.target.value);
          if (clearedDraft) panel.setClearedDraft(null);
          if (panel.captureError && event.target.value.trim()) panel.setCaptureError(null);
        }}
        rows={compact ? 2 : 3}
        placeholder={t(`panel.placeholder.${COPY_KEY[mode]}`)}
        className={`w-full resize-none bg-transparent text-[#18181B] placeholder:text-[#8E8E93] focus:outline-none dark:text-[#F5F5F7] ${
          compact ? 'text-[13.5px] leading-[1.6]' : 'min-h-0 flex-1 text-[15px] leading-[1.65]'
        }`}
      />

      {inputText ? (
        <div className="mt-1 flex justify-end">
          <button
            type="button"
            onClick={panel.handleClearInput}
            className={`-mr-2 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[#71717A] transition-colors hover:bg-black/[0.045] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7] ${smallText}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t('panel.clear')}</span>
          </button>
        </div>
      ) : (
        clearedDraft && (
          <div
            className={`mt-1 flex items-center justify-end gap-2 text-[#71717A] dark:text-[#A1A1AA] ${smallText}`}
          >
            <span>{t('panel.cleared')}</span>
            <button
              type="button"
              onClick={panel.handleUndoClearInput}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-[#0071E3] transition-colors hover:bg-[#0071E3]/[0.08] dark:text-[#3898FF] dark:hover:bg-[#0A84FF]/15"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('panel.undo')}</span>
            </button>
          </div>
        )
      )}
    </div>
  );
}
