import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchComments } from '@/functions/src/youtube';
import { failureFor, fetchChannel, postComment, YouTubeApiError } from '@/lib/youtube-api';

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('postComment', () => {
  it('posts the comment and returns the top-level comment id', async () => {
    fetchMock.mockResolvedValue(json({ id: 'thr1', snippet: { topLevelComment: { id: 'Ugx_new0001' } } }));
    await expect(postComment('tok', 'vid12345678', '6:09 hi')).resolves.toBe('Ugx_new0001');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({
      snippet: { videoId: 'vid12345678', topLevelComment: { snippet: { textOriginal: '6:09 hi' } } },
    });
  });

  it('throws a YouTubeApiError with status and reason', async () => {
    fetchMock.mockResolvedValue(json({ error: { message: 'off', errors: [{ reason: 'commentsDisabled' }] } }, 403));
    await expect(postComment('tok', 'vid12345678', '6:09 hi')).rejects.toMatchObject({ status: 403, reason: 'commentsDisabled' });
  });
});

describe('fetchChannel', () => {
  it('returns the channel id and title', async () => {
    fetchMock.mockResolvedValue(json({ items: [{ id: 'UC_kia', snippet: { title: 'Kia Bai' } }] }));
    await expect(fetchChannel('tok')).resolves.toEqual({ id: 'UC_kia', title: 'Kia Bai' });
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true');
  });

  it('is null for an account with no channel', async () => {
    fetchMock.mockResolvedValue(json({ items: [] }));
    await expect(fetchChannel('tok')).resolves.toBeNull();
  });
});

describe('failureFor', () => {
  it.each([
    [401, 'authError', 'signedOut'],
    [403, 'commentsDisabled', 'commentsDisabled'],
    [403, 'quotaExceeded', 'quotaExceeded'],
    [403, 'ineligibleAccount', 'noChannel'],
    [403, 'youtubeSignupRequired', 'noChannel'],
    [500, 'backendError', 'failed'],
  ])('%s %s → %s', (status, reason, out) => expect(failureFor(new YouTubeApiError(reason, 'x', status))).toBe(out));

  it('a network error → failed', () => expect(failureFor(new TypeError('Failed to fetch'))).toBe('failed'));
});

describe('fetchComments', () => {
  const page = (id: string, next?: string) =>
    json({ items: [{ id, snippet: { topLevelComment: { id, snippet: { textOriginal: `1:00 ${id}` } } } }], nextPageToken: next });

  it('keeps the pages already read when a later page fails (e.g. the quota runs out)', async () => {
    fetchMock
      .mockResolvedValueOnce(page('c1', 'p2'))
      .mockResolvedValueOnce(page('c2', 'p3'))
      .mockResolvedValueOnce(json({ error: { message: 'q', errors: [{ reason: 'quotaExceeded' }] } }, 403));
    await expect(fetchComments('vid12345678', 'key')).resolves.toEqual([
      { id: 'c1', text: '1:00 c1' },
      { id: 'c2', text: '1:00 c2' },
    ]);
  });

  it('throws when the first page fails, so the caller knows nothing came back', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { message: 'q', errors: [{ reason: 'quotaExceeded' }] } }, 403));
    await expect(fetchComments('vid12345678', 'key')).rejects.toMatchObject({ reason: 'quotaExceeded' });
  });
});
