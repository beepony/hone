import { Loader2, SendHorizontal } from 'lucide-react';
import { getToneMeta } from '../../i18n';
import { useI18n } from '../../i18n/I18nProvider';
import { ClearInputButton } from '../ClearInputButton';
import {
  RefineRow,
  ResultCard,
  ResultHeading,
  ResultText,
  StageLayout,
  ToneBar,
  ToneProgress,
  useCompact,
} from './ui';
import type { HonePanelController } from './useHonePanel';

export function ReplyStage({ panel }: { panel: HonePanelController }) {
  const { locale, t } = useI18n();
  const compact = useCompact();
  const { replyIntent, replyLoading, replyResult, selectedReplyTone, selectedReplyVariant } = panel;
  const canGenerate =
    !replyLoading && Boolean(panel.inputText.trim() || replyIntent.trim());
  const activeTone = panel.replyLoadingTone || selectedReplyTone;

  return (
    <StageLayout>
      <div
        className={`rounded-2xl border border-black/[0.065] bg-white transition-colors focus-within:border-[#0071E3]/50 dark:border-white/[0.09] dark:bg-[#1C1C1E] dark:focus-within:border-[#0A84FF]/60 ${
          compact ? 'px-3.5 py-3' : 'px-5 py-4'
        }`}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <label
            htmlFor="hone-reply-intent"
            className={`font-medium text-[#6E6E73] dark:text-[#A1A1AA] ${
              compact ? 'text-[11px]' : 'text-[12px]'
            }`}
          >
            {t('panel.replyIntentLabel')}
          </label>
          <button
            type="button"
            disabled={!canGenerate}
            onClick={() => panel.generateReply()}
            className={`inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] font-medium text-white transition-colors hover:bg-[#0062C4] disabled:opacity-40 ${
              compact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1 text-[12.5px]'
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
            id="hone-reply-intent"
            ref={panel.replyIntentRef}
            type="text"
            value={replyIntent}
            onChange={(event) => panel.setReplyIntent(event.target.value)}
            onKeyDown={(event) => {
              const submits =
                event.key === 'Enter' && (event.metaKey || event.ctrlKey || !event.shiftKey);
              if (!submits || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (canGenerate) panel.generateReply();
            }}
            placeholder={t('panel.replyIntentPlaceholder')}
            className={`w-full bg-transparent pr-8 text-[#18181B] placeholder:text-[#8E8E93] focus:outline-none dark:text-[#F5F5F7] ${
              compact ? 'py-1 text-[13px]' : 'py-1.5 text-[15px]'
            }`}
          />
          <ClearInputButton
            visible={Boolean(replyIntent)}
            onClick={() => {
              panel.setReplyIntent('');
              panel.replyIntentRef.current?.focus();
            }}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {panel.quickReplyPresets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => panel.generateReply(preset.intent)}
              className="rounded-full bg-black/[0.045] px-2.5 py-1 text-[12px] font-medium text-[#52525B] transition-colors hover:bg-[#0071E3]/10 hover:text-[#0071E3] dark:bg-white/[0.08] dark:text-[#D4D4D8] dark:hover:bg-[#0A84FF]/20 dark:hover:text-[#3898FF]"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {(replyResult || replyLoading) && (
        <ToneBar
          selectedTone={selectedReplyTone}
          recommendedTone={replyResult?.recommendedTone}
          variants={replyResult?.variants}
          onSelect={panel.handleSelectReplyTone}
        />
      )}

      {replyLoading && (
        <ToneProgress
          tone={activeTone}
          streamText={panel.replyStreamText}
          loadingLabel={t('panel.generatingReply', {
            tone: getToneMeta(locale, activeTone).localizedLabel,
          })}
        />
      )}

      {!replyLoading && selectedReplyVariant && (
        <ResultCard>
          <div className="mb-3">
            <ResultHeading>{getToneMeta(locale, selectedReplyVariant.tone).heading}</ResultHeading>
          </div>
          <div className={compact ? 'py-1' : 'flex-1 py-1'}>
            <ResultText text={selectedReplyVariant.text} />
            {selectedReplyVariant.tipZh && (
              <p
                className={`mt-3 leading-[1.62] text-[#6E6E73] dark:text-[#A1A1AA] ${
                  compact ? 'text-[12px]' : 'text-[13px]'
                }`}
              >
                {selectedReplyVariant.tipZh}
              </p>
            )}
          </div>
          <RefineRow
            tweaks={['Shorter', 'Softer', 'Direct']}
            onTweak={panel.tweakReply}
            copied={panel.copiedMode === 'reply'}
            onCopy={() => void panel.handleCopyOnly()}
          />
        </ResultCard>
      )}
    </StageLayout>
  );
}
