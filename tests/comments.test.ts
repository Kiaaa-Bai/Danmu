import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { commentsPausedUntil, loadCommentDanmu, type CallComments } from '@/lib/comments';

/** What the comments function throws when YouTube's daily quota is gone (a FirebaseError with details). */
const quotaError = (pausedUntil?: number) =>
  Object.assign(new Error('quota'), { code: 'functions/resource-exhausted', details: { reason: 'quota', pausedUntil } });

let n = 0;
const freshId = () => `vid${String(++n).padStart(8, '0')}`; // each test its own video: the tab cache is module-wide

beforeEach(() => fakeBrowser.reset());

describe('loadCommentDanmu', () => {
  it('turns timestamped comments into danmaku and reports the real length', async () => {
    const call: CallComments = async () => ({ durationSec: 600, comments: [{ id: 'Ugx_a00000001', text: '3:21 so good' }] });
    const r = await loadCommentDanmu(freshId(), call);
    expect(r).toMatchObject({ paused: false, durationSec: 600 });
    expect(r.items.map((d) => [d.t, d.text])).toEqual([[201, 'so good']]);
  });

  it("pauses every tab until the server's reset time once the daily quota is used up", async () => {
    const now = Date.parse('2026-12-01T20:00:00Z');
    const until = Date.parse('2026-12-02T08:00:00Z');
    const call = vi.fn<CallComments>().mockRejectedValue(quotaError(until));
    await expect(loadCommentDanmu(freshId(), call, () => now)).resolves.toMatchObject({ paused: true, items: [] });
    expect(await commentsPausedUntil.getValue()).toBe(until);

    call.mockClear();
    await expect(loadCommentDanmu(freshId(), call, () => now + 60_000)).resolves.toMatchObject({ paused: true });
    expect(call).not.toHaveBeenCalled();
  });

  it('waits an hour when the server gives no reset time', async () => {
    const now = Date.parse('2026-12-01T20:00:00Z');
    await loadCommentDanmu(freshId(), async () => Promise.reject(quotaError()), () => now);
    expect(await commentsPausedUntil.getValue()).toBe(now + 3_600_000);
  });

  it('asks again after the reset', async () => {
    await commentsPausedUntil.setValue(Date.parse('2026-12-02T08:00:00Z'));
    const call = vi.fn<CallComments>().mockResolvedValue({ durationSec: 600, comments: [] });
    const r = await loadCommentDanmu(freshId(), call, () => Date.parse('2026-12-02T08:00:01Z'));
    expect(r.paused).toBe(false);
    expect(call).toHaveBeenCalled();
  });

  it('keeps a good result for the tab, and retries a failed one', async () => {
    const id = freshId();
    const call = vi.fn<CallComments>().mockRejectedValueOnce(new Error('internal'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    call.mockResolvedValue({ durationSec: 600, comments: [] });
    await loadCommentDanmu(id, call);
    await loadCommentDanmu(id, call);
    await loadCommentDanmu(id, call);
    expect(call).toHaveBeenCalledTimes(2);
  });
});
