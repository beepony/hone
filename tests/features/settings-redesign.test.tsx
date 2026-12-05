import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsView } from '../../src/components/SettingsView';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
  stripLegacyDefaultGlossary,
} from '../../src/constants/presets';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import type { GlossaryTerm, PersistedState } from '../../src/types';

function makeState(overrides?: Partial<PersistedState>): PersistedState {
  return {
    providers: DEFAULT_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    routes: { ...DEFAULT_ROUTES },
    glossary: [...DEFAULT_GLOSSARY],
    records: [...SEED_RECORDS],
    reports: [],
    settings: { ...DEFAULT_SETTINGS },
    ...overrides,
  };
}

describe('Feature: Settings typography unification, contextual privacy notes & Work Context cleanup', () => {
  it('uses unified 15px semibold headings across all 5 settings sections including General Preferences', () => {
    const onChangeState = vi.fn().mockResolvedValue(undefined);
    render(
      <I18nProvider locale="zh-CN">
        <SettingsView state={makeState()} onChangeState={onChangeState} />
      </I18nProvider>
    );

    const headings = screen.getAllByTestId('settings-section-heading');
    expect(headings).toHaveLength(5);
    expect(headings.map((el) => el.textContent?.trim())).toEqual([
      '全局快捷键与常规偏好',
      '模型提供商管理',
      '分场景模型路由',
      '职业语境',
      '版本与更新',
    ]);

    for (const heading of headings) {
      expect(heading.tagName).toBe('H3');
      expect(heading.className).toContain('text-[15px]');
      expect(heading.className).toContain('font-semibold');
      expect(heading.className).toContain('text-[#1D1D1F]');
    }

    // General Preferences and Task Routing descriptions both use unified 12.5px #6E6E73 styling
    const generalDesc = screen.getByText('选择浅色、深色或跟随系统外观自动切换');
    const routingDesc = screen.getByText('拆解语法、用词、句式与语气原因');
    expect(generalDesc.className).toContain('text-[12.5px]');
    expect(generalDesc.className).toContain('text-[#6E6E73]');
    expect(routingDesc.className).toContain('text-[12.5px]');
    expect(routingDesc.className).toContain('text-[#6E6E73]');
  });

  it('places API key privacy note inside Model Providers and corpus privacy note inside Work Context', () => {
    const onChangeState = vi.fn().mockResolvedValue(undefined);
    render(
      <I18nProvider locale="zh-CN">
        <SettingsView state={makeState()} onChangeState={onChangeState} />
      </I18nProvider>
    );

    // Standalone combined top privacy note is removed
    expect(
      screen.queryByText(
        'API Key 仅保存在本机受限目录（仅当前用户可读），所有语料仅保存在本机'
      )
    ).not.toBeInTheDocument();

    const editorCard = screen.getByTestId('provider-editor-card');
    const apiKeyNote = within(editorCard).getByTestId('settings-apikey-privacy-note');
    expect(apiKeyNote).toHaveTextContent('API Key 仅保存在本机受限目录（仅当前用户可读）');

    const workContextCard = screen.getByTestId('settings-work-context-card');
    const corpusNote = within(workContextCard).getByTestId('settings-corpus-privacy-note');
    expect(corpusNote).toHaveTextContent('个人语境与所有润色语料仅保存在本机');

    // Protocol badge renders human-readable localized label instead of raw snake_case
    const protocolBadge = within(editorCard).getByTestId('provider-protocol-badge');
    expect(protocolBadge).toHaveTextContent('OpenAI 兼容协议');
    expect(protocolBadge.textContent).not.toContain('openai_compatible');
  });

  it('removes default IT/Ops glossary terms and cleans legacy defaults without touching custom terms', () => {
    expect(DEFAULT_GLOSSARY).toEqual([]);

    const onChangeState = vi.fn().mockResolvedValue(undefined);
    render(
      <I18nProvider locale="zh-CN">
        <SettingsView state={makeState()} onChangeState={onChangeState} />
      </I18nProvider>
    );

    expect(screen.queryByText(/IT\/运维术语保护表/)).not.toBeInTheDocument();
    expect(screen.queryByText('P1 Incident')).not.toBeInTheDocument();
    expect(screen.queryByText('Rollback')).not.toBeInTheDocument();
    expect(screen.queryByText('Store Ops')).not.toBeInTheDocument();
    expect(screen.queryByText('添加术语')).not.toBeInTheDocument();

    // Migration helper removes only legacy built-in g1..g8 IT/Ops entries and preserves user-defined terms
    const legacySavedGlossary: GlossaryTerm[] = [
      { id: 'g1', term: 'P1 Incident', note: '保留英文原词', enabled: true },
      { id: 'g3', term: 'Rollback', note: '回滚操作，保持英文', enabled: true },
      { id: 'g7', term: 'Store Ops', note: '门店运营团队', enabled: true },
      { id: 'custom-1', term: 'Hone', note: '产品名', enabled: true },
    ];
    expect(stripLegacyDefaultGlossary(legacySavedGlossary)).toEqual([
      { id: 'custom-1', term: 'Hone', note: '产品名', enabled: true },
    ]);
  });
});
