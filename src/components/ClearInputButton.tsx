import { X } from 'lucide-react';

interface ClearInputButtonProps {
  visible: boolean;
  onClick: () => void;
  className?: string;
}

export function ClearInputButton({ visible, onClick, className = '' }: ClearInputButtonProps) {
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      title="清空"
      aria-label="清空"
      className={`absolute top-1/2 right-2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-black/[0.08] text-[#6E6E73] transition hover:bg-black/[0.15] hover:text-[#1D1D1F] focus:outline-none ${className}`}
    >
      <X className="h-2.5 w-2.5" />
    </button>
  );
}
