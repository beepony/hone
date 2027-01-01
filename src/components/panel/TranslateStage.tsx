import { getDirectionLabel } from '../../i18n';
import { useI18n } from '../../i18n/I18nProvider';
import {
  CopyButton,
  EmptyState,
  LoadingState,
  ResultCard,
  ResultHeading,
  ResultText,
  StageLayout,
  useCompact,
} from './ui';
import type { HonePanelController } from './useHonePanel';

export function TranslateStage({ panel }: { panel: HonePanelController }) {
  const { locale, t } = useI18n();
  const compact = useCompact();
  const { activeTranslate: translation, translateLoading } = panel;

  if (!translation?.translatedText) {
    return (
      <StageLayout>
        {translateLoading ? (
          <LoadingState label={t('panel.translateLoading')} />
        ) : (
          <EmptyState label={t('panel.translateEmpty')} />
        )}
      </StageLayout>
    );
  }

  return (
    <StageLayout>
      <ResultCard>
        <div className="mb-3 flex items-center justify-between">
          <ResultHeading>
            {getDirectionLabel(locale, translation.detectedDirection || 'auto_to_en')}
          </ResultHeading>
          {translateLoading && (
            <span className="text-[11.5px] text-[#0071E3] dark:text-[#3898FF]">
              {t('panel.streamingTranslate')}
            </span>
          )}
        </div>
        <div className={compact ? 'py-1' : 'flex-1 py-1'}>
          <ResultText text={translation.translatedText} streaming={translateLoading} />
        </div>
        {!translateLoading && (
          <div className="mt-4 flex items-center justify-end border-t border-black/[0.055] pt-3.5 dark:border-white/[0.08]">
            <CopyButton
              copied={panel.copiedMode === 'translate'}
              onClick={() => void panel.handleCopyOnly()}
            />
          </div>
        )}
      </ResultCard>
    </StageLayout>
  );
}
