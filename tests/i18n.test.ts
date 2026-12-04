import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';
import { t } from '@/lib/i18n';

type Entry = { message: string; placeholders?: Record<string, { content: string }> };
type Locale = Record<string, Entry>;

const ROOT = join(__dirname, '..');
const LOCALES_DIR = join(ROOT, 'public/_locales');
const STORE_DIR = join(ROOT, 'docs/store-listing');

/** The locale codes Chrome and the Web Store accept (developer.chrome.com, "Locales supported"). */
const CHROME_LOCALES = new Set([
  'ar', 'am', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en', 'en_AU', 'en_GB', 'en_US', 'es', 'es_419', 'et',
  'fa', 'fi', 'fil', 'fr', 'gu', 'he', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'kn', 'ko', 'lt', 'lv', 'ml', 'mr',
  'ms', 'nl', 'no', 'pl', 'pt_BR', 'pt_PT', 'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'sw', 'ta', 'te', 'th', 'tr',
  'uk', 'vi', 'zh_CN', 'zh_TW',
]);
/** Kia, 2026-11-24: every language Chrome supports. English variants share `en`. */
const EXPECTED = [...CHROME_LOCALES].filter((l) => !['en_AU', 'en_GB', 'en_US'].includes(l)).sort();

const locales = readdirSync(LOCALES_DIR).sort();
const read = (l: string): Locale => JSON.parse(readFileSync(join(LOCALES_DIR, l, 'messages.json'), 'utf8'));
const EN = read('en');

/** $NAME$ markers used inside a message. */
function markers(message: string): string[] {
  return [...message.matchAll(/\$([A-Za-z0-9_]+)\$/g)].map((m) => m[1]!.toLowerCase()).sort();
}

const fake = browser as unknown as { i18n?: { getMessage(key: string, subs?: string[]): string } };

afterEach(() => {
  delete fake.i18n;
});

describe('locale files', () => {
  it('covers every language Chrome supports, and only those', () => {
    expect(locales).toEqual(EXPECTED);
  });

  it.each(locales)('%s has exactly the English keys, none empty', (l) => {
    const loc = read(l);
    expect(Object.keys(loc).sort()).toEqual(Object.keys(EN).sort());
    for (const [key, value] of Object.entries(loc)) expect(value.message.trim(), `${l}.${key}`).not.toBe('');
  });

  it.each(locales)('%s uses the same placeholders as English, each one defined as $1', (l) => {
    const loc = read(l);
    for (const key of Object.keys(EN)) {
      const entry = loc[key]!;
      expect(markers(entry.message), `${l}.${key}`).toEqual(markers(EN[key]!.message));
      const defined = Object.keys(entry.placeholders ?? {}).sort();
      expect(defined, `${l}.${key}`).toEqual(markers(EN[key]!.message));
      for (const p of Object.values(entry.placeholders ?? {})) expect(p.content).toBe('$1');
    }
  });

  it.each(locales)('%s keeps the brand name and a store summary of at most 132 characters', (l) => {
    const loc = read(l);
    expect(loc.extName!.message.startsWith('Bullet Comments'), l).toBe(true);
    expect(loc.extName!.message.length, l).toBeLessThanOrEqual(75);
    expect(loc.extDescription!.message.length, l).toBeLessThanOrEqual(132);
  });

  // YouTube API Services Branding Guidelines: "YouTube" (or YT, You-Tube) never goes in the app's name.
  // Saying the app is "for YouTube" in the summary is allowed. Kia, 2026-12-03: 「那就不加youtube」.
  it.each(locales)('%s keeps "YouTube" out of the name', (l) => {
    expect(read(l).extName!.message, l).not.toMatch(/you\s*-?\s*tube|\bYT\b/i);
  });

  it('uses the store-keyword names in English and Simplified Chinese', () => {
    expect(EN.extName!.message).toBe('Bullet Comments – Danmaku & Time-Synced Comments');
    expect(read('zh_CN').extName!.message).toBe('Bullet Comments 弹幕 – 时间轴同步评论');
  });

  it.each(locales)('%s has a store description that keeps the name Bullet Comments', (l) => {
    const text = readFileSync(join(STORE_DIR, `${l}.txt`), 'utf8');
    expect(text.trim().length, l).toBeGreaterThan(100);
    expect(text, l).toContain('Bullet Comments');
  });
});

describe('t', () => {
  it("uses Chrome's translation when there is one", () => {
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
