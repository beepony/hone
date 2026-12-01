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
      <div className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.08] bg-white/95 px-1.5 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.14),0_2px_6px_rgba(0,0,0,0.06)] backdrop-blur-xl">
        <div
          onMouseEnter={() => setOpen(true)}
          className={`inline-flex items-center rounded-full transition-all ${
            toneMenuOpen
              ? 'bg-[#1D1D1F] text-white shadow-sm'
              : 'text-[#1D1D1F] hover:bg-black/[0.06]'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTone(recommendedTone)}
            title="使用推荐口吻润色 (按 1–4 切换口吻)"
            className="inline-flex items-center gap-1.5 rounded-l-full py-1.5 pl-3.5 pr-1.5 text-[13px] font-medium"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>润色</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(!toneMenuOpen);
            }}
            aria-label="选择润色口吻"
            aria-expanded={toneMenuOpen}
            aria-haspopup="menu"
            title="选择润色口吻 (1–4 / ↓)"
            className={`inline-flex items-center justify-center rounded-r-full py-1.5 pl-1 pr-2.5 transition ${
              toneMenuOpen ? 'hover:bg-white/15' : 'hover:bg-black/[0.06]'
            }`}
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                toneMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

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
          title="长文总结 (S)"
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
          title="中英互译 (T)"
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
          aria-label="关闭浮窗"
          className="rounded-full p-1.5 text-[#86868B] transition hover:bg-black/[0.06] hover:text-[#1D1D1F]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 4-Tone Submenu */}
      {toneMenuOpen && (
        <div role="menu" aria-label="润色口吻选项" className="apple-popover mt-2 w-[312px] overflow-hidden rounded-2xl p-1.5">
          {TONE_ORDER.map((tone) => {
            const meta = TONE_META[tone];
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
