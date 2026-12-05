import type { ModelRoute, ProviderConfig } from '../types';

export interface FallbackCandidate {
  provider: ProviderConfig;
  apiKey: string;
  model: string;
  temperature: number;
}

export function isKeylessLocalProvider(provider: ProviderConfig): boolean {
  return provider.id === 'ollama' || provider.protocol === 'github_copilot';
}

export function isConfiguredActiveProvider(
  provider: ProviderConfig,
  hasStoredApiKey?: boolean
): boolean {
  if (provider.enabled === false) return false;
  if (!provider.models || provider.models.length === 0) return false;
  const hasKey = hasStoredApiKey !== undefined ? hasStoredApiKey : Boolean(provider.hasApiKey);
  if (hasKey) return true;
  return isKeylessLocalProvider(provider) && provider.connectionStatus === 'ok';
}

function statusRank(status: ProviderConfig['connectionStatus']): number {
  if (status === 'ok') return 0;
  if (status === 'error') return 2;
  return 1;
}

export function getOrderedActiveProviders(
  providers: ProviderConfig[],
  priorityIds?: string[]
): ProviderConfig[] {
  const active = providers.filter((provider) => isConfiguredActiveProvider(provider));
  const priorityMap = new Map<string, number>();
  (priorityIds || []).forEach((id, index) => {
    if (!priorityMap.has(id)) {
      priorityMap.set(id, index);
    }
  });
  const providerIndexMap = new Map<string, number>();
  providers.forEach((provider, index) => {
    providerIndexMap.set(provider.id, index);
  });

  return [...active].sort((left, right) => {
    const leftPriority = priorityMap.get(left.id);
    const rightPriority = priorityMap.get(right.id);
    const leftHasPriority = leftPriority !== undefined;
    const rightHasPriority = rightPriority !== undefined;

    if (leftHasPriority && rightHasPriority) {
      return leftPriority - rightPriority;
    }
    if (leftHasPriority) return -1;
    if (rightHasPriority) return 1;

    const statusDiff = statusRank(left.connectionStatus) - statusRank(right.connectionStatus);
    if (statusDiff !== 0) return statusDiff;

    return (providerIndexMap.get(left.id) ?? 0) - (providerIndexMap.get(right.id) ?? 0);
  });
}

export function moveProviderPriority(
  orderedIds: string[],
  providerId: string,
  direction: 'up' | 'down'
): string[] {
  const currentIndex = orderedIds.indexOf(providerId);
  if (currentIndex === -1) return [...orderedIds];
  const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= orderedIds.length) return [...orderedIds];
  const next = [...orderedIds];
  const [moved] = next.splice(currentIndex, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function reorderProviderPriority(
  orderedIds: string[],
  sourceId: string,
  targetId: string
): string[] {
  if (sourceId === targetId) return [...orderedIds];
  const sourceIndex = orderedIds.indexOf(sourceId);
  const targetIndex = orderedIds.indexOf(targetId);
  if (sourceIndex === -1 || targetIndex === -1) return [...orderedIds];
  const next = [...orderedIds];
  const [moved] = next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function buildOrderedFallbackCandidates(params: {
  providers: ProviderConfig[];
  route: ModelRoute;
  providerPriority?: string[];
  getApiKey: (providerId: string) => string;
}): FallbackCandidate[] {
  const { providers, route, providerPriority, getApiKey } = params;
  const primaryId = route.providerId;
  const priorityMap = new Map<string, number>();
  (providerPriority || []).forEach((id, index) => {
    if (!priorityMap.has(id)) {
      priorityMap.set(id, index);
    }
  });

  const runnable: Array<{
    candidate: FallbackCandidate;
    tier: number;
    priorityIndex: number;
    statusOrder: number;
    providerIndex: number;
  }> = [];

  providers.forEach((provider, providerIndex) => {
    if (provider.enabled === false) return;
    const apiKey = getApiKey(provider.id);
    const keylessLocal = isKeylessLocalProvider(provider);
    const isPrimary = provider.id === primaryId;

    const canRun =
      Boolean(apiKey) ||
      (keylessLocal && (isPrimary || provider.connectionStatus === 'ok'));
    if (!canRun) return;

    const model =
      isPrimary && route.modelId
        ? route.modelId
        : provider.models[0] || route.modelId;
    if (!model) return;

    const isError = provider.connectionStatus === 'error';
    let tier: number;
    if (isPrimary && !isError) {
      tier = 0;
    } else if (!isError) {
      tier = 1;
    } else if (isPrimary) {
      tier = 2;
    } else {
      tier = 3;
    }

    const explicitPriority = priorityMap.get(provider.id);
    runnable.push({
      candidate: {
        provider,
        apiKey,
        model,
        temperature: route.temperature,
      },
      tier,
      priorityIndex: explicitPriority !== undefined ? explicitPriority : Number.MAX_SAFE_INTEGER,
      statusOrder: statusRank(provider.connectionStatus),
      providerIndex,
    });
  });

  runnable.sort((left, right) => {
    if (left.tier !== right.tier) return left.tier - right.tier;
    if (left.priorityIndex !== right.priorityIndex) {
      return left.priorityIndex - right.priorityIndex;
    }
    if (left.statusOrder !== right.statusOrder) {
      return left.statusOrder - right.statusOrder;
    }
    return left.providerIndex - right.providerIndex;
  });

  return runnable.map((item) => item.candidate);
}
