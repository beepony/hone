import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { AppLocale } from '../types';
import { DEFAULT_LOCALE, normalizeLocale, translate, type MessageKey } from './index';

interface I18nContextValue {
  locale: AppLocale;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
}

const defaultContextValue: I18nContextValue = {
  locale: DEFAULT_LOCALE,
  t: (key, params) => translate(DEFAULT_LOCALE, key, params),
};

const I18nContext = createContext<I18nContextValue>(defaultContextValue);

export function I18nProvider({
  locale,
  children,
}: {
  locale?: AppLocale;
  children: ReactNode;
}) {
  const normalized = normalizeLocale(locale);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = normalized;
    }
  }, [normalized]);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale: normalized,
      t: (key, params) => translate(normalized, key, params),
    }),
    [normalized]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
