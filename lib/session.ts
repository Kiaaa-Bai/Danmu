import { Bar } from './bar';
import { runCleanups } from './cleanup';
import { loadCommentDanmu } from './comments';
import { t } from './i18n';
import { isLinkedComment, type LinkedDanmu } from './linked';
import type { PostResult, SignInResult } from './messages';
import { FIXED_DURATION, Overlay } from './overlay';
import { currentVideoId, findBelowPlayer, isAdShowing } from './page';
import { ask, postDanmu, YouTubeSwitch } from './post-to-youtube';
import {
  displaySetting,
  enabledSetting,
  postToYouTubeSetting,
  sendStyleSetting,
  youtubeAccountSetting,
} from './settings';
import { newDanmuId, sendDanmu, setCommentLink, subscribeDanmu, type Danmu } from './store';
import { RESET_LOOKBACK, Timeline } from './timeline';

const BAR_UPDATE_MS = 250;
/** Seconds: a live danmu from another viewer shows at once if it was sent this close to our playback time. */
const LIVE_WINDOW = 3;
/** If YouTube's spot under the player hasn't shown up after this long, the bar floats inside the player. */
const BELOW_GRACE_MS = 3000;

function waitFor<T>(find: () => T | null, isStopped: () => boolean): Promise<T | null> {
  return new Promise((resolve) => {
    const tryFind = () => {
      if (isStopped()) return resolve(null);
      const found = find();
      if (found) resolve(found);
      else setTimeout(tryFind, 200);
    };
    tryFind();
  });
}

/** Everything for one video: overlay, input bar, live listener, playback sync. Returns a teardown. */
export function startSession(videoId: string): () => void {
  let stopped = false;
  const cleanups: (() => void)[] = [];

  (async () => {
    const found = await waitFor(() => {
      const player = document.querySelector<HTMLElement>('#movie_player');
      const video = player?.querySelector('video');
      return player && video ? { player, video } : null;
    }, () => stopped);
    if (!found) return;
    const { player, video } = found;
    // All awaits happen before anything is built, so a teardown can't land between building and cleanup.
    let [enabled, style, display, postOn, channelTitle] = await Promise.all([
      enabledSetting.getValue(),
      sendStyleSetting.getValue(),
      displaySetting.getValue(),
      postToYouTubeSetting.getValue(),
      youtubeAccountSetting.getValue(),
    ]);
    if (stopped) return;

    const timeline = new Timeline<Danmu>();
    const ownIds = new Set<string>();
    /** Own danmaku already shown on send; timeline.tick would hand them out a second time. */
    const shownOnSend = new Set<string>();
    let inAd = false;
    /** The video's real length from the API, 0 until known (helps tell an ad from the video). */
    let realDuration = 0;
    /** The video's own time, frozen while an ad plays (the ad has its own currentTime). */
    let contentTime = video.currentTime;
    /** Clears the screen and refills it with the danmaku that should be mid-flight right now. */
    const resync = () => {
      overlay.clear();
      shownOnSend.clear();
      const now = video.currentTime;
      timeline.reset(now);
      if (inAd) return;
      const lookback = Math.max(overlay.duration, FIXED_DURATION);
      for (const d of timeline.between(now - lookback, now - RESET_LOOKBACK)) {
        overlay.show(d, d.t, video.playbackRate, ownIds.has(d.id), now - d.t);
      }
    };
    const overlay = new Overlay(player, resync);
    overlay.applySettings(display);
    overlay.setVisible(enabled);
    if (video.paused) overlay.pause();

    const updateCount = () => bar.setCount(timeline.size);
    const yt = new YouTubeSwitch(
      { on: postOn, channelTitle, error: null },
      {
        signIn: () => ask<SignInResult>({ type: 'signIn' }),
        signOut: () => ask<void>({ type: 'signOut' }),
        render: (state) => bar.setYouTube(state),
        save: (state) => {
          void postToYouTubeSetting.setValue(state.on);
          void youtubeAccountSetting.setValue(state.channelTitle);
        },
      },
    );
    /** YouTube comments that are copies of danmu sent through the extension: shown once, as the danmu. */
    const linked = new Map<string, LinkedDanmu>();
    const link = (commentId: string, from: LinkedDanmu) => {
      linked.set(commentId, { t: from.t, text: from.text });
      if (timeline.removeWhere((x) => isLinkedComment(x, linked)) > 0) updateCount();
    };
    /** Timestamped YouTube comments, fetched once danmaku are on (not on every video for viewers who keep them off). */
    let commentsRequested = false;
    const loadComments = () => {
      if (commentsRequested) return;
      commentsRequested = true;
      void loadCommentDanmu(videoId, import.meta.env.WXT_YOUTUBE_API_KEY).then((r) => {
        if (stopped) return;
        realDuration = r.durationSec;
        bar.setNote(r.paused ? t('commentsPaused') : null);
        timeline.add(r.items.filter((x) => !isLinkedComment(x, linked)));
        updateCount();
        resync();
      });
    };
    const bar = new Bar({
      async onSend(text) {
        // YouTube moved to another video and the switch to its session hasn't happened yet: don't stamp this
        // danmu (or its YouTube copy) on the old video. The bar puts the text back; the new session takes it.
        if (currentVideoId() !== videoId) throw new Error('[danmu] the page is on another video now');
        const d: Danmu = { id: newDanmuId(), videoId, t: contentTime, text, source: 'user', ...style };
        ownIds.add(d.id);
        timeline.add([d]);
        updateCount();
        if (!inAd && overlay.show(d, d.t, video.playbackRate, true)) shownOnSend.add(d.id);
        try {
          await sendDanmu(d);
        } catch (err) {
          // The write was rejected: take the danmu back everywhere; the bar puts the text back in the input.
          timeline.remove(d.id);
          ownIds.delete(d.id);
          shownOnSend.delete(d.id);
          overlay.removeItem(d.id);
          updateCount();
          throw err;
        }
        // Not awaited: the bullet comment is out; the YouTube copy follows on its own.
        if (yt.current.on) {
          void postDanmu(d, {
            send: (r) => ask<PostResult>(r),
            link: setCommentLink,
            onLinked: (commentId) => link(commentId, d),
            isStopped: () => stopped,
          }).then((r) => {
            if (!r.ok && !stopped) yt.fail(r.reason);
          });
        }
      },
      onToggle(on) {
        enabled = on;
        overlay.setVisible(on && !inAd);
        void enabledSetting.setValue(on);
        if (on) loadComments();
      },
      onStyle(next) {
        style = next;
        void sendStyleSetting.setValue(next);
      },
      onDisplay(settings) {
        overlay.applySettings(settings);
        void displaySetting.setValue(settings);
      },
      onYouTube(on) {
        void yt.flip(on);
      },
      onSignOut() {
        void yt.signOut();
      },
    });
    bar.setEnabled(enabled);
    bar.setStyle(style);
    bar.setDisplay(display);
    bar.setYouTube(yt.current);
    updateCount();
    cleanups.push(() => bar.destroy(), () => overlay.destroy());
    // Another tab flipped the switch or signed out: follow it, so this tab never posts after "Off".
    cleanups.push(
      postToYouTubeSetting.watch((on) => yt.sync(on, yt.current.channelTitle)),
      youtubeAccountSetting.watch((title) => yt.sync(yt.current.on && title !== null, title)),
    );

    // Feature 1: danmaku sent through the extension, live from Firestore.
    cleanups.push(
      subscribeDanmu(videoId, (items, initial) => {
        const fresh = timeline.add(items);
        for (const d of items) if (d.ytCommentId) link(d.ytCommentId, d);
        updateCount();
        if (initial) return resync();
        // Someone else just sent one a moment behind us: show it now instead of on the next rewatch.
        // (One ahead of us will come out of timeline.tick when playback gets there.)
        const now = video.currentTime;
        for (const d of fresh) {
          if (!ownIds.has(d.id) && !inAd && !video.paused && d.t <= now && now - d.t <= LIVE_WINDOW) {
            overlay.show(d, now, video.playbackRate);
          }
        }
      }),
    );
    // Feature 2: timestamped YouTube comments, fetched for this viewer and never stored.
    if (enabled) loadComments();

    const onPause = () => overlay.pause();
    const onPlay = () => overlay.resume();
    const onRate = () => overlay.setRate(video.playbackRate);
    // Buffering (`waiting`) freezes danmaku the same way a pause does.
    const videoEvents: [string, () => void][] = [
      ['pause', onPause],
      ['waiting', onPause],
      ['play', onPlay],
      ['playing', onPlay],
      ['ratechange', onRate],
      ['seeking', resync],
    ];
    for (const [type, fn] of videoEvents) video.addEventListener(type, fn);
    cleanups.push(() => {
      for (const [type, fn] of videoEvents) video.removeEventListener(type, fn);
    });

    timeline.reset(video.currentTime);
    let lastBarUpdate = 0;
    let belowMissingSince = 0;
    let raf = 0;
    const frame = () => {
      const adShowing = isAdShowing(player, video, realDuration);
      if (adShowing && !inAd) {
        inAd = true;
        overlay.setVisible(false);
      } else if (!adShowing && inAd) {
        // The ad's currentTime isn't the video's: resync instead of treating it as a seek.
        inAd = false;
        overlay.setVisible(enabled);
        resync();
      }
      if (!inAd) {
        contentTime = video.currentTime;
        if (!video.paused) {
          for (const d of timeline.tick(contentTime)) {
            if (shownOnSend.delete(d.id)) continue;
            overlay.show(d, contentTime, video.playbackRate, ownIds.has(d.id));
          }
        }
      }
      const now = performance.now();
      if (now - lastBarUpdate > BAR_UPDATE_MS) {
        lastBarUpdate = now;
        // Fullscreen: the bar moves into the player, floating just above YouTube's controls. It floats there
        // too if YouTube's page no longer has the spot under the player (a redesign), so it never just vanishes.
        const fullscreen = document.fullscreenElement?.contains(player) ?? false;
        if (findBelowPlayer()) belowMissingSince = 0;
        else if (!belowMissingSince) belowMissingSince = now;
        const inPlayer = fullscreen || (belowMissingSince > 0 && now - belowMissingSince > BELOW_GRACE_MS);
        if (!bar.isMounted || bar.inPlayer !== inPlayer) bar.mount(inPlayer ? player : undefined);
        if (inPlayer) {
          const controls = player.querySelector<HTMLElement>('.ytp-chrome-bottom');
          bar.setBottomOffset((controls?.offsetHeight ?? 60) + 12);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    cleanups.push(() => cancelAnimationFrame(raf));
  })();

  return () => {
    stopped = true;
    runCleanups(cleanups);
  };
}
