import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { commentsPausedUntil, loadCommentDanmu, nextPacificMidnight } from '@/lib/comments';

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const quota = () => json({ error: { message: 'quota', errors: [{ reason: 'quotaExceeded' }] } }, 403);
const video = (seconds: number) => json({ items: [{ contentDetails: { duration: `PT${seconds}S` } }] });
const thread = (id: string, text: string) => ({ id, snippet: { topLevelComment: { id, snippet: { textOriginal: text } } } });

/** Answers videos.list and commentThreads.list like the API. */
function api(videos: () => Response, comments: () => Response) {
  fetchMock.mockImplementation(async (url: URL) => (String(url).includes('/videos?') ? videos() : comments()));
}

let n = 0;
const freshId = () => `vid${String(++n).padStart(8, '0')}`; // each test its own video: the tab cache is module-wide

beforeEach(() => {
  fakeBrowser.reset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('nextPacificMidnight', () => {
  it('is the coming midnight in California (PST, UTC-8)', () =>
    expect(nextPacificMidnight(Date.parse('2026-12-01T20:00:00Z'))).toBe(Date.parse('2026-12-02T08:00:00Z')));
  it('follows daylight saving time (PDT, UTC-7)', () =>
    expect(nextPacificMidnight(Date.parse('2026-07-01T20:00:00Z'))).toBe(Date.parse('2026-07-02T07:00:00Z')));
  it('is a whole day ahead right at midnight', () =>
    expect(nextPacificMidnight(Date.parse('2026-12-02T08:00:00Z'))).toBe(Date.parse('2026-12-03T08:00:00Z')));
});

describe('loadCommentDanmu', () => {
  it('turns timestamped comments into danmaku and reports the real length', async () => {
    api(() => video(600), () => json({ items: [thread('Ugx_a00000001', '3:21 so good')] }));
    const r = await loadCommentDanmu(freshId(), 'key');
    expect(r.paused).toBe(false);
    expect(r.durationSec).toBe(600);
    expect(r.items.map((d) => [d.t, d.text])).toEqual([[201, 'so good']]);
  });

  it('pauses every tab until midnight Pacific once the daily quota is used up', async () => {
    const now = Date.parse('2026-12-01T20:00:00Z');
    api(() => video(600), quota);
    await expect(loadCommentDanmu(freshId(), 'key', () => now)).resolves.toMatchObject({ paused: true, items: [] });
    expect(await commentsPausedUntil.getValue()).toBe(Date.parse('2026-12-02T08:00:00Z'));

    fetchMock.mockClear();
    await expect(loadCommentDanmu(freshId(), 'key', () => now + 60_000)).resolves.toMatchObject({ paused: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks YouTube again after the reset', async () => {
    await commentsPausedUntil.setValue(Date.parse('2026-12-02T08:00:00Z'));
    api(() => video(600), () => json({ items: [] }));
    const r = await loadCommentDanmu(freshId(), 'key', () => Date.parse('2026-12-02T08:00:01Z'));
    expect(r.paused).toBe(false);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('keeps a good result for the tab, and retries a failed one', async () => {
    const id = freshId();
    api(() => json({ error: { message: 'down', errors: [{ reason: 'backendError' }] } }, 500), () => json({ items: [] }));
    await loadCommentDanmu(id, 'key');
    api(() => video(600), () => json({ items: [] }));
    await loadCommentDanmu(id, 'key');
    fetchMock.mockClear();
    await loadCommentDanmu(id, 'key');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
