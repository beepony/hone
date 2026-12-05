import { ChevronDown, FileText, Languages, Reply, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getToneMeta } from '../i18n';
import { useI18n } from '../i18n/I18nProvider';
import type { ToneKey } from '../types';

const TONE_ORDER: ToneKey[] = ['natural', 'polite', 'formal', 'concise'];

interface CapsuleBarProps {
  recommendedTone?: ToneKey;
  onSelectTone: (tone: ToneKey) => void;
  onSelectReply: () => void;
  onSelectSummarize: () => void;
  onSelectTranslate: () => void;
  onClose: () => void;
  onMenuOpenChange?: (open: boolean) => void;
}

export function CapsuleBar({
  recommendedTone = 'natural',
  onSelectTone,
  onSelectReply,
  onSelectSummarize,
  onSelectTranslate,
  onClose,
  onMenuOpenChange,
}: CapsuleBarProps) {
  const [toneMenuOpen, setToneMenuOpen] = useState(false);
  const { locale, t } = useI18n();

  const setOpen = (next: boolean) => {
    setToneMenuOpen(next);
    onMenuOpenChange?.(next);
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setToneMenuOpen(true);
        onMenuOpenChange?.(true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setToneMenuOpen(false);
        onMenuOpenChange?.(false);
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        onSelectTone(TONE_ORDER[Number(e.key) - 1]);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        onSelectReply();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSelectSummarize();
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        onSelectTranslate();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, onMenuOpenChange, onSelectReply, onSelectSummarize, onSelectTone, onSelectTranslate]);

  return (
    <div className="flex flex-col items-center">
      {/* Minimalist Frosted Capsule Pill */}
      <div className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.08] bg-white/95 px-1.5 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.14),0_2px_6px_rgba(0,0,0,0.06)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-[#1E1E22]/95 dark:shadow-[0_12px_32px_rgba(0,0,0,0.55),0_2px_8px_rgba(0,0,0,0.35)]">
        <div
          onMouseEnter={() => setOpen(true)}
          className={`inline-flex items-center rounded-full transition-all ${
            toneMenuOpen
              ? 'bg-[#1D1D1F] text-white shadow-sm dark:bg-[#F4F4F5] dark:text-[#111113]'
              : 'text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#F4F4F5] dark:hover:bg-white/[0.1]'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTone(recommendedTone)}
            title={t('capsule.polishTitle')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-l-full py-1.5 pl-3 pr-1.5 text-[12.5px] font-medium"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{t('mode.polish')}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(!toneMenuOpen);
            }}
            aria-label={t('capsule.selectToneAria')}
            aria-expanded={toneMenuOpen}
            aria-haspopup="menu"
            title={t('capsule.selectToneTitle')}
            className={`inline-flex items-center justify-center rounded-r-full py-1.5 pl-1 pr-2.5 transition ${
              toneMenuOpen
                ? 'hover:bg-white/15 dark:hover:bg-black/10'
                : 'hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
            }`}
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                toneMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08] dark:bg-white/[0.1]" />

        <button
          type="button"
          onMouseEnter={() => setOpen(false)}
          onClick={onSelectTranslate}
          title={t('capsule.translateTitle')}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.06] dark:text-[#F4F4F5] dark:hover:bg-white/[0.1]"
        >
          <Languages className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#A1A1AA]" />
          <span>{t('mode.translate')}</span>
        </button>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08] dark:bg-white/[0.1]" />

        <button
          type="button"
          onMouseEnter={() => setOpen(false)}
          onClick={onSelectReply}
          title={t('capsule.replyTitle')}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.06] dark:text-[#F4F4F5] dark:hover:bg-white/[0.1]"
        >
          <Reply className="h-3.5 w-3.5 shrink-0 text-[#0071E3] dark:text-[#0A84FF]" />
          <span>{t('mode.reply')}</span>
        </button>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08] dark:bg-white/[0.1]" />

        <button
          type="button"
          onMouseEnter={() => setOpen(false)}
          onClick={onSelectSummarize}
          title={t('capsule.summarizeTitle')}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12.5px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.06] dark:text-[#F4F4F5] dark:hover:bg-white/[0.1]"
        >
          <FileText className="h-3.5 w-3.5 shrink-0 text-[#6E6E73] dark:text-[#A1A1AA]" />
          <span>{t('mode.summarize')}</span>
        </button>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08] dark:bg-white/[0.1]" />

        <button
          type="button"
          onClick={onClose}
          title={t('capsule.closeTitle')}
          aria-label={t('capsule.closeAria')}
          className="rounded-full p-1.5 text-[#86868B] transition hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#A1A1AA] dark:hover:bg-white/[0.1] dark:hover:text-[#F4F4F5]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 4-Tone Submenu */}
      {toneMenuOpen && (
        <div
          role="menu"
          aria-label={t('capsule.toneMenuAria')}
          className="apple-popover mt-2 w-[324px] overflow-hidden rounded-2xl p-1.5"
        >
          {TONE_ORDER.map((tone) => {
            const meta = getToneMeta(locale, tone);
            const isRec = tone === recommendedTone;
            return (
              <button
                key={tone}
                type="button"
                role="menuitem"
                onClick={() => onSelectTone(tone)}
                className="group flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#0071E3] hover:text-white"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold tracking-tight text-[#1D1D1F] group-hover:text-white dark:text-[#F4F4F5]">
                      {meta.label}
                    </span>
                    {meta.showSubLabel && (
                      <span className="text-[12px] text-[#6E6E73] group-hover:text-white/85 dark:text-[#A1A1AA]">
                        {meta.localizedLabel}
                      </span>
                    )}
                    {isRec && (
                      <span className="rounded-full bg-[#0071E3]/10 px-1.5 py-0.5 text-[10.5px] font-medium text-[#0071E3] group-hover:bg-white/20 group-hover:text-white dark:bg-[#0A84FF]/20 dark:text-[#60A5FA]">
                        {t('capsule.recommended')}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[#86868B] group-hover:text-white/75 dark:text-[#A1A1AA]">
                    {meta.desc}
                  </div>
                </div>
                <span className="kbd-cap shrink-0 group-hover:border-white/30 group-hover:bg-white/20 group-hover:text-white">
                  {meta.shortcut}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
