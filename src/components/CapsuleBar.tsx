import { ChevronDown, FileText, Languages, Reply, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TONE_META } from '../constants/presets';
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

  const setOpen = (next: boolean) => {
    setToneMenuOpen(next);
    onMenuOpenChange?.(next);
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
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
  }, [onClose, onSelectReply, onSelectSummarize, onSelectTone, onSelectTranslate]);

  return (
    <div className="flex flex-col items-center">
      {/* Minimalist Frosted Capsule Pill */}
      <div className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.08] bg-white/95 px-1.5 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.14),0_2px_6px_rgba(0,0,0,0.06)] backdrop-blur-xl">
        <button
          type="button"
          onClick={() => onSelectTone(recommendedTone)}
          onMouseEnter={() => setOpen(true)}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-all ${
            toneMenuOpen
              ? 'bg-[#1D1D1F] text-white shadow-sm'
              : 'text-[#1D1D1F] hover:bg-black/[0.06]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>润色</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${
              toneMenuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08]" />

        <button
          type="button"
          onMouseEnter={() => setOpen(false)}
          onClick={onSelectReply}
          title="语境快回 (R)"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.06]"
        >
          <Reply className="h-3.5 w-3.5 text-[#0071E3]" />
          <span>快回</span>
        </button>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08]" />

        <button
          type="button"
          onMouseEnter={() => setOpen(false)}
          onClick={onSelectSummarize}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.06]"
        >
          <FileText className="h-3.5 w-3.5 text-[#6E6E73]" />
          <span>总结</span>
        </button>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08]" />

        <button
          type="button"
          onMouseEnter={() => setOpen(false)}
          onClick={onSelectTranslate}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.06]"
        >
          <Languages className="h-3.5 w-3.5 text-[#6E6E73]" />
          <span>翻译</span>
        </button>

        <span className="mx-0.5 h-4 w-[1px] bg-black/[0.08]" />

        <button
          type="button"
          onClick={onClose}
          title="关闭 (Esc)"
          className="rounded-full p-1.5 text-[#86868B] transition hover:bg-black/[0.06] hover:text-[#1D1D1F]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 4-Tone Submenu */}
      {toneMenuOpen && (
        <div className="apple-popover mt-2 w-[312px] overflow-hidden rounded-2xl p-1.5">
          {TONE_ORDER.map((tone) => {
            const meta = TONE_META[tone];
            const isRec = tone === recommendedTone;
            return (
              <button
                key={tone}
                type="button"
                onClick={() => onSelectTone(tone)}
                className="group flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-[#0071E3] hover:text-white"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold tracking-tight text-[#1D1D1F] group-hover:text-white">
                      {meta.label}
                    </span>
                    <span className="text-[12px] text-[#6E6E73] group-hover:text-white/85">
                      {meta.zh}
                    </span>
                    {isRec && (
                      <span className="rounded-full bg-[#0071E3]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#0071E3] group-hover:bg-white/20 group-hover:text-white">
                        推荐
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#86868B] group-hover:text-white/75">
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
