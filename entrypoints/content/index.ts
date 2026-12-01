import './style.css';
import { browser } from 'wxt/browser';
import { currentVideoId } from '@/lib/page';
import { startSession } from '@/lib/session';
import { shouldShowUpdateNotice, showUpdateNotice, updateNoticeText } from '@/lib/update-notice';

export default defineContentScript({
  matches: ['*://www.youtube.com/*'],
  main(ctx) {
    // Read now, in Chrome's language: after an update chrome.i18n no longer answers this script.
    const noticeWords = updateNoticeText();
    let videoId: string | null = null;
    let teardown: (() => void) | null = null;

    // YouTube is a single-page app: moving to another video fires yt-navigate-finish, not a page load.
    const sync = () => {
      const next = currentVideoId();
      if (next === videoId) return;
      teardown?.();
      teardown = null;
      videoId = next;
      if (next) teardown = startSession(next);
    };

    sync();
    document.addEventListener('yt-navigate-finish', sync);
    // Once a second, two jobs. A backup for yt-navigate-finish, in case YouTube renames it: when the address
    // bar has shown another video for two ticks in a row, move the session there anyway. And Chrome never
    // tells a content script that its extension was updated or reloaded: ctx.setInterval checks the
    // extension is still there on every tick, and fires onInvalidated within a second once it isn't.
    let movedTicks = 0;
    ctx.setInterval(() => {
      movedTicks = currentVideoId() === videoId ? 0 : movedTicks + 1;
      if (movedTicks >= 2) sync();
    }, 1000);
    ctx.onInvalidated(() => {
      document.removeEventListener('yt-navigate-finish', sync);
      teardown?.();
      teardown = null;
      if (shouldShowUpdateNotice(videoId !== null, browser.runtime?.id)) {
        showUpdateNotice(() => location.reload(), noticeWords);
      }
    });
  },
});
