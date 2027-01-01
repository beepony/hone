import { EyeOff, FileText, Languages, Reply, Settings2, Sparkles, X } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider';
import { useCompact } from './ui';
import type { HonePanelController } from './useHonePanel';

const MODES = [
  { key: 'polish', labelKey: 'mode.polish', icon: Sparkles },
  { key: 'translate', labelKey: 'mode.translate', icon: Languages },
  { key: 'reply', labelKey: 'mode.reply', icon: Reply },
  { key: 'summarize', labelKey: 'mode.summarize', icon: FileText },
] as const;

const QUIET_BUTTON_CLASS =
  'text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]';

export function PanelHeader({
  panel,
  onOpenSettings,
}: {
  panel: HonePanelController;
  onOpenSettings?: () => void;
}) {
  const { t } = useI18n();
  const compact = useCompact();
  const { mode, skipHistory } = panel;

  return (
    <div
      className={`flex items-center justify-between ${
        compact
          ? 'app-drag border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]'
          : 'px-1 pb-3'
      }`}
    >
      <div
        data-testid="mode-segmented-control"
        className={`app-no-drag inline-flex bg-black/[0.05] dark:bg-white/[0.08] ${
          compact ? 'rounded-xl p-0.5' : 'rounded-[14px] p-1'
        }`}
      >
        {MODES.map(({ key, labelKey, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            onClick={() => panel.handleSwitchMode(key)}
            className={`flex items-center gap-1.5 whitespace-nowrap font-medium transition-colors ${
              compact
                ? 'rounded-[9px] px-2.5 py-1 text-[12.5px]'
                : 'rounded-[10px] px-3.5 py-1.5 text-[13.5px]'
            } ${
              mode === key
                ? 'segment-active'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{t(labelKey)}</span>
          </button>
        ))}
      </div>

      <div className="app-no-drag flex items-center gap-1.5">
        <span
          className={`px-1 text-[#71717A] dark:text-[#A1A1AA] ${
            compact ? 'text-[11px]' : 'text-[12px]'
          }`}
        >
          {panel.sourceApp}
        </span>
        {mode === 'polish' && (
          <button
            type="button"
            aria-pressed={skipHistory}
            onClick={() => panel.setSkipHistory((value) => !value)}
            title={t('panel.skipHistoryTitle')}
            className={`flex items-center gap-1 whitespace-nowrap rounded-lg font-medium transition-colors ${
              compact ? 'px-2 py-1 text-[11px]' : 'px-2 py-1 text-[12px]'
            } ${
              skipHistory
                ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                : QUIET_BUTTON_CLASS
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span>{skipHistory ? t('panel.skipHistoryOn') : t('panel.skipHistoryOff')}</span>
          </button>
        )}
        <button
          type="button"
          data-testid="panel-settings-btn"
          onClick={onOpenSettings}
          className={`rounded-lg p-1.5 transition-colors ${QUIET_BUTTON_CLASS}`}
          title={t('panel.settingsTitle')}
          aria-label={t('panel.settingsTitle')}
        >
          <Settings2 className="h-4 w-4" />
        </button>
        {compact && (
          <button
            type="button"
            onClick={() => void panel.dismissPopover()}
            className={`rounded-lg p-1.5 transition-colors ${QUIET_BUTTON_CLASS}`}
            title={t('panel.closeWindowTitle')}
            aria-label={t('panel.closeWindowAria')}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
