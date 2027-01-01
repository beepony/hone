import type { PopoverWorkspaceSnapshot } from '../types';

export function hasMeaningfulPopoverSnapshot(
  snapshot: PopoverWorkspaceSnapshot | null | undefined
): snapshot is PopoverWorkspaceSnapshot {
  if (!snapshot) return false;
  return Boolean(
    snapshot.inputText.trim() ||
      snapshot.replyIntent.trim() ||
      snapshot.polishResult ||
      snapshot.replyResult ||
      snapshot.summarizeResult ||
      snapshot.translateResult
  );
}
