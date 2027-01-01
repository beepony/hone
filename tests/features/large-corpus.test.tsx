import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from '../../src/components/Modal';
import { buildRecordBlocks, filterRecords, sortRecordsForDisplay } from '../../src/utils/corpusList';
import type { PolishRecord } from '../../src/types';

const makeRecords = (count: number): PolishRecord[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `r${index}`,
    createdAt: new Date(2026, 5, 1, 12, 0, -index * 600).toISOString(),
    sourceApp: 'Slack',
    originalText: `original ${index}`,
    adoptedText: `adopted ${index}`,
    adoptedTone: 'natural',
    oneLineTip: '',
    issueTags: [],
    modelUsed: 'test',
    isStarred: index % 10 === 0,
  }));

describe('Feature: large corpus list', () => {
  it('splits records into small blocks without losing or reordering any', () => {
    const sorted = sortRecordsForDisplay(makeRecords(5000).reverse(), 'zh-CN');
    const blocks = buildRecordBlocks(sorted, 'zh-CN');
    expect(Math.max(...blocks.map((block) => block.records.length))).toBeLessThanOrEqual(15);
    expect(blocks.flatMap((block) => block.records)).toEqual(sorted);
    expect(sorted[0].id).toBe('r0');
    expect(new Set(blocks.map((block) => block.key)).size).toBe(blocks.length);
  });

  it('combines search, type, and starred filters', () => {
    const matches = filterRecords(makeRecords(100), {
      query: ' ADOPTED 1',
      type: 'polish',
      onlyStarred: true,
    });
    expect(matches.map((record) => record.id)).toEqual(['r10']);
  });
});

describe('Feature: LazyBlock', () => {
  let notify: (entry: Partial<IntersectionObserverEntry>) => void;
  const disconnect = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          notify = (entry) => callback([entry]);
        }
        observe() {}
        disconnect = disconnect;
      }
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('unmounts off-screen content, keeps its height, and cleans up its observer', async () => {
    const { LazyBlock } = await import('../../src/components/LazyBlock');
    const { container, unmount } = render(
      <LazyBlock estimatedHeight={300}>{() => <p>row</p>}</LazyBlock>
    );
    const block = container.firstElementChild as HTMLElement;
    expect(screen.queryByText('row')).toBeNull();
    expect(block.style.height).toBe('300px');

    act(() => notify({ isIntersecting: true }));
    expect(screen.getByText('row')).toBeInTheDocument();

    act(() =>
      notify({ isIntersecting: false, boundingClientRect: { height: 412 } as DOMRectReadOnly })
    );
    expect(screen.queryByText('row')).toBeNull();
    expect(block.style.height).toBe('412px');

    unmount();
    expect(disconnect).toHaveBeenCalled();
  });
});

describe('Feature: Modal', () => {
  it('closes on Escape and returns focus to the control that opened it', async () => {
    const onClose = vi.fn();
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    const { unmount } = render(
      <Modal id="sample" title="Sample" closeLabel="Close" maxWidthClass="" onClose={onClose}>
        <input aria-label="field" />
      </Modal>
    );
    expect(screen.getByRole('dialog', { name: 'Sample' })).toContainElement(
      document.activeElement as HTMLElement
    );
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
