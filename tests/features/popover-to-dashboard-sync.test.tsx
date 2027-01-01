import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';
import { HonePanel } from '../../src/components/HonePanel';
import { honeBridge } from '../../src/services/bridge';
import type { CapturePayload, PolishResult, TranslateResult } from '../../src/types';

function makePolishResult(text: string): PolishResult {
  return {
    variants: [
      {
        tone: 'natural',
        text,
        tipZh: '更自然地道',
      },
    ],
    issueTags: ['naturalness'],
    modelUsed: 'test-model',
    recommendedTone: 'natural',
  };
}

function makeTranslateResult(translatedText: string): TranslateResult {
  return {
    detectedDirection: 'en-to-zh',
    translatedText,
    modelUsed: 'test-model',
  };
}

describe('Feature: Popover to main app workspace sync on Esc dismiss', () => {
  it('syncs shortcut polish input and result into the main app after pressing Esc without re-running polish', async () => {
    let capturedCallback: ((payload: CapturePayload) => void) | null = null;
    vi.spyOn(honeBridge, 'onCapturedText').mockImplementation((cb) => {
      capturedCallback = cb;
      return () => {};
    });
    const hidePopoverSpy = vi.spyOn(honeBridge, 'hidePopover').mockResolvedValue(undefined);
    const polishSpy = vi
      .spyOn(honeBridge, 'polish')
      .mockResolvedValue(makePolishResult('Could you please share the latest roadmap by Friday?'));

    render(
      <div>
        <div data-testid="popover-host">
          <HonePanel variant="popover" initialText="" />
        </div>
        <div data-testid="dashboard-host">
          <HonePanel variant="playground" />
        </div>
      </div>
    );

    await waitFor(() => expect(capturedCallback).not.toBeNull());

    act(() => {
      capturedCallback?.({
        text: 'Please send me newest roadmap before Friday.',
        sourceApp: 'Slack',
        mode: 'polish',
        stage: 'expanded',
      });
    });

    const popoverHost = screen.getByTestId('popover-host');
    const dashboardHost = screen.getByTestId('dashboard-host');

    await waitFor(() => {
      expect(within(popoverHost).getByTestId('polish-result-stage')).toHaveTextContent(
        'Could you please share the latest roadmap'
      );
    });

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => expect(hidePopoverSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(
        within(dashboardHost).getByPlaceholderText('输入或粘贴需要润色的原文…')
      ).toHaveValue('Please send me newest roadmap before Friday.');
      expect(within(dashboardHost).getByTestId('polish-result-stage')).toHaveTextContent(
        'Could you please share the latest roadmap'
      );
    });

    expect(polishSpy).toHaveBeenCalledTimes(1);
  });

  it('syncs shortcut translate mode and result to the main app on Esc', async () => {
    let capturedCallback: ((payload: CapturePayload) => void) | null = null;
    vi.spyOn(honeBridge, 'onCapturedText').mockImplementation((cb) => {
      capturedCallback = cb;
      return () => {};
    });
    const hidePopoverSpy = vi.spyOn(honeBridge, 'hidePopover').mockResolvedValue(undefined);
    const translateSpy = vi
      .spyOn(honeBridge, 'translate')
      .mockResolvedValue(makeTranslateResult('我们下周三同步一下发布进度。'));

    render(
      <div>
        <div data-testid="popover-host">
          <HonePanel variant="popover" initialText="" />
        </div>
        <div data-testid="dashboard-host">
          <HonePanel variant="playground" />
        </div>
      </div>
    );

    await waitFor(() => expect(capturedCallback).not.toBeNull());

    act(() => {
      capturedCallback?.({
        text: 'Let us sync on the release progress next Wednesday.',
        sourceApp: 'Mail',
        mode: 'translate',
        stage: 'expanded',
      });
    });

    const popoverHost = screen.getByTestId('popover-host');
    const dashboardHost = screen.getByTestId('dashboard-host');

    await waitFor(() => {
      expect(within(popoverHost).getByText('我们下周三同步一下发布进度。')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => expect(hidePopoverSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(
        within(dashboardHost).getByPlaceholderText('输入或粘贴需要总结或翻译的原文…')
      ).toHaveValue('Let us sync on the release progress next Wednesday.');
      expect(within(dashboardHost).getByText('我们下周三同步一下发布进度。')).toBeInTheDocument();
    });

    expect(translateSpy).toHaveBeenCalledTimes(1);
  });

  it('does not overwrite main app content when shortcut capture is empty and cancelled with Esc', async () => {
    let capturedCallback: ((payload: CapturePayload) => void) | null = null;
    vi.spyOn(honeBridge, 'onCapturedText').mockImplementation((cb) => {
      capturedCallback = cb;
      return () => {};
    });
    const hidePopoverSpy = vi.spyOn(honeBridge, 'hidePopover').mockResolvedValue(undefined);

    render(
      <div>
        <div data-testid="popover-host">
          <HonePanel variant="popover" initialText="" />
        </div>
        <div data-testid="dashboard-host">
          <HonePanel variant="playground" initialText="Keep my existing main window draft" />
        </div>
      </div>
    );

    await waitFor(() => expect(capturedCallback).not.toBeNull());

    act(() => {
      capturedCallback?.({
        text: '',
        sourceApp: 'Slack',
        mode: 'polish',
        stage: 'expanded',
        captureError: 'empty',
      });
    });

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => expect(hidePopoverSpy).toHaveBeenCalledTimes(1));
    const dashboardHost = screen.getByTestId('dashboard-host');
    expect(
      within(dashboardHost).getByPlaceholderText('输入或粘贴需要润色的原文…')
    ).toHaveValue('Keep my existing main window draft');
  });

  it('hydrates the latest popover snapshot when the main app mounts after popover dismissal', async () => {
    let capturedCallback: ((payload: CapturePayload) => void) | null = null;
    vi.spyOn(honeBridge, 'onCapturedText').mockImplementation((cb) => {
      capturedCallback = cb;
      return () => {};
    });
    vi.spyOn(honeBridge, 'hidePopover').mockResolvedValue(undefined);
    vi.spyOn(honeBridge, 'polish').mockResolvedValue(
      makePolishResult('Thanks for flagging this—we will look into it right away.')
    );

    const popoverView = render(<HonePanel variant="popover" initialText="" />);
    await waitFor(() => expect(capturedCallback).not.toBeNull());

    act(() => {
      capturedCallback?.({
        text: 'Thanks for telling us, we will check immediately.',
        sourceApp: 'Slack',
        mode: 'polish',
        stage: 'expanded',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'right away.'
      );
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    popoverView.unmount();

    render(<HonePanel variant="playground" />);

    await waitFor(() => {
      expect(screen.getByPlaceholderText('输入或粘贴需要润色的原文…')).toHaveValue(
        'Thanks for telling us, we will check immediately.'
      );
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'right away.'
      );
    });
  });

  it('switches dashboard back to playground tab when a popover snapshot arrives', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: '语料库' }));
    expect(screen.getByTestId('dashboard-playground-container')).toHaveClass('hidden');

    await act(async () => {
      await honeBridge.syncPopoverSnapshot({
        mode: 'polish',
        inputText: 'Can you help review this PR today?',
        sourceApp: 'Slack',
        polishResult: makePolishResult('Could you take a look at this PR today?'),
        polishedSourceText: 'Can you help review this PR today?',
        selectedTone: 'natural',
        replyIntent: '',
        replyResult: null,
        selectedReplyTone: 'natural',
        explanationMap: {},
        summarizeResult: null,
        translateResult: null,
        capturedAt: Date.now(),
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-playground-container')).not.toHaveClass('hidden');
      expect(screen.getByPlaceholderText('输入或粘贴需要润色的原文…')).toHaveValue(
        'Can you help review this PR today?'
      );
      expect(screen.getByTestId('polish-result-stage')).toHaveTextContent(
        'take a look at this PR today?'
      );
    });
  });
});
