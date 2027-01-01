import { ClipboardPaste, ShieldAlert } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider';
import { honeBridge } from '../../services/bridge';
import type { HonePanelController } from './useHonePanel';

export function CaptureNotice({ panel }: { panel: HonePanelController }) {
  const { t } = useI18n();
  if (!panel.captureError || panel.inputText.trim()) return null;
  const needsPermission = panel.captureError === 'accessibility';

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-[12px] ${
        needsPermission
          ? 'bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200'
          : 'bg-black/[0.035] text-[#52525B] dark:bg-white/[0.06] dark:text-[#D4D4D8]'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
        <span className="leading-relaxed">
          {needsPermission ? t('panel.captureErr.accessibility') : t('panel.captureErr.empty')}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {needsPermission && (
          <button
            type="button"
            onClick={() => void honeBridge.openAccessibilitySettings()}
            className="rounded-full bg-amber-600 px-2.5 py-1 text-[11.5px] font-medium text-white transition-colors hover:bg-amber-700"
          >
            {t('panel.openAccessibility')}
          </button>
        )}
        <button
          type="button"
          onClick={() => void panel.handlePasteFromClipboard()}
          className="inline-flex items-center gap-1 rounded-full border border-black/[0.1] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.04] dark:border-white/[0.14] dark:bg-[#2C2C30] dark:text-[#F5F5F7] dark:hover:bg-[#3A3A40]"
        >
          <ClipboardPaste className="h-3 w-3" />
          <span>{t('panel.pasteClipboard')}</span>
        </button>
      </div>
    </div>
  );
}
