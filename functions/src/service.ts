/**
 * What the `comments` function does, without Firebase, so it can be tested: check the request, answer from
 * a short in-memory cache, otherwise ask YouTube; stop asking once the day's quota is gone.
 */
import { isOutOfQuota, nextPacificMidnight, onlyTimestamped, type Comment } from './youtube.js';

export type CommentsAnswer = { durationSec: number; comments: Comment[] };

/** Why a request was turned down. `pausedUntil` (ms) comes with `quota`. */
export class Refusal extends Error {
  constructor(
    public reason: 'signedOut' | 'badVideo' | 'tooMany' | 'quota',
    public pausedUntil?: number,
  ) {
    super(reason);
  }
}

export type ServiceDeps = {
  duration(videoId: string): Promise<number>;
  comments(videoId: string): Promise<Comment[]>;
  now(): number;
};

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** One video's comments are reused for an hour: 100 viewers of one video cost the quota of one. */
export const CACHE_MS = 60 * 60 * 1000;
const MAX_CACHED_VIDEOS = 300;
/** Each viewer may open this many videos per window (one call each). */
export const USER_LIMIT = 60;
export const USER_WINDOW_MS = 10 * 60 * 1000;

export function createCommentsService(deps: ServiceDeps) {
  const cache = new Map<string, { at: number; answer: CommentsAnswer }>();
  const calls = new Map<string, number[]>();
  let pausedUntil = 0;

  function allow(uid: string, now: number): boolean {
    const recent = (calls.get(uid) ?? []).filter((t) => now - t < USER_WINDOW_MS);
    if (recent.length >= USER_LIMIT) return false;
    recent.push(now);
    calls.set(uid, recent);
    return true;
  }

  return async function answer(uid: string | undefined, videoId: unknown): Promise<CommentsAnswer> {
    if (!uid) throw new Refusal('signedOut');
    if (typeof videoId !== 'string' || !VIDEO_ID.test(videoId)) throw new Refusal('badVideo');
    const now = deps.now();
    if (!allow(uid, now)) throw new Refusal('tooMany');
    const hit = cache.get(videoId);
    if (hit && now - hit.at < CACHE_MS) return hit.answer;
    if (now < pausedUntil) throw new Refusal('quota', pausedUntil);
    try {
      const [durationSec, comments] = await Promise.all([deps.duration(videoId), deps.comments(videoId)]);
      const result = { durationSec, comments: onlyTimestamped(comments) };
      cache.delete(videoId);
      cache.set(videoId, { at: now, answer: result });
      if (cache.size > MAX_CACHED_VIDEOS) cache.delete(cache.keys().next().value!);
      return result;
    } catch (err) {
      if (isOutOfQuota(err)) {
        pausedUntil = nextPacificMidnight(now);
        throw new Refusal('quota', pausedUntil);
      }
      throw err;
    }
  };
}
