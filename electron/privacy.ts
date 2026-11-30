export interface MaskContext {
  maskedText: string;
  replacements: Array<{ placeholder: string; original: string }>;
}

export interface PrivacyMasker {
  mask: (input: string) => string;
  restore: (text: string) => string;
  replacements: Array<{ placeholder: string; original: string }>;
}

const SENSITIVE_PATTERNS: Array<{ regex: RegExp; prefix: string }> = [
  { regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, prefix: 'EMAIL' },
  { regex: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, prefix: 'IP' },
  {
    regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{20,})\b/g,
    prefix: 'SECRET',
  },
];

export function createPrivacyMasker(enabled: boolean): PrivacyMasker {
  const replacements: Array<{ placeholder: string; original: string }> = [];
  const counters: Record<string, number> = {};
  const usedPlaceholders = new Set<string>();

  const mask = (input: string): string => {
    if (!enabled || !input) return input;
    let masked = input;
    for (const { regex, prefix } of SENSITIVE_PATTERNS) {
      const pattern = new RegExp(regex.source, regex.flags);
      masked = masked.replace(pattern, (match) => {
        const existing = replacements.find((r) => r.original === match);
        if (existing) return existing.placeholder;
        let idx = (counters[prefix] || 0) + 1;
        let placeholder = `[${prefix}_${idx}]`;
        while (usedPlaceholders.has(placeholder) || input.includes(placeholder) || masked.includes(placeholder)) {
          idx += 1;
          placeholder = `[${prefix}_${idx}]`;
        }
        counters[prefix] = idx;
        usedPlaceholders.add(placeholder);
        replacements.push({ placeholder, original: match });
        return placeholder;
      });
    }
    return masked;
  };

  const restore = (text: string): string => {
    if (!enabled || !text || replacements.length === 0) return text;
    return restoreSensitiveText(text, replacements);
  };

  return { mask, restore, replacements };
}

export function maskSensitiveText(input: string, enabled: boolean): MaskContext {
  const masker = createPrivacyMasker(enabled);
  return { maskedText: masker.mask(input), replacements: masker.replacements };
}

export function restoreSensitiveText(text: string, replacements: Array<{ placeholder: string; original: string }>): string {
  let restored = text;
  for (const item of replacements) {
    restored = restored.split(item.placeholder).join(item.original);
  }
  return restored;
}
