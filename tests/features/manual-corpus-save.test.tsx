import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HonePanel } from '../../src/components/HonePanel';
import { honeBridge } from '../../src/services/bridge';

const savedCount = async () => (await honeBridge.getState()).records.length;

describe('Feature: results enter the corpus only on request', () => {
  beforeEach(() => {
    vi.spyOn(honeBridge, 'copyText').mockResolvedValue({ ok: true });
  });

  it('does not save when copying or pressing Enter, and saves once on click', async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(honeBridge, 'saveRecord');
    const before = await savedCount();
    render(<HonePanel variant="playground" />);
    await screen.findByTestId('polish-result-stage');

    await user.click(screen.getByRole('button', { name: '复制' }));
    await waitFor(() => expect(honeBridge.copyText).toHaveBeenCalledTimes(1));
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(window, { key: 'Enter' });
    await waitFor(() => expect(honeBridge.copyText).toHaveBeenCalledTimes(2));
    expect(save).not.toHaveBeenCalled();
    expect(await savedCount()).toBe(before);

    await user.click(screen.getByRole('button', { name: '加入语料库' }));
    expect(await screen.findByRole('button', { name: '已入语料库' })).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(1);
    expect(await savedCount()).toBe(before + 1);
  });

  it('does not save when replacing the original text from the popover', async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(honeBridge, 'saveRecord');
    const replace = vi
      .spyOn(honeBridge, 'replaceText')
      .mockResolvedValue({ replaced: true, fallbackCopied: false });
    render(<HonePanel variant="popover" />);
    await user.click(await screen.findByRole('button', { name: '润色' }));
    fireEvent.change(await screen.findByRole('textbox'), {
      target: { value: 'We has finish the migration.' },
    });
    await user.click(screen.getAllByRole('button', { name: '润色' }).at(-1)!);
    await screen.findByTestId('polish-result-stage', {}, { timeout: 4000 });

    await user.click(screen.getByRole('button', { name: /替换原文/ }));
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(save).not.toHaveBeenCalled();
  });
});
