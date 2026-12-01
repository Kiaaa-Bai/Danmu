import { storage } from 'wxt/utils/storage';
import type { CommentsAnswer } from './backend';
import type { Danmu } from './store';
import { buildSeeds } from './timestamps';

/**
 * Comment danmaku for one video. `durationSec` is the real length (0 when unknown).
 * `paused`: the day's YouTube quota is used up, so nothing was fetched until it resets.
 */
export type CommentLoad = { items: Danmu[]; durationSec: number; paused: boolean };

/** Until when (ms since epoch) comment fetching waits for the daily quota to reset. Shared by every tab. */
export const commentsPausedUntil = storage.defineItem<number>('local:commentsPausedUntil', { fallback: 0 });

/** Asks the `comments` Cloud Function (callComments in backend.ts); passed in so tests need no Firebase. */
export type CallComments = (videoId: string) => Promise<CommentsAnswer>;

/** The function's answer when the quota is gone: `details` carries `{ reason: 'quota', pausedUntil }`. */
function quotaPause(err: unknown): number | null {
  const details = (err as { details?: { reason?: string; pausedUntil?: number } } | null)?.details;
  return details?.reason === 'quota' ? (details.pausedUntil ?? 0) : null;
}

const NOTHING: CommentLoad = { items: [], durationSec: 0, paused: false };
/** If the function says "quota" without a time, wait this long before asking again. */
const DEFAULT_PAUSE_MS = 60 * 60 * 1000;
const cache = new Map<string, Promise<CommentLoad>>();

/**
 * Timestamped YouTube comments as danmaku. The server reads them with its own API key (never in the
 * extension) and never stores them; this tab keeps them in memory, so going back to a video is free.
 */
export function loadCommentDanmu(videoId: string, call: CallComments, now = () => Date.now()): Promise<CommentLoad> {
  let pending = cache.get(videoId);
  if (!pending) {
    const loading = load(videoId, call, now);
    pending = loading.then((r) => r.result);
    cache.set(videoId, pending);
    // A paused or failed load isn't kept: the next visit asks again.
    void loading.then((r) => {
      if (!r.keep) cache.delete(videoId);
    });
  }
  return pending;
}

async function load(videoId: string, call: CallComments, now: () => number): Promise<{ result: CommentLoad; keep: boolean }> {
  if (now() < (await commentsPausedUntil.getValue())) return { result: { ...NOTHING, paused: true }, keep: false };
  try {
    const { durationSec, comments } = await call(videoId);
    const items = buildSeeds(comments, durationSec).map((s) => ({ ...s, videoId, source: 'comment' as const }));
    return { result: { items, durationSec, paused: false }, keep: true };
  } catch (err) {
    const until = quotaPause(err);
    if (until !== null) {
      await commentsPausedUntil.setValue(until > now() ? until : now() + DEFAULT_PAUSE_MS);
      return { result: { ...NOTHING, paused: true }, keep: false };
    }
    console.warn('[danmu] comments unavailable', err);
    return { result: NOTHING, keep: false };
  }
}
