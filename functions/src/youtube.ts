/**
 * Reading public YouTube data with the project's API key. Runs only on the server, so the key never ships
 * inside the extension. No Firebase here, so the extension's tests can cover it too.
 */

const API = 'https://www.googleapis.com/youtube/v3';

export type Comment = { id: string; text: string };

export class YouTubeApiError extends Error {
  constructor(
    public reason: string,
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

const OUT_OF_QUOTA = new Set(['quotaExceeded', 'dailyLimitExceeded']);

/** The project's daily YouTube quota (10,000 units, reset at midnight Pacific) is used up. */
export function isOutOfQuota(err: unknown): boolean {
  return err instanceof YouTubeApiError && OUT_OF_QUOTA.has(err.reason);
}

async function get(path: string, params: Record<string, string>, key: string): Promise<any> {
  const url = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('key', key);
  const res = await fetch(url);
  const body: any = await res.json();
  if (!res.ok) {
    throw new YouTubeApiError(
      body.error?.errors?.[0]?.reason ?? String(res.status),
      body.error?.message ?? res.statusText,
      res.status,
    );
  }
  return body;
}

/** "PT1H2M9S" → 3729. */
export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  const [, d = '0', h = '0', min = '0', s = '0'] = m;
  return Number(d) * 86400 + Number(h) * 3600 + Number(min) * 60 + Number(s);
}

/** The video's real length (1 quota unit). Not `<video>.duration`, which is the ad's length while one plays. */
export async function fetchDurationSec(videoId: string, key: string): Promise<number> {
  const body = await get('videos', { part: 'contentDetails', id: videoId }, key);
  const iso = body.items?.[0]?.contentDetails?.duration;
  if (!iso) throw new YouTubeApiError('notFound', `No video ${videoId}`);
  return parseIsoDuration(iso);
}

/**
 * Top-level comments, most relevant first, up to 100 per page (1 quota unit each). Comments turned off → [].
 * A page that fails after the first keeps the pages already read instead of throwing them away.
 */
export async function fetchComments(videoId: string, key: string, maxPages = 5): Promise<Comment[]> {
  const comments: Comment[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    let body;
    try {
      body = await get(
        'commentThreads',
        {
          part: 'snippet',
          videoId,
          order: 'relevance',
          maxResults: '100',
          textFormat: 'plainText',
          ...(pageToken ? { pageToken } : {}),
        },
        key,
      );
    } catch (err) {
      if (err instanceof YouTubeApiError && err.reason === 'commentsDisabled') return comments;
      if (page === 0) throw err;
      console.warn('stopped reading comments after page', page, err);
      return comments;
    }
    for (const thread of body.items ?? []) {
      const top = thread.snippet.topLevelComment;
      comments.push({ id: top.id ?? thread.id, text: top.snippet.textOriginal ?? top.snippet.textDisplay ?? '' });
    }
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return comments;
}

/** A comment can only become a danmu if it has an m:ss somewhere; the rest never leave the server. */
const HAS_TIMESTAMP = /\d:\d\d/;
/** Longest comment text sent on; a chapter list fits easily, an essay is cut. */
export const MAX_COMMENT_TEXT = 5000;

export function onlyTimestamped(comments: Comment[]): Comment[] {
  return comments
    .filter((c) => HAS_TIMESTAMP.test(c.text))
    .map((c) => (c.text.length > MAX_COMMENT_TEXT ? { ...c, text: c.text.slice(0, MAX_COMMENT_TEXT) } : c));
}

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
