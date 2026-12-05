import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsView } from '../../src/components/SettingsView';
import {
  DEFAULT_GLOSSARY,
  DEFAULT_PROVIDERS,
  DEFAULT_ROUTES,
  DEFAULT_SETTINGS,
  SEED_RECORDS,
} from '../../src/constants/presets';
import { I18nProvider } from '../../src/i18n/I18nProvider';
import { honeBridge } from '../../src/services/bridge';
import type { PersistedState } from '../../src/types';
import {
  buildOrderedFallbackCandidates,
  getOrderedActiveProviders,
  moveProviderPriority,
  reorderProviderPriority,
} from '../../src/utils/providerPriority';

function makeState(overrides?: Partial<PersistedState>): PersistedState {
  return {
    providers: DEFAULT_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    routes: {
      polish_fast: { ...DEFAULT_ROUTES.polish_fast },
      polish_explain: { ...DEFAULT_ROUTES.polish_explain },
      summarize_translate: { ...DEFAULT_ROUTES.summarize_translate },
      weekly_review: { ...DEFAULT_ROUTES.weekly_review },
    },
    glossary: [...DEFAULT_GLOSSARY],
    records: [...SEED_RECORDS],
    reports: [],
    settings: { ...DEFAULT_SETTINGS },
    ...overrides,
  };
}

function StatefulSettingsHarness({
  initialState,
  onStateChange,
}: {
  initialState: PersistedState;
  onStateChange?: (next: PersistedState) => void;
}) {
  const [state, setState] = useState<PersistedState>(initialState);
  return (
    <I18nProvider locale="zh-CN">
      <SettingsView
        state={state}
        onChangeState={async (next) => {
          setState(next);
          onStateChange?.(next);
        }}
      />
    </I18nProvider>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Feature: Fetched models auto-sync to Task Model Routing & fallback priority ordering', () => {
  it('immediately syncs fetched DashScope models to routing dropdowns without requiring Save Config', async () => {
    const fetchedModels = [
      'qwen4-35b-a3b',
      'glm-5.4',
      'ZHIPU/GLM-5.4',
      'stepfun/step-2-16k',
      'qwen-turbo',
      'qwen-max',
    ];
    vi.spyOn(honeBridge, 'fetchModels').mockResolvedValue({
      ok: true,
      models: fetchedModels,
      message: `成功拉取 ${fetchedModels.length} 个可用模型`,
    });

    const initialState = makeState({
      providers: DEFAULT_PROVIDERS.map((p) =>
        p.id === 'dashscope'
          ? { ...p, models: [...p.models], hasApiKey: true, connectionStatus: 'ok' }
          : { ...p, models: [...p.models] }
      ),
      routes: {
        polish_fast: {
          ...DEFAULT_ROUTES.polish_fast,
          providerId: 'dashscope',
          modelId: 'qwen-turbo',
        },
        polish_explain: {
          ...DEFAULT_ROUTES.polish_explain,
          providerId: 'dashscope',
          modelId: 'qwen-long',
        },
        summarize_translate: {
          ...DEFAULT_ROUTES.summarize_translate,
          providerId: 'dashscope',
          modelId: 'qwen-long',
        },
        weekly_review: { ...DEFAULT_ROUTES.weekly_review },
      },
    });

    const onStateChange = vi.fn();
    render(<StatefulSettingsHarness initialState={initialState} onStateChange={onStateChange} />);

    // Select DashScope in provider list
    const listScroll = screen.getByTestId('provider-list-scroll');
    fireEvent.click(within(listScroll).getByText('阿里云百炼 (DashScope)'));

    // Before fetching, routing dropdown only has the 4 preset DashScope models
    const fastModelSelect = screen.getByLabelText('实时润色模型') as HTMLSelectElement;
    expect(Array.from(fastModelSelect.options).map((o) => o.value)).toEqual([
      'qwen-turbo',
      'qwen-plus',
      'qwen-max',
      'qwen-long',
    ]);

    // Click "拉取最新模型" without clicking "保存配置"
    fireEvent.click(screen.getByRole('button', { name: /拉取最新模型/ }));

    await waitFor(() => {
      expect(Array.from(fastModelSelect.options).map((o) => o.value)).toEqual(fetchedModels);
    });

    // Valid existing model (qwen-turbo) is preserved, while removed model (qwen-long) falls back to first fetched model
    expect(fastModelSelect.value).toBe('qwen-turbo');
    const explainModelSelect = screen.getByLabelText('详细纠错解析模型') as HTMLSelectElement;
    expect(explainModelSelect.value).toBe('qwen4-35b-a3b');
    expect(onStateChange).toHaveBeenCalled();
  });

  it('displays only configured active providers in priority list and supports reordering + applying #1 to all tasks', async () => {
    const initialState = makeState({
      providers: DEFAULT_PROVIDERS.map((p) => {
        if (p.id === 'deepseek') {
          return { ...p, models: [...p.models], hasApiKey: true, connectionStatus: 'ok' };
        }
        if (p.id === 'dashscope') {
          return { ...p, models: ['qwen4-35b-a3b', 'qwen-turbo'], hasApiKey: true, connectionStatus: 'ok' };
        }
        if (p.id === 'zhipu') {
          return { ...p, models: [...p.models], hasApiKey: true, connectionStatus: 'untested' };
        }
        return { ...p, models: [...p.models], hasApiKey: false, connectionStatus: 'untested' };
      }),
    });

    let latestState = initialState;
    render(
      <StatefulSettingsHarness
        initialState={initialState}
        onStateChange={(next) => {
          latestState = next;
        }}
      />
    );

    const priorityList = screen.getByTestId('provider-priority-list');
    const items = within(priorityList).getAllByTestId(/^provider-priority-item-/);
    expect(items.map((el) => el.getAttribute('data-testid'))).toEqual([
      'provider-priority-item-deepseek',
      'provider-priority-item-dashscope',
      'provider-priority-item-zhipu',
    ]);

    // Move DashScope up to #1
    fireEvent.click(screen.getByTestId('priority-up-dashscope'));

    await waitFor(() => {
      expect(latestState.providerPriority).toEqual(['dashscope', 'deepseek', 'zhipu']);
    });
    const updatedItems = within(screen.getByTestId('provider-priority-list')).getAllByTestId(
      /^provider-priority-item-/
    );
    expect(updatedItems.map((el) => el.getAttribute('data-testid'))).toEqual([
      'provider-priority-item-dashscope',
      'provider-priority-item-deepseek',
      'provider-priority-item-zhipu',
    ]);

    // Apply #1 (DashScope) as primary for all tasks
    fireEvent.click(screen.getByTestId('apply-top-priority-btn'));
    await waitFor(() => {
      expect(latestState.routes.polish_fast.providerId).toBe('dashscope');
      expect(latestState.routes.polish_explain.providerId).toBe('dashscope');
      expect(latestState.routes.summarize_translate.providerId).toBe('dashscope');
      expect(latestState.routes.weekly_review.providerId).toBe('dashscope');
    });
  });

  it('builds fallback candidates strictly following configured providerPriority order', () => {
    const providers = DEFAULT_PROVIDERS.map((p) => {
      if (p.id === 'deepseek') {
        return { ...p, models: ['deepseek-v4-flash'], hasApiKey: true, connectionStatus: 'ok' as const };
      }
      if (p.id === 'dashscope') {
        return { ...p, models: ['qwen4-35b-a3b'], hasApiKey: true, connectionStatus: 'ok' as const };
      }
      if (p.id === 'zhipu') {
        return { ...p, models: ['glm-4-flash'], hasApiKey: true, connectionStatus: 'untested' as const };
      }
      if (p.id === 'openai') {
        return { ...p, models: ['gpt-4o-mini'], hasApiKey: true, connectionStatus: 'ok' as const };
      }
      return { ...p, models: [...p.models], hasApiKey: false, connectionStatus: 'untested' as const };
    });

    const keys: Record<string, string> = {
      deepseek: 'sk-ds',
      dashscope: 'sk-dash',
      zhipu: 'sk-zhipu',
      openai: 'sk-oa',
    };

    // User sets priority: DashScope (#1) -> Zhipu (#2, even though untested) -> DeepSeek (#3) -> OpenAI (#4)
    const candidates = buildOrderedFallbackCandidates({
      providers,
      route: {
        taskType: 'polish_fast',
        providerId: 'dashscope',
        modelId: 'qwen4-35b-a3b',
        temperature: 0.3,
      },
      providerPriority: ['dashscope', 'zhipu', 'deepseek', 'openai'],
      getApiKey: (id) => keys[id] || '',
    });

    expect(candidates.map((c) => c.provider.id)).toEqual([
      'dashscope',
      'zhipu',
      'deepseek',
      'openai',
    ]);

    // If a task explicitly routes to OpenAI, OpenAI is tried first, then fallback follows providerPriority
    const customTaskCandidates = buildOrderedFallbackCandidates({
      providers,
      route: {
        taskType: 'weekly_review',
        providerId: 'openai',
        modelId: 'gpt-4o-mini',
        temperature: 0.4,
      },
      providerPriority: ['dashscope', 'zhipu', 'deepseek', 'openai'],
      getApiKey: (id) => keys[id] || '',
    });

    expect(customTaskCandidates.map((c) => c.provider.id)).toEqual([
      'openai',
      'dashscope',
      'zhipu',
      'deepseek',
    ]);

    // Pure reorder helpers work as expected
    expect(moveProviderPriority(['dashscope', 'deepseek', 'zhipu'], 'zhipu', 'up')).toEqual([
      'dashscope',
      'zhipu',
      'deepseek',
    ]);
    expect(reorderProviderPriority(['dashscope', 'deepseek', 'zhipu'], 'zhipu', 'dashscope')).toEqual([
      'zhipu',
      'dashscope',
      'deepseek',
    ]);
    expect(
      getOrderedActiveProviders(providers, ['zhipu', 'dashscope']).map((p) => p.id)
    ).toEqual(['zhipu', 'dashscope', 'deepseek', 'openai']);
  });
});
