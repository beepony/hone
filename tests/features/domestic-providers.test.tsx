import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SettingsView } from '../../src/components/SettingsView';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
  mergeBuiltInProviders,
} from '../../src/constants/presets';
import type { PersistedState, ProviderConfig } from '../../src/types';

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

describe('Feature: Domestic no-proxy providers & Settings layout adaptation', () => {
  it('includes SiliconFlow, Volcengine, DashScope, and Zhipu BigModel in DEFAULT_PROVIDERS', () => {
    const ids = DEFAULT_PROVIDERS.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining(['siliconflow', 'volcengine', 'dashscope', 'zhipu'])
    );

    const byId = Object.fromEntries(DEFAULT_PROVIDERS.map((p) => [p.id, p]));
    expect(byId.siliconflow.baseUrl).toBe('https://api.siliconflow.cn/v1');
    expect(byId.volcengine.baseUrl).toBe('https://ark.cn-beijing.volces.com/api/v3');
    expect(byId.dashscope.baseUrl).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1');
    expect(byId.zhipu.baseUrl).toBe('https://open.bigmodel.cn/api/paas/v4');

    for (const id of ['siliconflow', 'volcengine', 'dashscope', 'zhipu']) {
      expect(byId[id].protocol).toBe('openai_compatible');
      expect(byId[id].models.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('merges newly added built-in providers into legacy saved provider lists without losing custom entries', () => {
    const legacySaved: ProviderConfig[] = [
      {
        id: 'deepseek',
        name: 'DeepSeek',
        protocol: 'openai_compatible',
        baseUrl: 'https://api.deepseek.com/v1',
        models: ['deepseek-chat'],
        enabled: true,
        hasApiKey: true,
      },
      {
        id: 'custom_internal',
        name: '公司内部网关',
        protocol: 'openai_compatible',
        baseUrl: 'https://llm.internal/v1',
        models: ['internal-pro'],
        enabled: true,
      },
    ];

    const { providers, added } = mergeBuiltInProviders(legacySaved);
    expect(added).toBe(true);
    expect(providers[0].id).toBe('deepseek');
    expect(providers[0].hasApiKey).toBe(true);
    expect(providers[1].id).toBe('custom_internal');
    expect(providers.map((p) => p.id)).toEqual(
      expect.arrayContaining(['siliconflow', 'volcengine', 'dashscope', 'zhipu'])
    );

    const secondPass = mergeBuiltInProviders(providers);
    expect(secondPass.added).toBe(false);
    expect(secondPass.providers.length).toBe(providers.length);
  });

  it('renders scrollable region-filtered provider list and allows selecting each domestic provider', async () => {
    const user = userEvent.setup();
    const onChangeState = vi.fn().mockResolvedValue(undefined);
    render(<SettingsView state={makeState()} onChangeState={onChangeState} />);

    const listScroll = screen.getByTestId('provider-list-scroll');
    const filterBar = screen.getByTestId('provider-region-filter');
    const editorCard = screen.getByTestId('provider-editor-card');

    // Filter to 国内直连
    await user.click(within(filterBar).getByRole('button', { name: '国内直连' }));
    expect(within(listScroll).getByRole('button', { name: /硅基流动/ })).toBeInTheDocument();
    expect(within(listScroll).getByRole('button', { name: /火山引擎/ })).toBeInTheDocument();
    expect(within(listScroll).getByRole('button', { name: /阿里云百炼/ })).toBeInTheDocument();
    expect(within(listScroll).getByRole('button', { name: /智谱 BigModel/ })).toBeInTheDocument();
    expect(within(listScroll).queryByRole('button', { name: /OpenAI/ })).not.toBeInTheDocument();

    // Select 硅基流动 and verify editor updates
    await user.click(within(listScroll).getByRole('button', { name: /硅基流动/ }));
    expect(within(editorCard).getByText('硅基流动 (SiliconFlow)')).toBeInTheDocument();
    expect(
      within(editorCard).getByDisplayValue('https://api.siliconflow.cn/v1')
    ).toBeInTheDocument();

    // Select 智谱 BigModel and verify editor updates
    await user.click(within(listScroll).getByRole('button', { name: /智谱 BigModel/ }));
    expect(within(editorCard).getByText('智谱 BigModel')).toBeInTheDocument();
    expect(
      within(editorCard).getByDisplayValue('https://open.bigmodel.cn/api/paas/v4')
    ).toBeInTheDocument();

    // Switch to 国际/本地 filter
    await user.click(within(filterBar).getByRole('button', { name: '国际/本地' }));
    expect(within(listScroll).getByRole('button', { name: /OpenAI/ })).toBeInTheDocument();
    expect(within(listScroll).queryByRole('button', { name: /硅基流动/ })).not.toBeInTheDocument();

    // Switch polish_fast route to dashscope
    const providerSelect = screen.getByLabelText('实时润色提供商');
    await user.selectOptions(providerSelect, 'dashscope');
    expect(onChangeState).toHaveBeenCalledWith(
      expect.objectContaining({
        routes: expect.objectContaining({
          polish_fast: expect.objectContaining({
            providerId: 'dashscope',
            modelId: 'qwen-turbo',
          }),
        }),
      })
    );
  });
});
