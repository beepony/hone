import { BookOpen, Copy, Check, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { EXPLANATION_CATEGORY_LABELS } from '../constants/presets';
import type { ExplanationResult } from '../types';
import { retouchBridge } from '../services/bridge';

interface ExplanationCardProps {
  explanation?: ExplanationResult;
  loading?: boolean;
}

export function ExplanationCard({ explanation, loading }: ExplanationCardProps) {
  const [copiedPattern, setCopiedPattern] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/70 px-3.5 py-3 text-[13px] text-[#6E6E73]">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0071E3]" />
        <span>正在拆解语法、用词、句式与语气改动原因…</span>
      </div>
    );
  }

  if (!explanation) return null;

  const handleCopyPattern = async (pattern: string) => {
    await retouchBridge.copyText(pattern);
    setCopiedPattern(pattern);
    setTimeout(() => setCopiedPattern(null), 1600);
  };

  return (
    <div className="mt-3 space-y-3 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/75 p-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#1D1D1F]">
          <BookOpen className="h-3.5 w-3.5 text-[#0071E3]" />
          <span>为什么这样改更地道</span>
        </div>
        <span className="text-[11px] text-[#86868B]">{explanation.modelUsed}</span>
      </div>

      <div className="space-y-2.5">
        {explanation.items.map((item, idx) => {
          const badge = EXPLANATION_CATEGORY_LABELS[item.category] || {
            label: '表达优化',
            color: 'bg-slate-50 text-slate-700 border-slate-200',
          };
          return (
            <div
              key={idx}
              className="rounded-lg border border-black/[0.05] bg-white/95 px-3 py-2.5"
            >
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${badge.color}`}
                >
                  {badge.label}
                </span>
                {item.originalSpan && (
                  <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[12px] text-rose-600 line-through">
                    {item.originalSpan}
                  </span>
                )}
                {item.originalSpan && item.revisedSpan && (
                  <span className="text-[11px] text-[#86868B]">→</span>
                )}
                {item.revisedSpan && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[12px] font-medium text-emerald-700">
                    {item.revisedSpan}
                  </span>
                )}
              </div>
              <p className="text-[12.5px] leading-[1.6] text-[#424245]">{item.whyZh}</p>
            </div>
          );
        })}
      </div>

      {explanation.reusablePatterns.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="text-[11.5px] font-medium text-[#6E6E73]">可复用句式模板</div>
          {explanation.reusablePatterns.map((p, idx) => (
            <div
              key={idx}
              className="flex items-start justify-between gap-2 rounded-lg border border-black/[0.05] bg-white/90 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="font-mono text-[12px] text-[#1D1D1F]">{p.pattern}</p>
                <p className="mt-0.5 text-[11.5px] text-[#6E6E73]">{p.usageZh}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyPattern(p.pattern)}
                className="shrink-0 rounded-md p-1 text-[#6E6E73] transition hover:bg-black/[0.05] hover:text-[#1D1D1F]"
                title="复制模板"
              >
                {copiedPattern === p.pattern ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
