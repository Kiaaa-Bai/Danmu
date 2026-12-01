/**
 * Bullet Comments' server side. `comments` hands the extension a video's timestamped YouTube comments, read
 * with an API key that lives only here (Secret Manager), so it no longer ships inside the extension.
 */
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { createCommentsService, Refusal } from './service.js';
import { fetchComments, fetchDurationSec } from './youtube.js';

/** Set once with `firebase functions:secrets:set YOUTUBE_API_KEY` (a key restricted to YouTube Data API v3). */
const youtubeKey = defineSecret('YOUTUBE_API_KEY');

const answer = createCommentsService({
  duration: (videoId) => fetchDurationSec(videoId, youtubeKey.value()),
  comments: (videoId) => fetchComments(videoId, youtubeKey.value()),
  now: () => Date.now(),
});

const CODES = {
  signedOut: 'unauthenticated',
  badVideo: 'invalid-argument',
  tooMany: 'resource-exhausted',
  quota: 'resource-exhausted',
} as const;

export const comments = onCall(
  // Few instances: the in-memory cache is shared by more viewers, and a flood of calls can't fan out.
  { secrets: [youtubeKey], region: 'us-central1', maxInstances: 3, concurrency: 80, memory: '256MiB' },
  async (request) => {
    try {
      return await answer(request.auth?.uid, (request.data as { videoId?: unknown } | null)?.videoId);
    } catch (err) {
      if (err instanceof Refusal) {
        throw new HttpsError(CODES[err.reason], err.reason, { reason: err.reason, pausedUntil: err.pausedUntil });
      }
      console.error('comments failed', err);
      throw new HttpsError('internal', 'comments unavailable');
    }
  },
);
