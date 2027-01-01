import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  /** Used for `data-testid` and as the prefix of the title's element id. */
  id: string;
  title: string;
  icon?: ReactNode;
  closeLabel: string;
  closeTitle?: string;
  maxWidthClass: string;
  onClose: () => void;
  children: ReactNode;
}

/** Dialog shell: traps focus while mounted, then returns it to where it came from. */
export function Modal({
  id,
  title,
  icon,
  closeLabel,
  closeTitle,
  maxWidthClass,
  onClose,
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const getFocusable = () =>
      Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.offsetParent !== null
      );

    (getFocusable()[0] || dialog).focus();

    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = getFocusable();
      const first = items[0] || dialog;
      const last = items[items.length - 1] || dialog;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    dialog.addEventListener('keydown', trapTab);
    return () => {
      dialog.removeEventListener('keydown', trapTab);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="modal-scrim fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-3 dark:bg-black/60 sm:p-6"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        data-testid={id}
        className={`flex max-h-[86vh] w-full flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-[#FAF9F7] shadow-[0_24px_64px_rgba(0,0,0,0.2)] outline-none dark:border-white/[0.12] dark:bg-[#141416] dark:shadow-[0_24px_64px_rgba(0,0,0,0.6)] ${maxWidthClass}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-3.5 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            {icon}
            <span
              id={`${id}-title`}
              className="text-[15px] font-semibold tracking-[-0.015em] text-[#18181B] dark:text-[#F5F5F7]"
            >
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            title={closeTitle}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-black/[0.05] text-[#52525B] transition-colors hover:bg-black/[0.1] hover:text-[#18181B] dark:bg-white/[0.08] dark:text-[#A1A1AA] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
