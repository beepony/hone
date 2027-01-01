import { useI18n } from '../i18n/I18nProvider';
import { honeBridge } from '../services/bridge';
import { CapsuleBar } from './CapsuleBar';
import { CaptureNotice } from './panel/CaptureNotice';
import { DraftCard } from './panel/DraftCard';
import { PanelFooter } from './panel/PanelFooter';
import { PanelHeader } from './panel/PanelHeader';
import { PolishStage } from './panel/PolishStage';
import { ReplyStage } from './panel/ReplyStage';
import { SummarizeStage } from './panel/SummarizeStage';
import { TranslateStage } from './panel/TranslateStage';
import { CompactContext } from './panel/ui';
import { useHonePanel, type HonePanelProps } from './panel/useHonePanel';

export function HonePanel(props: HonePanelProps) {
  const { variant, onOpenSettings, savedExpressionKeys, onSaveExpression } = props;
  const { t } = useI18n();
  const panel = useHonePanel(props);
  const { mode } = panel;
  const isPopover = variant === 'popover';

  if (isPopover && panel.popoverStage === 'capsule') {
    return (
      <div className="flex h-full w-full items-start justify-center">
        <CapsuleBar
          recommendedTone={panel.sourceApp.toLowerCase().includes('outlook') ? 'formal' : 'natural'}
          onSelectTone={panel.handleCapsuleSelectTone}
          onSelectReply={() => panel.handleCapsuleSelectMode('reply')}
          onSelectSummarize={() => panel.handleCapsuleSelectMode('summarize')}
          onSelectTranslate={() => panel.handleCapsuleSelectMode('translate')}
          onClose={() => void panel.dismissPopover()}
          onMenuOpenChange={(open) => void honeBridge.resizePopover(484, open ? 298 : 68)}
        />
      </div>
    );
  }

  return (
    <CompactContext.Provider value={isPopover}>
      <div className={`flex h-full flex-col ${isPopover ? 'apple-popover rounded-2xl' : ''}`}>
        <PanelHeader
          panel={panel}
          onOpenSettings={
            isPopover ? () => void honeBridge.openDashboard('settings') : onOpenSettings
          }
        />
        <div
          className={`flex-1 overflow-y-auto ${
            isPopover ? 'space-y-4 px-4 py-3.5' : 'flex flex-col gap-3 px-1 py-1'
          }`}
        >
          <DraftCard panel={panel} />
          {isPopover && <CaptureNotice panel={panel} />}
          {panel.errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-[12.5px] text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
            >
              {t('panel.requestFailed', { error: panel.errorMsg })}
            </div>
          )}
          {mode === 'polish' && (
            <PolishStage
              panel={panel}
              savedExpressionKeys={savedExpressionKeys}
              onSaveExpression={onSaveExpression}
            />
          )}
          {mode === 'reply' && <ReplyStage panel={panel} />}
          {mode === 'summarize' && <SummarizeStage panel={panel} />}
          {mode === 'translate' && <TranslateStage panel={panel} />}
        </div>
        <PanelFooter panel={panel} />
      </div>
    </CompactContext.Provider>
  );
}
