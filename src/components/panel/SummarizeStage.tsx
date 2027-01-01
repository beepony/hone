import { Languages, Reply } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import {
  ActionButton,
  CopyButton,
  EmptyState,
  LoadingState,
  ResultCard,
  StageLayout,
  StreamingCaret,
  useCompact,
} from './ui';
import type { HonePanelController } from './useHonePanel';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-[12.5px] font-semibold text-[#6E6E73] dark:text-[#A1A1AA]">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function SummarizeStage({ panel }: { panel: HonePanelController }) {
  const { t } = useI18n();
  const compact = useCompact();
  const { activeSummarize: summary, summarizeLoading } = panel;
  const listClass = `space-y-2 pl-5 leading-[1.68] text-[#424245] marker:text-[#8E8E93] dark:text-[#D4D4D8] ${
    compact ? 'text-[13px]' : 'text-[14px]'
  }`;

  if (!summary) {
    return (
      <StageLayout>
        {summarizeLoading ? (
          <LoadingState label={t('panel.summarizeLoading')} />
        ) : (
          <EmptyState label={t('panel.summarizeEmpty')} />
        )}
      </StageLayout>
    );
  }

  return (
    <StageLayout>
      <ResultCard>
        <div className={compact ? 'space-y-4' : 'flex-1 space-y-5'}>
          <Section title={t('panel.tldrTitle')}>
            <p
              className={`font-medium leading-[1.65] text-[#1D1D1F] dark:text-[#F5F5F7] ${
                compact ? 'text-[14px]' : 'text-[16px]'
              }`}
            >
              {summary.tldr}
              {summarizeLoading && summary.keyPoints.length === 0 && <StreamingCaret />}
            </p>
          </Section>

          {summary.keyPoints.length > 0 && (
            <Section title={t('panel.keyPointsTitle')}>
              <ul className={`list-disc ${listClass}`}>
                {summary.keyPoints.map((point, index) => (
                  <li key={index}>{point}</li>
                ))}
              </ul>
            </Section>
          )}

          {summary.actionItems.length > 0 && (
            <Section title={t('panel.actionItemsTitle')}>
              <ol className={`list-decimal ${listClass}`}>
                {summary.actionItems.map((action, index) => (
                  <li key={index}>{action}</li>
                ))}
              </ol>
            </Section>
          )}
        </div>

        {!summarizeLoading && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-black/[0.055] pt-3.5 dark:border-white/[0.08]">
            <ActionButton tone="accent" onClick={() => panel.handleSwitchMode('reply')}>
              <Reply className="h-3.5 w-3.5" />
              <span>{t('panel.quickReplyAction')}</span>
            </ActionButton>
            <ActionButton onClick={panel.translateCurrentDraft}>
              <Languages className="h-3.5 w-3.5" />
              <span>{t('panel.fullTranslateAction')}</span>
            </ActionButton>
            <CopyButton
              copied={panel.copiedMode === 'summarize'}
              onClick={() => void panel.handleCopyOnly()}
            />
          </div>
        )}
      </ResultCard>
    </StageLayout>
  );
}
