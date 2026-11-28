import { diffWords } from 'diff';

interface DiffViewProps {
  original: string;
  revised: string;
  className?: string;
}

export function DiffView({ original, revised, className = '' }: DiffViewProps) {
  const parts = diffWords(original, revised);

  return (
    <p className={`text-[15px] leading-[1.7] text-[#18181B] ${className}`}>
      {parts.map((part, idx) => {
        if (part.removed) {
          return (
            <span
              key={idx}
              className="mx-0.5 rounded-[5px] bg-[#FEF3F2] px-1.5 py-0.5 text-[#B42318]/85 line-through decoration-[#F04438]/55"
            >
              {part.value}
            </span>
          );
        }
        if (part.added) {
          return (
            <span
              key={idx}
              className="mx-0.5 rounded-[5px] bg-[#ECFDF3] px-1.5 py-0.5 font-medium text-[#067647]"
            >
              {part.value}
            </span>
          );
        }
        return <span key={idx}>{part.value}</span>;
      })}
    </p>
  );
}
