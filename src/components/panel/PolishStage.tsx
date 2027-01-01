import { ArrowRightLeft, Check } from 'lucide-react';
import { getIssueTagLabel, getToneMeta } from '../../i18n';
import { useI18n } from '../../i18n/I18nProvider';
import { DiffView } from '../DiffView';
import { ExplanationCard } from '../ExplanationCard';
import {
  ActionButton,
  RefineRow,
  ResultCard,
  ResultHeading,
  ResultText,
  StageLayout,
  ToneBar,
  ToneProgress,
  useCompact,
  useResultTextClass,
} from './ui';
import type { HonePanelController, HonePanelProps } from './useHonePanel';

type PolishStageProps = { panel: HonePanelController } & Pick<
  HonePanelProps,
  'savedExpressionKeys' | 'onSaveExpression'
>;

export function PolishStage({ panel, savedExpressionKeys, onSaveExpression }: PolishStageProps) {
  const { locale, t } = useI18n();
  const compact = useCompact();
  const resultTextClass = useResultTextClass();
  const { polishLoading, polishResult, selectedVariant, selectedTone, showDiff } = panel;
  if (!polishResult && !polishLoading) return null;
  const activeTone = panel.loadingTone || selectedTone;

  return (
    <StageLayout>
      <ToneBar
        testId="polish-tone-bar"
        selectedTone={selectedTone}
        recommendedTone={polishResult?.recommendedTone}
        variants={polishResult?.variants}
        onSelect={panel.handleSelectTone}
      />

      {polishLoading && (
        <ToneProgress
          tone={activeTone}
          streamText={panel.polishStreamText}
          loadingLabel={t('panel.generatingTone', {
            tone: getToneMeta(locale, activeTone).localizedLabel,
          })}
        />
      )}

      {!polishLoading && polishResult && selectedVariant && (
        <StageLayout testId="polish-result-stage">
          <ResultCard>
            <div className="mb-3 flex items-center justify-between gap-2">
              <ResultHeading>{getToneMeta(locale, selectedVariant.tone).heading}</ResultHeading>
              {panel.isPolishUnchanged ? (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>{t('panel.unchangedBadge')}</span>
                </span>
              ) : (
                <ActionButton
                  tone={showDiff ? 'accent' : 'neutral'}
                  onClick={() => panel.setShowDiff((value) => !value)}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>{t('panel.diffToggle')}</span>
                </ActionButton>
              )}
            </div>

            <div className={compact ? 'py-1' : 'flex-1 py-1'}>
              {showDiff && !panel.isPolishUnchanged ? (
                <DiffView
                  original={panel.polishedSourceText}
                  revised={selectedVariant.text}
                  className={resultTextClass}
                />
              ) : (
                <ResultText text={selectedVariant.text} />
              )}
            </div>

            <RefineRow
              tweaks={['Shorter', 'Softer']}
              onTweak={panel.tweakPolish}
              copied={panel.copiedMode === 'polish'}
              onCopy={() => void panel.handleCopyOnly()}
            />
          </ResultCard>

          <div
            className={`apple-card rounded-2xl bg-white dark:bg-[#1C1C1E] ${
              compact ? 'p-3.5' : 'px-6 py-4'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <ResultHeading>{t('panel.analysisTitle')}</ResultHeading>
                {polishResult.issueTags.map((tag) => (
                  <span
                    key={tag}
                    className={`text-[#6E6E73] dark:text-[#A1A1AA] ${
                      compact ? 'text-[11px]' : 'text-[12px]'
                    }`}
                  >
                    {getIssueTagLabel(locale, tag)}
                  </span>
                ))}
              </div>
              <ActionButton
                tone={panel.explainOpen ? 'inverse' : 'accent'}
                onClick={() => void panel.handleToggleExplain()}
              >
                {panel.explainOpen ? t('panel.explainOpen') : t('panel.explainClosed')}
              </ActionButton>
            </div>

            <p
              className={`mt-2 leading-[1.65] text-[#52525B] dark:text-[#D4D4D8] ${
                compact ? 'text-[12.5px]' : 'text-[13px]'
              }`}
            >
              {selectedVariant.tipZh}
            </p>

            {panel.explainOpen && (
              <ExplanationCard
                explanation={panel.explanationMap[selectedVariant.tone]}
                loading={panel.explainLoading}
                savedExpressionKeys={savedExpressionKeys}
                onSaveExpression={
                  onSaveExpression &&
                  ((item) => onSaveExpression({ ...item, scenario: panel.sourceApp }))
                }
              />
            )}
          </div>
        </StageLayout>
      )}
    </StageLayout>
  );
}
