import { X } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

interface ClearInputButtonProps {
  visible: boolean;
  onClick: () => void;
  className?: string;
}

export function ClearInputButton({ visible, onClick, className = '' }: ClearInputButtonProps) {
  const { t } = useI18n();
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('input.clear')}
      aria-label={t('input.clear')}
      className={`absolute top-1/2 right-2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-black/[0.08] text-[#6E6E73] transition hover:bg-black/[0.15] hover:text-[#1D1D1F] focus:outline-none dark:bg-white/[0.14] dark:text-[#A1A1AA] dark:hover:bg-white/[0.24] dark:hover:text-[#F4F4F5] ${className}`}
    >
      <X className="h-2.5 w-2.5" />
    </button>
  );
}
