import { BookOpen, Search, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ISSUE_TAG_LABELS, TONE_META } from '../constants/presets';
import type { PolishRecord, ToneKey } from '../types';
import { DiffView } from './DiffView';
import { ExplanationCard } from './ExplanationCard';

interface HistoryViewProps {
  records: PolishRecord[];
  onToggleStar: (id: string) => void;
  onDelete: (id: string) => void;
}

export function HistoryView({ records, onToggleStar, onDelete }: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [toneFilter, setToneFilter] = useState<ToneKey | 'all'>('all');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      if (onlyStarred && !rec.isStarred) return false;
      if (toneFilter !== 'all' && rec.adoptedTone !== toneFilter) return false;
      if (!q) return true;
      return (
        rec.originalText.toLowerCase().includes(q) ||
        rec.adoptedText.toLowerCase().includes(q) ||
        rec.oneLineTip.toLowerCase().includes(q) ||
        rec.sourceApp.toLowerCase().includes(q)
      );
    });
  }, [records, query, toneFilter, onlyStarred]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight text-[#1D1D1F]">
            个人写作语料库
          </h2>
          <p className="mt-0.5 text-[13px] text-[#6E6E73]">
            仅记录你自己的润色历史（总结与翻译自动隔离），共 {records.length} 条
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索原文、采纳文或应用…"
              className="w-56 rounded-full border border-black/[0.08] bg-white py-1.5 pr-3 pl-8 text-[12.5px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyStarred((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
              onlyStarred
                ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                : 'bg-white text-[#6E6E73] ring-1 ring-black/[0.08] hover:text-[#1D1D1F]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${onlyStarred ? 'fill-amber-500 text-amber-500' : ''}`} />
            <span>收藏</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['all', 'natural', 'polite', 'formal', 'concise'] as const).map((tone) => (
          <button
            key={tone}
            type="button"
            onClick={() => setToneFilter(tone)}
            className={`rounded-full px-3 py-1 text-[12px] font-medium transition ${
              toneFilter === tone
                ? 'bg-[#1D1D1F] text-white'
                : 'bg-white text-[#6E6E73] ring-1 ring-black/[0.07] hover:text-[#1D1D1F]'
            }`}
          >
            {tone === 'all' ? '全部口吻' : `${TONE_META[tone].label} · ${TONE_META[tone].zh}`}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="apple-card rounded-2xl p-10 text-center text-[13.5px] text-[#86868B]">
          暂无匹配的语料记录
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((rec) => {
            const isOpen = expandedId === rec.id;
            return (
              <div key={rec.id} className="apple-card rounded-2xl bg-white p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#0071E3]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0071E3]">
                      {TONE_META[rec.adoptedTone].label}
                    </span>
                    <span className="rounded-full bg-black/[0.045] px-2.5 py-0.5 text-[11px] text-[#6E6E73]">
                      {rec.sourceApp}
                    </span>
                    {rec.issueTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-[#F5F5F7] px-2 py-0.5 text-[11px] text-[#6E6E73]"
                      >
                        {ISSUE_TAG_LABELS[tag] || tag}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#AEAEB2]">
                      {new Date(rec.createdAt).toLocaleDateString('zh-CN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleStar(rec.id)}
                      className="rounded-lg p-1.5 text-[#86868B] transition hover:bg-black/[0.04]"
                      title="收藏地道表达"
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          rec.isStarred ? 'fill-amber-400 text-amber-500' : ''
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(rec.id)}
                      className="rounded-lg p-1.5 text-[#86868B] transition hover:bg-rose-50 hover:text-rose-600"
                      title="删除记录"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <DiffView original={rec.originalText} revised={rec.adoptedText} />

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-[12px] text-[#6E6E73]">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#0071E3]" />
                    <span>{rec.oneLineTip}</span>
                  </p>
                  {rec.explanation && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : rec.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-black/[0.045] px-2.5 py-1 text-[11.5px] font-medium text-[#1D1D1F] transition hover:bg-black/[0.08]"
                    >
                      <BookOpen className="h-3 w-3 text-[#0071E3]" />
                      <span>{isOpen ? '收起解析' : '查看详细解析'}</span>
                    </button>
                  )}
                </div>

                {isOpen && rec.explanation && <ExplanationCard explanation={rec.explanation} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
