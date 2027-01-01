import { useCallback, useEffect, useMemo, useState } from 'react';
import { honeBridge } from '../services/bridge';
import { normalizeExpressionKey, type UpsertExpressionInput } from '../utils/expressionBank';
import { applyStateChange, type CorpusMutation } from '../utils/stateSync';
import type { PersistedState } from '../types';

export function mutateCorpus(mutation: CorpusMutation): void {
  void honeBridge.mutateCorpus(mutation);
}

export function saveExpression(input: UpsertExpressionInput): void {
  mutateCorpus({ type: 'save-expression', input });
}

export function saveExplanationExpression(item: Omit<UpsertExpressionInput, 'sourceType'>): void {
  saveExpression({ ...item, sourceType: 'explanation' });
}

/** The main process owns the state; windows hold a copy and patch it from its broadcasts. */
export function useAppState() {
  const [state, setState] = useState<PersistedState | null>(null);

  const refreshState = useCallback(async () => {
    setState(await honeBridge.getState());
  }, []);

  useEffect(() => {
    void refreshState();
    return honeBridge.onStateChange((change) => {
      setState((previous) => previous && applyStateChange(previous, change));
    });
  }, [refreshState]);

  const expressions = state?.expressions;
  const savedExpressionKeys = useMemo(
    () => new Set((expressions || []).map((item) => normalizeExpressionKey(item.expression))),
    [expressions]
  );

  return { state, refreshState, savedExpressionKeys };
}
