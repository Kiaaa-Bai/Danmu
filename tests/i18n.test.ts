import { afterEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';
import en from '@/public/_locales/en/messages.json';
import zh from '@/public/_locales/zh_CN/messages.json';
import { t } from '@/lib/i18n';

type Locale = Record<string, { message: string; placeholders?: Record<string, { content: string }> }>;
const EN = en as Locale;
const ZH = zh as Locale;

/** $NAME$ markers used inside a message. */
function markers(message: string): string[] {
  return [...message.matchAll(/\$([A-Za-z0-9_]+)\$/g)].map((m) => m[1]!.toLowerCase()).sort();
}

const fake = browser as unknown as { i18n?: { getMessage(key: string, subs?: string[]): string } };

afterEach(() => {
  delete fake.i18n;
});

describe('locale files', () => {
  it('has every English message in Chinese and nothing extra', () => {
    expect(Object.keys(ZH).sort()).toEqual(Object.keys(EN).sort());
  });

  it('has no empty message in either language', () => {
    for (const locale of [EN, ZH]) {
      for (const [key, value] of Object.entries(locale)) expect(value.message.trim(), key).not.toBe('');
    }
  });

  it('uses the same placeholders in both languages, each one defined', () => {
    for (const key of Object.keys(EN)) {
      for (const locale of [EN, ZH]) {
        const used = markers(locale[key]!.message);
        const defined = Object.keys(locale[key]!.placeholders ?? {}).sort();
        expect(used, key).toEqual(defined);
      }
      expect(markers(ZH[key]!.message), key).toEqual(markers(EN[key]!.message));
    }
  });

  it('names the extension "Bullet Comments 弹幕" in Chinese and keeps both descriptions within the store\'s 132 characters', () => {
    expect(EN.extName!.message).toBe('Bullet Comments');
    expect(ZH.extName!.message).toBe('Bullet Comments 弹幕');
    expect(EN.extDescription!.message.length).toBeLessThanOrEqual(132);
    expect(ZH.extDescription!.message.length).toBeLessThanOrEqual(132);
  });
});

describe('t', () => {
  it('uses Chrome\'s translation when there is one', () => {
    fake.i18n = { getMessage: (key) => (key === 'send' ? '发送' : '') };
    expect(t('send')).toBe('发送');
  });

  it('falls back to English when Chrome has no i18n (tests) or returns nothing', () => {
    expect(t('send')).toBe('Send');
    fake.i18n = { getMessage: () => '' };
    expect(t('send')).toBe('Send');
  });

  it('falls back to English after the extension was updated (getMessage throws)', () => {
    fake.i18n = {
      getMessage: () => {
        throw new Error('Extension context invalidated.');
      },
    };
    expect(t('reload')).toBe('Reload');
  });

  it('fills placeholders in the English fallback', () => {
    expect(t('postingAs', 'Kia Bai')).toBe('Posting as Kia Bai · ');
    expect(t('toggleTitleMany', '267')).toBe('267 bullet comments · click to hide');
  });
});
