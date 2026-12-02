import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { CapsuleBar } from '../../src/components/CapsuleBar';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { ThemeProvider } from '../../src/theme/ThemeProvider';
import {
  buildExplanationPrompts,
  buildPolishPrompts,
  buildReviewPrompts,
  buildSummarizePrompts,
  buildTranslatePrompts,
} from '../../electron/prompts';
import {
  detectTranslationDirection,
  generateDemoExplanation,
  generateDemoPolish,
  generateDemoSummarize,
  generateDemoTranslate,
} from '../../electron/llm';
import type { AppLocale } from '../../src/types';

interface MockMediaQueryList {
  matches: boolean;
  media: string;
  onchange: ((ev: MediaQueryListEvent) => void) | null;
  addEventListener: (type: string, cb: (ev: MediaQueryListEvent) => void) => void;
  removeEventListener: (type: string, cb: (ev: MediaQueryListEvent) => void) => void;
  addListener: (cb: (ev: MediaQueryListEvent) => void) => void;
  removeListener: (cb: (ev: MediaQueryListEvent) => void) => void;
  dispatchChange: (nextMatches: boolean) => void;
}

function createMatchMediaMock(initialDark = false): MockMediaQueryList {
  const listeners = new Set<(ev: MediaQueryListEvent) => void>();
  const mql: MockMediaQueryList = {
    matches: initialDark,
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (_type, cb) => listeners.add(cb),
    removeEventListener: (_type, cb) => listeners.delete(cb),
    addListener: (cb) => listeners.add(cb),
    removeListener: (cb) => listeners.delete(cb),
    dispatchChange: (nextMatches: boolean) => {
      mql.matches = nextMatches;
      const ev = { matches: nextMatches, media: mql.media } as MediaQueryListEvent;
      listeners.forEach((cb) => cb(ev));
    },
  };
  return mql;
}

describe('Feature: Multilingual UI (zh-CN / en / ja / ko) & Dark Mode', () => {
  let originalMatchMedia: typeof window.matchMedia;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.lang = '';
    originalMatchMedia = window.matchMedia;
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('switches across zh-CN, en, ja, and ko from the main header and persists across views', async () => {
    const user = userEvent.setup();
    render(<App />);

    await screen.findByTestId('language-switcher');
    expect(screen.getByTestId('language-switcher')).toHaveTextContent('中');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(screen.getByRole('button', { name: '工作台' })).toBeInTheDocument();

    // Switch to English
    await user.click(screen.getByTestId('language-switcher'));
    await user.click(screen.getByTestId('language-option-en'));
    await waitFor(() => {
      expect(screen.getByTestId('language-switcher')).toHaveTextContent('EN');
      expect(document.documentElement.lang).toBe('en');
      expect(screen.getByRole('button', { name: 'Studio' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Library' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
    });
    const modeBarEn = screen.getByTestId('mode-segmented-control');
    expect(within(modeBarEn).getByRole('button', { name: 'Polish' })).toBeInTheDocument();
    expect(within(modeBarEn).getByRole('button', { name: 'Translate' })).toBeInTheDocument();
    expect(within(modeBarEn).getByRole('button', { name: 'Reply' })).toBeInTheDocument();
    expect(within(modeBarEn).getByRole('button', { name: 'Summary' })).toBeInTheDocument();

    // Switch to Japanese
    await user.click(screen.getByTestId('language-switcher'));
    await user.click(screen.getByTestId('language-option-ja'));
    await waitFor(() => {
      expect(screen.getByTestId('language-switcher')).toHaveTextContent('日');
      expect(document.documentElement.lang).toBe('ja');
      expect(screen.getByRole('button', { name: 'ワーク' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '履歴' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '振り返り' })).toBeInTheDocument();
    });

    // Switch to Korean
    await user.click(screen.getByTestId('language-switcher'));
    await user.click(screen.getByTestId('language-option-ko'));
    await waitFor(() => {
      expect(screen.getByTestId('language-switcher')).toHaveTextContent('한');
      expect(document.documentElement.lang).toBe('ko');
      expect(screen.getByRole('button', { name: '작업실' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '기록' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '회고' })).toBeInTheDocument();
    });

    // Verify persisted in localStorage
    const saved = JSON.parse(window.localStorage.getItem('hone_web_state_v1') || '{}');
    expect(saved.settings?.language).toBe('ko');

    // Open Settings and verify language selector reflects Korean and can switch back to English
    await user.click(screen.getByTestId('panel-settings-btn'));
    const settingsLang = await screen.findByTestId('settings-language-selector');
    expect(within(settingsLang).getByTestId('settings-lang-ko')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await user.click(within(settingsLang).getByTestId('settings-lang-en'));
    await waitFor(() => {
      expect(screen.getByTestId('language-switcher')).toHaveTextContent('EN');
      expect(document.documentElement.lang).toBe('en');
    });
  });

  it('renders localized CapsuleBar action labels across all 4 locales', () => {
    const expectedLabels: Record<AppLocale, string[]> = {
      'zh-CN': ['润色', '翻译', '快回', '总结'],
      en: ['Polish', 'Translate', 'Reply', 'Summary'],
      ja: ['推敲', '翻訳', '返信', '要約'],
      ko: ['다듬기', '번역', '답장', '요약'],
    };

    (Object.keys(expectedLabels) as AppLocale[]).forEach((locale) => {
      const { unmount } = render(
        <I18nProvider locale={locale}>
          <CapsuleBar
            recommendedTone="natural"
            onSelectTone={() => {}}
            onSelectReply={() => {}}
            onSelectSummarize={() => {}}
            onSelectTranslate={() => {}}
            onClose={() => {}}
          />
        </I18nProvider>
      );
      const labels = screen
        .getAllByRole('button')
        .map((btn) => btn.textContent?.trim())
        .filter(Boolean);
      expect(labels).toEqual(expectedLabels[locale]);
      unmount();
    });
  });

  it('switches dark / light / system theme via header & settings and reacts to matchMedia in system mode', async () => {
    const mql = createMatchMediaMock(false);
    window.matchMedia = vi.fn().mockImplementation(() => mql as unknown as MediaQueryList);

    const user = userEvent.setup();
    render(<App />);

    await screen.findByTestId('theme-switcher');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Switch to Dark via header
    await user.click(screen.getByTestId('theme-switcher'));
    await user.click(screen.getByTestId('theme-option-dark'));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(document.documentElement.dataset.theme).toBe('dark');
    });
    const savedDark = JSON.parse(window.localStorage.getItem('hone_web_state_v1') || '{}');
    expect(savedDark.settings?.theme).toBe('dark');

    // Switch to Light via header
    await user.click(screen.getByTestId('theme-switcher'));
    await user.click(screen.getByTestId('theme-option-light'));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
      expect(document.documentElement.dataset.theme).toBe('light');
    });

    // Open Settings and switch back to System
    await user.click(screen.getByTestId('panel-settings-btn'));
    const settingsTheme = await screen.findByTestId('settings-theme-selector');
    await user.click(within(settingsTheme).getByTestId('settings-theme-system'));
    await waitFor(() => {
      expect(within(settingsTheme).getByTestId('settings-theme-system')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
    });

    // Simulate OS switching to Dark Mode while in system mode
    act(() => {
      mql.dispatchChange(true);
    });
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    });

    // Simulate OS switching back to Light Mode
    act(() => {
      mql.dispatchChange(false);
    });
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });
  });

  it('ThemeProvider explicitly applies dark class even when system prefers light', () => {
    const mql = createMatchMediaMock(false);
    window.matchMedia = vi.fn().mockImplementation(() => mql as unknown as MediaQueryList);

    const { rerender } = render(
      <ThemeProvider theme="dark">
        <div>content</div>
      </ThemeProvider>
    );
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    rerender(
      <ThemeProvider theme="light">
        <div>content</div>
      </ThemeProvider>
    );
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('generates locale-aware AI prompts & demo outputs while keeping same-language polish rule', () => {
    const localeExpectations: Record<AppLocale, string> = {
      'zh-CN': 'Simplified Chinese',
      en: 'English',
      ja: 'Japanese',
      ko: 'Korean',
    };

    (Object.keys(localeExpectations) as AppLocale[]).forEach((locale) => {
      const langName = localeExpectations[locale];

      const polishPrompts = buildPolishPrompts({
        text: 'Please help check this issue today.',
        sourceApp: 'Slack',
        roleProfile: 'Engineer',
        glossary: [],
        tone: 'natural',
        locale,
      });
      expect(polishPrompts.system).toContain('NEVER translate');
      expect(polishPrompts.system).toContain(langName);

      const explainPrompts = buildExplanationPrompts({
        originalText: 'Please help check this.',
        adoptedText: 'Could you take a look at this?',
        adoptedTone: 'natural',
        locale,
      });
      expect(explainPrompts.system).toContain(langName);

      const sumPrompts = buildSummarizePrompts({
        text: 'Long email update about Q3 release timeline.',
        roleProfile: 'Engineer',
        glossary: [],
        locale,
      });
      expect(sumPrompts.system).toContain(langName);

      const reviewPrompts = buildReviewPrompts({
        records: [],
        roleProfile: 'Engineer',
        locale,
      });
      expect(reviewPrompts.system).toContain(langName);

      const demoPolish = generateDemoPolish('Please help check this.', 'Slack', undefined, 'natural', locale);
      expect(demoPolish.variants[0].tipZh.length).toBeGreaterThan(0);

      const demoExp = generateDemoExplanation(
        'Please help check this.',
        'Could you take a look at this?',
        'natural',
        locale
      );
      expect(demoExp.items.length).toBeGreaterThan(0);

      const demoSum = generateDemoSummarize('Update on release', locale);
      expect(demoSum.tldr.length).toBeGreaterThan(0);
    });

    // Translation direction detection by UI locale
    expect(detectTranslationDirection('Hello team, update attached.', 'zh-CN')).toBe('en_to_zh');
    expect(detectTranslationDirection('请帮我确认一下上线时间', 'zh-CN')).toBe('zh_to_en');
    expect(detectTranslationDirection('Hello team, update attached.', 'ja')).toBe('en_to_ja');
    expect(detectTranslationDirection('明日のリリース時間を確認してください', 'ja')).toBe('ja_to_en');
    expect(detectTranslationDirection('Hello team, update attached.', 'ko')).toBe('en_to_ko');
    expect(detectTranslationDirection('내일 배포 일정을 확인해 주세요', 'ko')).toBe('ko_to_en');
    expect(detectTranslationDirection('明日のリリース時間を確認してください', 'en')).toBe('ja_to_en');
    expect(detectTranslationDirection('내일 배포 일정을 확인해 주세요', 'en')).toBe('ko_to_en');
    expect(detectTranslationDirection('请帮我确认一下上线时间', 'en')).toBe('zh_to_en');
    expect(detectTranslationDirection('Привет команда', 'en')).toBe('auto_to_en');
    expect(detectTranslationDirection('Hello team, update attached.', 'en')).toBe('en_to_zh');

    const jaTransPrompts = buildTranslatePrompts({
      text: 'Hello team, update attached.',
      roleProfile: 'Engineer',
      glossary: [],
      direction: 'en_to_ja',
      locale: 'ja',
    });
    expect(jaTransPrompts.system).toContain('Japanese');

    const koDemoTrans = generateDemoTranslate('Hello team, update attached.', 'ko');
    expect(koDemoTrans.detectedDirection).toBe('en_to_ko');
  });
});
