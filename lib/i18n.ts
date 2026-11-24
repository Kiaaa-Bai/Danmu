import { browser } from 'wxt/browser';
import en from '../public/_locales/en/messages.json';

/**
 * UI text in Chrome's language (Kia, 2026-11-24: follow Chrome, English + Simplified Chinese).
 * The messages live in `public/_locales/<lang>/messages.json`, the format Chrome reads for the manifest too.
 */
export type MessageKey = keyof typeof en;

type Entry = { message: string; placeholders?: Record<string, { content: string }> };

/** Chrome's own substitution, for when Chrome can't answer: $NAME$ → its "$1" content → the value. */
function fill(entry: Entry, subs: string[]): string {
  return entry.message
    .replace(/\$([A-Za-z0-9_]+)\$/g, (whole, name: string) => entry.placeholders?.[name.toLowerCase()]?.content ?? whole)
    .replace(/\$([1-9])/g, (whole, n: string) => subs[Number(n) - 1] ?? whole);
}

/** Chrome's UI language as a `lang` tag ("zh-CN", "ar"); "en" when Chrome can't answer. */
export function uiLanguage(): string {
  try {
    return browser.i18n?.getUILanguage?.() || 'en';
  } catch {
    return 'en';
  }
}

/** "rtl" when Chrome's language is written right to left (Arabic, Hebrew, Persian), else "ltr". */
export function uiDirection(): 'ltr' | 'rtl' {
  try {
    return browser.i18n?.getMessage('@@bidi_dir') === 'rtl' ? 'rtl' : 'ltr';
  } catch {
    return 'ltr';
  }
}

/**
 * The text for `key`. English when Chrome has no answer: in tests (no i18n API), and after the extension was
 * updated while this tab stayed open, when every chrome.* call throws "Extension context invalidated".
 */
export function t(key: MessageKey, ...subs: string[]): string {
  try {
    const translated = browser.i18n?.getMessage(key, subs);
    if (translated) return translated;
  } catch {
    // Fall through to English.
  }
  return fill(en[key] as Entry, subs);
}
