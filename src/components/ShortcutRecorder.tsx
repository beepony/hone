import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatShortcutKeys } from '../constants/presets';
import { useI18n } from '../i18n/I18nProvider';
import { ShortcutKeycaps } from './ShortcutKeycaps';

interface ShortcutRecorderProps {
  value: string;
  defaultValue: string;
  onChange: (nextAccelerator: string) => void;
}

function eventToAccelerator(e: KeyboardEvent): string | null {
  const ignoredKeys = new Set(['Meta', 'Control', 'Shift', 'Alt', 'CapsLock', 'Tab']);
  if (ignoredKeys.has(e.key)) return null;

  const parts: string[] = [];
  if (e.metaKey || e.ctrlKey) parts.push('CommandOrControl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  if (parts.length === 0) return null;

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  else if (key.startsWith('Arrow')) key = key.replace('Arrow', '');

  parts.push(key);
  return parts.join('+');
}

export function ShortcutRecorder({ value, defaultValue, onChange }: ShortcutRecorderProps) {
  const [recording, setRecording] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    if (!recording) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecording(false);
        return;
      }
      const accel = eventToAccelerator(e);
      if (accel) {
        onChange(accel);
        setRecording(false);
      }
    };

    const handleBlur = () => setRecording(false);

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [recording, onChange]);

  const keys = formatShortcutKeys(value);

  return (
    <div className="flex items-center gap-1.5">
      {value !== defaultValue && (
        <button
          type="button"
          onClick={() => onChange(defaultValue)}
          title={t('shortcut.resetTitle')}
          className="rounded-lg p-1.5 text-[#86868B] transition hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.08] dark:hover:text-[#F4F4F5]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      )}

      <button
        type="button"
        onClick={() => setRecording((r) => !r)}
        className={`inline-flex min-w-[136px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] transition-all ${
          recording
            ? 'bg-[#0071E3]/10 font-medium text-[#0071E3] ring-2 ring-[#0071E3]/35 dark:bg-[#0A84FF]/20 dark:text-[#60A5FA] dark:ring-[#0A84FF]/45'
            : 'bg-[#F5F5F7] text-[#1D1D1F] ring-1 ring-black/[0.08] hover:bg-black/[0.06] dark:bg-white/[0.06] dark:text-[#F4F4F5] dark:ring-white/[0.12] dark:hover:bg-white/[0.1]'
        }`}
      >
        {recording ? (
          <span className="animate-pulse">{t('shortcut.recording')}</span>
        ) : (
          <ShortcutKeycaps keys={keys} size="md" variant="recorder" />
        )}
      </button>
    </div>
  );
}
