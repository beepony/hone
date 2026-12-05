import { describe, expect, it } from 'vitest';
import { detectTranslationDirection } from '../../electron/llm';
import { buildTranslatePrompts, buildTranslateStreamPrompts } from '../../electron/prompts';
import { translate } from '../../src/i18n';

describe('Feature: Proper-noun / single-word translation prompt & direction labels', () => {
  it('detects standalone English proper nouns as en_to_zh in zh-CN locale', () => {
    expect(detectTranslationDirection('Dragos', 'zh-CN')).toBe('en_to_zh');
    expect(detectTranslationDirection('Dragos', 'en')).toBe('en_to_zh');
    expect(detectTranslationDirection('Dragos', 'ja')).toBe('en_to_ja');
    expect(detectTranslationDirection('Dragos', 'ko')).toBe('en_to_ko');
  });

  it('instructs the model never to echo foreign proper nouns verbatim and omits empty glossary noise', () => {
    const streamPrompts = buildTranslateStreamPrompts({
      text: 'Dragos',
      glossary: [],
      roleProfile: 'General user',
      direction: 'en_to_zh',
    });

    expect(streamPrompts.system).toContain('CRITICAL TRANSLATION RULES');
    expect(streamPrompts.system).toContain('NEVER return the source text unchanged');
    expect(streamPrompts.system).toContain('transliteration');
    expect(streamPrompts.system).not.toContain('Protected Terms');
    expect(streamPrompts.user).not.toContain('keep protected');
    expect(streamPrompts.user).toContain('Simplified Chinese');
    expect(streamPrompts.user).toContain('Dragos');

    const jsonPrompts = buildTranslatePrompts({
      text: 'Dragos',
      glossary: [],
      roleProfile: 'General user',
      direction: 'en_to_zh',
    });
    expect(jsonPrompts.system).toContain('NEVER return the source text unchanged');
    expect(jsonPrompts.system).not.toContain('Protected Terms');
  });

  it('includes Protected Terms only when active custom glossary items exist', () => {
    const prompts = buildTranslateStreamPrompts({
      text: 'Deploy Hone today.',
      glossary: [{ id: 'custom-1', term: 'Hone', note: 'Product name', enabled: true }],
      roleProfile: 'Engineer',
      direction: 'en_to_zh',
    });

    expect(prompts.system).toContain('Protected Terms (preserve verbatim): Hone (Product name)');
    expect(prompts.user).toContain('(keep protected terms verbatim)');
  });

  it('uses clean general translation direction labels without legacy protected-terms suffix', () => {
    expect(translate('zh-CN', 'dir.en_to_zh')).toBe('英文 → 简体中文');
    expect(translate('zh-CN', 'dir.en_to_zh')).not.toContain('已保留专业术语');
    expect(translate('en', 'dir.en_to_zh')).toBe('English → Simplified Chinese');
    expect(translate('ja', 'dir.en_to_zh')).toBe('英語 → 簡体字中国語');
    expect(translate('ko', 'dir.en_to_zh')).toBe('영어 → 간체 중국어');
  });
});
