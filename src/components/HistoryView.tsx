import { BookOpen, Clock, FileText, Languages, Reply, Search, Sparkles, Star, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ISSUE_TAG_LABELS, TONE_META } from '../constants/presets';
import type { PolishRecord, PopoverMode } from '../types';
import { DiffView } from './DiffView';
import { ExplanationCard } from './ExplanationCard';
import { ClearInputButton } from './ClearInputButton';

interface HistoryViewProps {
  records: PolishRecord[];
  onToggleStar: (id: string) => void;
  onDelete: (id: string) => void;
}

type TypeFilter = 'all' | PopoverMode;

const RECORD_TYPE_META: Record<
  PopoverMode,
  { label: string; badgeClass: string; icon: typeof Sparkles }
> = {
  polish: {
    label: '润色',
    badgeClass: 'bg-[#0071E3]/10 text-[#0071E3]',
    icon: Sparkles,
  },
  reply: {
    label: '快回',
    badgeClass: 'bg-emerald-50 text-emerald-700',
    icon: Reply,
  },
  translate: {
    label: '翻译',
    badgeClass: 'bg-violet-50 text-violet-700',
    icon: Languages,
  },
  summarize: {
    label: '总结',
    badgeClass: 'bg-amber-50 text-amber-800',
    icon: FileText,
  },
};

function formatDateGroupLabel(isoDate: string): string {
  const date = new Date(isoDate);
  const now = new Date();
  const todayKey = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetKey = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((todayKey - targetKey) / 86400000);
  const dateStr = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  if (diffDays === 0) return `今天 · ${dateStr}`;
  if (diffDays === 1) return `昨天 · ${dateStr}`;
  return dateStr;
}

function getDateDayKey(isoDate: string): string {
  const d = new Date(isoDate);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatTimeHm(isoDate: string): string {
  const d = new Date(isoDate);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function HistoryView({ records, onToggleStar, onDelete }: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const res = { all: records.length, polish: 0, reply: 0, translate: 0, summarize: 0 };
    for (const rec of records) {
      const type: PopoverMode = rec.recordType || 'polish';
      res[type] += 1;
    }
    return res;
  }, [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...records]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((rec) => {
        const recType: PopoverMode = rec.recordType || 'polish';
        if (onlyStarred && !rec.isStarred) return false;
        if (typeFilter !== 'all' && recType !== typeFilter) return false;
        if (!q) return true;
        return (
          rec.originalText.toLowerCase().includes(q) ||
          rec.adoptedText.toLowerCase().includes(q) ||
          rec.oneLineTip.toLowerCase().includes(q) ||
          rec.sourceApp.toLowerCase().includes(q)
        );
      });
  }, [records, query, typeFilter, onlyStarred]);

  const timelineGroups = useMemo(() => {
    const groups: Array<{ dayKey: string; label: string; items: PolishRecord[] }> = [];
    for (const rec of filtered) {
      const dayKey = getDateDayKey(rec.createdAt);
      const last = groups[groups.length - 1];
      if (last && last.dayKey === dayKey) {
        last.items.push(rec);
      } else {
        groups.push({
          dayKey,
          label: formatDateGroupLabel(rec.createdAt),
          items: [rec],
        });
      }
    }
    return groups;
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight text-[#1D1D1F]">
            个人写作语料库
          </h2>
          <p className="mt-0.5 text-[13px] text-[#6E6E73]">
            按加入时间线沉淀你的润色、翻译与总结记录，共 {records.length} 条
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#86868B]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索原文、结果或应用…"
              className="w-56 rounded-full border border-black/[0.08] bg-white py-1.5 pr-7 pl-8 text-[12.5px] text-[#1D1D1F] placeholder:text-[#AEAEB2] focus:border-[#0071E3] focus:outline-none"
            />
            <ClearInputButton visible={Boolean(query)} onClick={() => setQuery('')} />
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
        {(
          [
            { key: 'all', label: '全部' },
            { key: 'polish', label: '润色' },
            { key: 'reply', label: '快回' },
            { key: 'translate', label: '翻译' },
            { key: 'summarize', label: '总结' },
          ] as Array<{ key: TypeFilter; label: string }>
        ).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTypeFilter(key)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-medium transition ${
              typeFilter === key
                ? 'bg-[#1D1D1F] text-white'
                : 'bg-white text-[#6E6E73] ring-1 ring-black/[0.07] hover:text-[#1D1D1F]'
            }`}
          >
            <span>{label}</span>
            <span
              className={`text-[11px] ${
                typeFilter === key ? 'text-white/70' : 'text-[#71717A]'
              }`}
            >
              {counts[key]}
            </span>
          </button>
        ))}
      </div>

      {timelineGroups.length === 0 ? (
        <div className="apple-card rounded-2xl p-10 text-center text-[13.5px] text-[#86868B]">
          暂无匹配的语料记录
        </div>
      ) : (
        <div className="space-y-5">
          {timelineGroups.map((group) => (
            <section key={group.dayKey} className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <Clock className="h-3.5 w-3.5 text-[#71717A]" />
                <span className="text-[12px] font-semibold text-[#52525B]">{group.label}</span>
                <span className="text-[11px] text-[#71717A]">({group.items.length})</span>
                <div className="h-px flex-1 bg-black/[0.055]" />
              </div>

              <div className="relative space-y-3 border-l border-black/[0.07] pl-4">
                {group.items.map((rec) => {
                  const recType: PopoverMode = rec.recordType || 'polish';
                  const typeMeta = RECORD_TYPE_META[recType];
                  const TypeIcon = typeMeta.icon;
                  const isOpen = expandedId === rec.id;

                  return (
                    <div key={rec.id} className="apple-card relative rounded-2xl bg-white p-4">
                      <span className="absolute top-5 -left-[21px] h-2 w-2 rounded-full bg-[#18181B]/30 ring-4 ring-[#FAF9F7]" />

                      <div className="mb-2.5 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${typeMeta.badgeClass}`}
                          >
                            <TypeIcon className="h-3 w-3" />
                            <span>{typeMeta.label}</span>
                          </span>
                          {(recType === 'polish' || recType === 'reply') && TONE_META[rec.adoptedTone] && (
                            <span className="rounded-full bg-black/[0.045] px-2 py-0.5 text-[11px] text-[#52525B]">
                              {TONE_META[rec.adoptedTone].label}
                            </span>
                          )}
                          <span className="rounded-full bg-black/[0.04] px-2.5 py-0.5 text-[11px] text-[#6E6E73]">
                            {rec.sourceApp}
                          </span>
                          {recType === 'polish' &&
                            rec.issueTags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-md bg-[#F5F5F7] px-2 py-0.5 text-[11px] text-[#6E6E73]"
                              >
                                {ISSUE_TAG_LABELS[tag] || tag}
                              </span>
                            ))}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-[#AEAEB2]">
                            {formatTimeHm(rec.createdAt)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onToggleStar(rec.id)}
                            className="rounded-lg p-1.5 text-[#86868B] transition hover:bg-black/[0.04]"
                            title="收藏"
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

                      {recType === 'polish' ? (
                        <>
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
                          {isOpen && rec.explanation && (
                            <ExplanationCard explanation={rec.explanation} />
                          )}
                        </>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="rounded-xl bg-[#F5F5F7]/75 px-3 py-2 text-[12.5px] leading-[1.6] text-[#6E6E73]">
                            <div className="mb-0.5 text-[10.5px] font-medium text-[#71717A]">
                              原文
                            </div>
                            <p className="line-clamp-3 whitespace-pre-wrap">{rec.originalText}</p>
                          </div>
                          <div className="whitespace-pre-wrap text-[13.5px] leading-[1.68] text-[#1D1D1F]">
                            {rec.adoptedText}
                          </div>
                          {rec.oneLineTip && (recType === 'translate' || recType === 'reply') && (
                            <div className="text-[11.5px] text-[#86868B]">{rec.oneLineTip}</div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
