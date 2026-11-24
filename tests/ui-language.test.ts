// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';
import zh from '@/public/_locales/zh_CN/messages.json';
import { Bar } from '@/lib/bar';
import { failureText } from '@/lib/messages';
import { afterFailure } from '@/lib/post-to-youtube';
import { DEFAULT_DISPLAY } from '@/lib/settings';
import { showUpdateNotice, updateNoticeText } from '@/lib/update-notice';

type Entry = { message: string; placeholders?: Record<string, { content: string }> };
const ZH = zh as Record<string, Entry>;
const fake = browser as unknown as { i18n?: { getMessage(key: string, subs?: string[]): string } };

/** What Chrome answers when its language is Simplified Chinese. */
function chineseChrome() {
  fake.i18n = {
    getMessage(key, subs = []) {
      const entry = ZH[key];
      if (!entry) return '';
      return entry.message
        .replace(/\$([A-Za-z0-9_]+)\$/g, (w, n: string) => entry.placeholders?.[n.toLowerCase()]?.content ?? w)
        .replace(/\$([1-9])/g, (w, n: string) => subs[Number(n) - 1] ?? w);
    },
  };
}

let bar: Bar | undefined;

beforeEach(() => {
  document.body.innerHTML = '<div id="movie_player"></div><ytd-watch-flexy><div id="below"></div></ytd-watch-flexy>';
  chineseChrome();
});

afterEach(() => {
  bar?.destroy();
  bar = undefined;
  delete fake.i18n;
  document.querySelector('.dm-update-notice')?.remove();
});

describe('in Chinese Chrome', () => {
  it('the bar and its panels speak Chinese', () => {
    bar = new Bar({ onSend: async () => {}, onToggle() {}, onStyle() {}, onDisplay() {}, onYouTube() {}, onSignOut() {} });
    bar.setDisplay(DEFAULT_DISPLAY);
    bar.mount();
    bar.setCount(267);
    expect(document.querySelector<HTMLInputElement>('.dm-input')!.placeholder).toBe('发一条弹幕…');
    expect(document.querySelector('.dm-send')!.textContent).toBe('发送');
    expect(document.querySelector('.dm-toggle')!.getAttribute('title')).toBe('267 条弹幕 · 点击隐藏');
    const labels = [...document.querySelectorAll('.dm-row-label')].map((n) => n.textContent);
    expect(labels).toEqual(['模式', '颜色', '不透明度', '显示区域', '速度', '字号', '密度']);
    expect(document.querySelector('.dm-yt-label')!.textContent).toBe('同时发到 YouTube 评论区');
    bar.setEnabled(false);
    expect(document.querySelector('.dm-toggle-count')!.textContent).toBe('关');
    bar.setYouTube({ on: true, channelTitle: 'Kia Bai', error: null });
    expect(document.querySelector('.dm-yt-status')!.textContent).toBe('以 Kia Bai 的身份发布 · 退出登录');
  });

  it('YouTube problems are in Chinese', () => {
    expect(failureText('commentsDisabled')).toBe('这个视频关闭了评论');
    const state = afterFailure({ on: true, channelTitle: 'Kia Bai', error: null }, 'quotaExceeded');
    expect(state.error).toBe('今天发到 YouTube 的次数已达上限');
  });

  it('the update notice is in Chinese, with its words read before the extension goes away', () => {
    const words = updateNoticeText();
    delete fake.i18n; // the extension is gone: chrome.i18n no longer answers
    const notice = showUpdateNotice(() => {}, words);
    expect(notice.textContent).toBe('Bullet Comments 已更新。刷新');
  });
});
