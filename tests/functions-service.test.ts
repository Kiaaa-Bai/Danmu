import { describe, expect, it, vi } from 'vitest';
import { CACHE_MS, createCommentsService, Refusal, USER_LIMIT } from '@/functions/src/service';
import { nextPacificMidnight, onlyTimestamped, YouTubeApiError } from '@/functions/src/youtube';

const VIDEO = 'vid12345678';

function service(now = { t: Date.parse('2026-12-01T20:00:00Z') }) {
  const deps = {
    duration: vi.fn(async () => 600),
    comments: vi.fn(async () => [
      { id: 'a', text: '3:21 so good' },
      { id: 'b', text: 'no time here' },
    ]),
    now: () => now.t,
  };
  return { answer: createCommentsService(deps), deps, now };
}

const refusal = (reason: Refusal['reason']) => expect.objectContaining({ reason });

describe('comments function', () => {
  it('only answers signed-in extensions, for a real video id', async () => {
    const { answer } = service();
    await expect(answer(undefined, VIDEO)).rejects.toEqual(refusal('signedOut'));
    await expect(answer('u1', 'not a video')).rejects.toEqual(refusal('badVideo'));
    await expect(answer('u1', 42)).rejects.toEqual(refusal('badVideo'));
  });

  it('sends on only comments with a timestamp', async () => {
    const { answer } = service();
    await expect(answer('u1', VIDEO)).resolves.toEqual({ durationSec: 600, comments: [{ id: 'a', text: '3:21 so good' }] });
  });

  it('asks YouTube once an hour per video, whoever is watching', async () => {
    const { answer, deps, now } = service();
    await answer('u1', VIDEO);
    await answer('u2', VIDEO);
    expect(deps.comments).toHaveBeenCalledTimes(1);
    now.t += CACHE_MS;
    await answer('u3', VIDEO);
    expect(deps.comments).toHaveBeenCalledTimes(2);
  });

  it('stops asking YouTube until midnight Pacific once the quota is gone', async () => {
    const { answer, deps, now } = service();
    deps.comments.mockRejectedValue(new YouTubeApiError('quotaExceeded', 'quota', 403));
    const reset = Date.parse('2026-12-02T08:00:00Z');
    await expect(answer('u1', VIDEO)).rejects.toEqual(expect.objectContaining({ reason: 'quota', pausedUntil: reset }));
    deps.comments.mockClear();
    now.t += 60_000;
    await expect(answer('u1', 'otherVideo1')).rejects.toEqual(refusal('quota'));
    expect(deps.comments).not.toHaveBeenCalled();
  });

  it('limits how many videos one viewer can ask about in ten minutes', async () => {
    const { answer } = service();
    for (let i = 0; i < USER_LIMIT; i++) await answer('u1', VIDEO);
    await expect(answer('u1', VIDEO)).rejects.toEqual(refusal('tooMany'));
    await expect(answer('u2', VIDEO)).resolves.toBeTruthy();
  });
});

describe('onlyTimestamped', () => {
  it('cuts very long comments', () =>
    expect(onlyTimestamped([{ id: 'a', text: `1:00 ${'x'.repeat(9000)}` }])[0]!.text).toHaveLength(5000));
});

describe('nextPacificMidnight', () => {
  it('is the coming midnight in California (PST, UTC-8)', () =>
    expect(nextPacificMidnight(Date.parse('2026-12-01T20:00:00Z'))).toBe(Date.parse('2026-12-02T08:00:00Z')));
  it('follows daylight saving time (PDT, UTC-7)', () =>
    expect(nextPacificMidnight(Date.parse('2026-07-01T20:00:00Z'))).toBe(Date.parse('2026-07-02T07:00:00Z')));
  it('is a whole day ahead right at midnight', () =>
    expect(nextPacificMidnight(Date.parse('2026-12-02T08:00:00Z'))).toBe(Date.parse('2026-12-03T08:00:00Z')));
});
