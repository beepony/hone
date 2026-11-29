import { BarChart3, Check, Copy, Loader2, Sparkles, Target } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ISSUE_TAG_LABELS, TONE_META } from '../constants/presets';
import { retouchBridge } from '../services/bridge';
import type { PolishRecord, ReviewReport } from '../types';

interface ReviewViewProps {
  records: PolishRecord[];
  reports: ReviewReport[];
  onReportGenerated: (report: ReviewReport) => void;
}

export function ReviewView({ records, reports, onReportGenerated }: ReviewViewProps) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedExpr, setCopiedExpr] = useState<string | null>(null);

  const stats = useMemo(() => {
    const tagCounts: Record<string, number> = {};
    const toneCounts: Record<string, number> = {};
    const polishRecords = records.filter((r) => !r.recordType || r.recordType === 'polish');
    for (const r of polishRecords) {
      toneCounts[r.adoptedTone] = (toneCounts[r.adoptedTone] || 0) + 1;
      for (const t of r.issueTags) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      }
    }
    const topTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const topTone = Object.entries(toneCounts).sort((a, b) => b[1] - a[1])[0];
    return { topTags, topTone };
  }, [records]);

  const latestReport = reports[0] || null;

  const handleGenerate = async () => {
    setError(null);
    setGenerating(true);
    try {
      const report = await retouchBridge.generateReview();
      onReportGenerated(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (text: string) => {
    await retouchBridge.copyText(text);
    setCopiedExpr(text);
    setTimeout(() => setCopiedExpr(null), 1600);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight text-[#1D1D1F]">
            英文表达复盘与成长洞察
          </h2>
          <p className="mt-0.5 text-[13px] text-[#6E6E73]">
            基于你的真实润色语料，找出高频中式表达习惯并提炼专属职场句式库
          </p>
        </div>

        <button
          type="button"
          disabled={generating || records.length === 0}
          onClick={() => void handleGenerate()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0071E3] px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-[#0077ED] disabled:opacity-40"
        >
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>{generating ? '正在生成深度复盘…' : '一键生成复盘报告'}</span>
        </button>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="apple-card rounded-2xl bg-white p-4">
          <div className="text-[12px] text-[#86868B]">累计写作语料</div>
          <div className="mt-1 text-[26px] font-semibold tracking-tight text-[#1D1D1F]">
            {records.length}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73]">仅统计个人润色记录</div>
        </div>

        <div className="apple-card rounded-2xl bg-white p-4">
          <div className="text-[12px] text-[#86868B]">最常用口吻</div>
          <div className="mt-1 text-[22px] font-semibold tracking-tight text-[#1D1D1F]">
            {stats.topTone
              ? TONE_META[stats.topTone[0] as keyof typeof TONE_META]?.label || stats.topTone[0]
              : '—'}
          </div>
          <div className="mt-1 text-[11.5px] text-[#6E6E73]">
            {stats.topTone ? `占比 ${Math.round((stats.topTone[1] / records.length) * 100)}%` : '暂无数据'}
          </div>
        </div>

        <div className="apple-card rounded-2xl bg-white p-4">
          <div className="text-[12px] text-[#86868B]">高频问题分布</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {stats.topTags.length > 0 ? (
              stats.topTags.map(([tag, count]) => (
                <span
                  key={tag}
                  className="rounded-full bg-[#F5F5F7] px-2.5 py-0.5 text-[11.5px] font-medium text-[#424245]"
                >
                  {ISSUE_TAG_LABELS[tag] || tag} · {count}
                </span>
              ))
            ) : (
              <span className="text-[12px] text-[#AEAEB2]">待积累语料</span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-700">
          生成失败：{error}
        </div>
      )}

      {!latestReport ? (
        <div className="apple-card flex flex-col items-center justify-center rounded-2xl bg-white py-14 text-center">
          <BarChart3 className="h-9 w-9 text-[#0071E3]/70" />
          <p className="mt-3 text-[14.5px] font-medium text-[#1D1D1F]">
            点击右上角「一键生成复盘报告」
          </p>
          <p className="mt-1 max-w-md text-[12.5px] text-[#6E6E73]">
            系统会分析你的历史原文与采纳表达，总结高频中式写作习惯，并沉淀属于你的 IT/运维地道职场句式库。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-[12px] text-[#86868B]">
            <span>
              最新报告：{latestReport.periodLabel} · {latestReport.modelUsed}
            </span>
            <span>{new Date(latestReport.createdAt).toLocaleString('zh-CN')}</span>
          </div>

          {/* Top Issues */}
          <div className="apple-card space-y-3 rounded-2xl bg-white p-5">
            <h3 className="text-[15px] font-semibold text-[#1D1D1F]">高频写作问题诊断</h3>
            <div className="space-y-3">
              {latestReport.topIssues.map((issue, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-black/[0.06] bg-[#F5F5F7]/65 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-semibold text-[#1D1D1F]">
                      {idx + 1}. {issue.title}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-medium text-[#6E6E73]">
                      出现 {issue.count} 次
                    </span>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-[1.6] text-[#424245]">
                    {issue.diagnosisZh}
                  </p>
                  {issue.examples.map((ex, eIdx) => (
                    <div
                      key={eIdx}
                      className="mt-2.5 space-y-1 rounded-lg bg-white px-3 py-2.5 text-[12.5px]"
                    >
                      <p className="text-rose-600/90 line-through">{ex.original}</p>
                      <p className="font-medium text-emerald-700">→ {ex.revised}</p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Personal Phrasebook */}
          <div className="apple-card space-y-3 rounded-2xl bg-white p-5">
            <h3 className="text-[15px] font-semibold text-[#1D1D1F]">个人地道句式库（Phrasebook）</h3>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {latestReport.phrasebook.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#F5F5F7]/55 p-3.5"
                >
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#0071E3]">
                      {item.scenario}
                    </span>
                    <p className="mt-1.5 text-[13px] font-medium text-[#1D1D1F]">
                      {item.expression}
                    </p>
                    <p className="mt-1 text-[11.5px] text-[#6E6E73]">{item.tipZh}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.expression)}
                    className="shrink-0 rounded-lg p-1.5 text-[#6E6E73] transition hover:bg-white hover:text-[#1D1D1F]"
                  >
                    {copiedExpr === item.expression ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Next Week Focus */}
          <div className="apple-card rounded-2xl border-[#0071E3]/20 bg-[#0071E3]/[0.04] p-5">
            <div className="mb-2 flex items-center gap-1.5 text-[14px] font-semibold text-[#0071E3]">
              <Target className="h-4 w-4" />
              <span>下一阶段改进重点</span>
            </div>
            <ul className="space-y-1.5 text-[13px] leading-[1.6] text-[#1D1D1F]">
              {latestReport.nextFocus.map((f, i) => (
                <li key={i} className="flex gap-2">
                  <span className="font-semibold text-[#0071E3]">{i + 1}.</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
