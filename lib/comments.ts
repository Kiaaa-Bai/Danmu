import { storage } from 'wxt/utils/storage';
import type { Danmu } from './store';
import { buildSeeds } from './timestamps';
import { fetchComments, fetchDurationSec, isOutOfQuota } from './youtube-api';

/**
 * Comment danmaku for one video. `durationSec` is the real length from the API (0 when unknown).
 * `paused`: the day's YouTube quota is used up, so nothing was fetched until it resets.
 */
export type CommentLoad = { items: Danmu[]; durationSec: number; paused: boolean };

/** Until when (ms since epoch) comment fetching waits for the daily quota to reset. Shared by every tab. */
export const commentsPausedUntil = storage.defineItem<number>('local:commentsPausedUntil', { fallback: 0 });

const DAY_MS = 86_400_000;
const PACIFIC = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  hourCycle: 'h23',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
});

/** The next midnight in California, when YouTube resets the daily quota (an hour off on DST change days). */
export function nextPacificMidnight(now: number): number {
  const part = (type: string) => Number(PACIFIC.formatToParts(now).find((p) => p.type === type)?.value ?? 0);
  const sinceMidnight = (part('hour') * 3600 + part('minute') * 60 + part('second')) * 1000 + (now % 1000);
  return now - sinceMidnight + DAY_MS;
}

const NOTHING: CommentLoad = { items: [], durationSec: 0, paused: false };
const cache = new Map<string, Promise<CommentLoad>>();

/**
 * Timestamped YouTube comments as danmaku, fetched live for each viewer and never written to
 * Firestore (YouTube's API policy limits how long API data may be kept; only danmaku sent through
 * the extension are stored). Kept in memory for this tab, so going back to a video is free.
 */
export function loadCommentDanmu(videoId: string, key?: string, now = () => Date.now()): Promise<CommentLoad> {
  if (!key) return Promise.resolve(NOTHING);
  let pending = cache.get(videoId);
  if (!pending) {
    const loading = load(videoId, key, now);
    pending = loading.then((r) => r.result);
    cache.set(videoId, pending);
    // A paused or failed load isn't kept: the next visit asks again.
    void loading.then((r) => {
      if (!r.keep) cache.delete(videoId);
    });
  }
  return pending;
}

async function load(videoId: string, key: string, now: () => number): Promise<{ result: CommentLoad; keep: boolean }> {
  if (now() < (await commentsPausedUntil.getValue())) return { result: { ...NOTHING, paused: true }, keep: false };
  try {
    const [durationSec, comments] = await Promise.all([fetchDurationSec(videoId, key), fetchComments(videoId, key)]);
    const items = buildSeeds(comments, durationSec).map((s) => ({ ...s, videoId, source: 'comment' as const }));
    return { result: { items, durationSec, paused: false }, keep: true };
  } catch (err) {
    if (isOutOfQuota(err)) {
      await commentsPausedUntil.setValue(nextPacificMidnight(now()));
      return { result: { ...NOTHING, paused: true }, keep: false };
    }
    console.warn('[danmu] comments unavailable', err);
    return { result: NOTHING, keep: false };
  }
}
