import { diffArrays, diffWords } from 'diff';
import { memo } from 'react';

interface DiffViewProps {
  original: string;
  revised: string;
  className?: string;
}

const CJK_REGEX = /[\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

export interface DiffPart {
  value: string;
  added?: boolean;
  removed?: boolean;
}

const wordSegmenter = new Intl.Segmenter(undefined, { granularity: 'word' });

function tokenizeMultilingual(text: string): string[] {
  return Array.from(wordSegmenter.segment(text), (item) => item.segment);
}

export function computeTextDiff(original: string, revised: string): DiffPart[] {
  if (CJK_REGEX.test(original) || CJK_REGEX.test(revised)) {
    return diffArrays(tokenizeMultilingual(original), tokenizeMultilingual(revised)).map(
      (part) => ({
        value: part.value.join(''),
        added: part.added,
        removed: part.removed,
      })
    );
  }

  return diffWords(original, revised).map((part) => ({
    value: part.value,
    added: part.added,
    removed: part.removed,
  }));
}

export const DiffView = memo(function DiffView({ original, revised, className = '' }: DiffViewProps) {
  if (!revised.trim()) {
    return (
      <p className={`text-[16px] leading-[1.72] text-[#18181B] dark:text-[#F4F4F5] ${className}`}>
        {original}
      </p>
    );
  }
  const parts = computeTextDiff(original, revised);

  return (
    <p className={`text-[16px] leading-[1.72] text-[#18181B] dark:text-[#F4F4F5] ${className}`}>
      {parts.map((part, idx) => {
        if (part.removed) {
          return (
            <span
              key={idx}
              className="mx-0.5 rounded-[5px] bg-[#FEF3F2] px-1.5 py-0.5 text-[#B42318]/85 line-through decoration-[#F04438]/55 dark:bg-rose-500/20 dark:text-rose-300 dark:decoration-rose-400/70"
            >
              {part.value}
            </span>
          );
        }
        if (part.added) {
          return (
            <span
              key={idx}
              className="mx-0.5 rounded-[5px] bg-[#ECFDF3] px-1.5 py-0.5 font-medium text-[#067647] dark:bg-emerald-500/20 dark:text-emerald-300"
            >
              {part.value}
            </span>
          );
        }
        return <span key={idx}>{part.value}</span>;
      })}
    </p>
  );
});
