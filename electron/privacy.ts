export interface MaskContext {
  maskedText: string;
  replacements: Array<{ placeholder: string; original: string }>;
}

export function maskSensitiveText(input: string, enabled: boolean): MaskContext {
  if (!enabled) {
    return { maskedText: input, replacements: [] };
  }

  const replacements: Array<{ placeholder: string; original: string }> = [];
  let masked = input;

  const applyPattern = (regex: RegExp, prefix: string) => {
    let index = 1;
    masked = masked.replace(regex, (match) => {
      const existing = replacements.find((r) => r.original === match);
      if (existing) return existing.placeholder;
      const placeholder = `[${prefix}_${index++}]`;
      replacements.push({ placeholder, original: match });
      return placeholder;
    });
  };

  applyPattern(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, 'EMAIL');
  applyPattern(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, 'IP');
  applyPattern(/\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{20,})\b/g, 'SECRET');

  return { maskedText: masked, replacements };
}

export function restoreSensitiveText(text: string, replacements: Array<{ placeholder: string; original: string }>): string {
  let restored = text;
  for (const item of replacements) {
    restored = restored.split(item.placeholder).join(item.original);
  }
  return restored;
}
