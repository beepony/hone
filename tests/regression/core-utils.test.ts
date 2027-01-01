import { describe, expect, it } from 'vitest';
import {
  generateDemoPolish,
  generateDemoQuickReply,
  generateDemoSummarize,
  generateDemoTranslate,
} from '../../electron/llm';
import { createPrivacyMasker } from '../../electron/privacy';
import { hasMeaningfulPopoverSnapshot } from '../../src/utils/popoverSnapshot';
import { computeTextDiff } from '../../src/components/DiffView';

describe('Regression: Core diff, demo generation, and privacy utilities', () => {
  it('computes English and CJK diffs accurately without dropping tokens', () => {
    const enParts = computeTextDiff('please help to check this', 'could you check this');
    expect(enParts.some((part) => part.removed)).toBe(true);
    expect(enParts.some((part) => part.added)).toBe(true);
    expect(enParts.filter((part) => !part.removed).map((part) => part.value).join('')).toBe(
      'could you check this'
    );

    const zhParts = computeTextDiff('请帮我确认一下上线时间', '烦请协助确认上线时间');
    expect(zhParts.some((part) => part.removed)).toBe(true);
    expect(zhParts.some((part) => part.added)).toBe(true);
    expect(zhParts.filter((part) => !part.removed).map((part) => part.value).join('')).toBe(
      '烦请协助确认上线时间'
    );
  });

  it('generates distinct demo polish variants across all 4 tones', () => {
    const input = 'Hi Alex, please help to check if the rollback is finished, thanks.';
    const natural = generateDemoPolish(input, 'Teams', undefined, 'natural').variants[0].text;
    const polite = generateDemoPolish(input, 'Teams', undefined, 'polite').variants[0].text;
    const formal = generateDemoPolish(input, 'Teams', undefined, 'formal').variants[0].text;
    const concise = generateDemoPolish(input, 'Teams', undefined, 'concise').variants[0].text;

    expect(new Set([natural, polite, formal, concise]).size).toBe(4);
  });

  it('generates structured demo outputs for quick reply, translate, and summarize', () => {
    const reply = generateDemoQuickReply(
      'Can we deploy tonight?',
      '同意方案，按计划推进',
      'Teams',
      undefined,
      'natural'
    );
    expect(reply.variants[0]?.text.trim().length).toBeGreaterThan(0);

    const enToZh = generateDemoTranslate('Please confirm the Change Window tonight.');
    expect(enToZh.detectedDirection).toBe('en_to_zh');
    expect(enToZh.translatedText.trim().length).toBeGreaterThan(0);

    const zhToEn = generateDemoTranslate('请确认今晚的变更窗口安排。');
    expect(zhToEn.detectedDirection).toBe('zh_to_en');
    expect(zhToEn.translatedText.trim().length).toBeGreaterThan(0);

    const summary = generateDemoSummarize('Urgent update on POS sync latency and rollback plan.');
    expect(summary.tldr.trim().length).toBeGreaterThan(0);
    expect(summary.keyPoints.length).toBeGreaterThan(0);
    expect(summary.actionItems.length).toBeGreaterThan(0);
  });

  it('masks and restores emails, IPs, and tokens faithfully when privacy masking is enabled', () => {
    const masker = createPrivacyMasker(true);
    const syntheticToken = ['sk', '1234567890abcdef123456'].join('-');
    const source = `Email ops@example.com from 10.24.1.8 using ${syntheticToken}`;
    const masked = masker.mask(source);

    expect(masked).not.toContain('ops@example.com');
    expect(masked).not.toContain('10.24.1.8');
    expect(masked).not.toContain(syntheticToken);
    expect(masker.restore(masked)).toBe(source);
  });

  it('detects meaningful popover snapshots while ignoring empty captures', () => {
    expect(hasMeaningfulPopoverSnapshot(null)).toBe(false);
    expect(
      hasMeaningfulPopoverSnapshot({
        mode: 'polish',
        inputText: '   ',
        sourceApp: 'Slack',
        polishResult: null,
        polishedSourceText: '',
        selectedTone: 'natural',
        replyIntent: '',
        replyResult: null,
        selectedReplyTone: 'natural',
        explanationMap: {},
        summarizeResult: null,
        translateResult: null,
        capturedAt: 1,
      })
    ).toBe(false);
    expect(
      hasMeaningfulPopoverSnapshot({
        mode: 'polish',
        inputText: 'Please review this update.',
        sourceApp: 'Slack',
        polishResult: null,
        polishedSourceText: '',
        selectedTone: 'natural',
        replyIntent: '',
        replyResult: null,
        selectedReplyTone: 'natural',
        explanationMap: {},
        summarizeResult: null,
        translateResult: null,
        capturedAt: 2,
      })
    ).toBe(true);
  });
});
