import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepListening, type Listen } from '@/lib/keep-listening';

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A listener the test drives: every start is recorded with its callbacks. */
function fake() {
  const starts: Parameters<Listen>[0][] = [];
  const unsubscribe = vi.fn();
  const listen: Listen = (events) => {
    starts.push(events);
    return unsubscribe;
  };
  return { starts, unsubscribe, listen };
}

describe('keepListening', () => {
  it('listens again after an error, waiting longer each time it fails in a row', () => {
    const { starts, listen } = fake();
    keepListening(listen, [100, 1000]);
    starts[0]!.error(new Error('unavailable'));
    vi.advanceTimersByTime(99);
    expect(starts).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(starts).toHaveLength(2);
    starts[1]!.error(new Error('unavailable'));
    vi.advanceTimersByTime(999);
    expect(starts).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(starts).toHaveLength(3);
  });

  it('starts over with the short wait once a listener works', () => {
    const { starts, listen } = fake();
    keepListening(listen, [100, 1000]);
    starts[0]!.error(new Error('x'));
    vi.advanceTimersByTime(100);
    starts[1]!.ok();
    starts[1]!.error(new Error('x'));
    vi.advanceTimersByTime(100);
    expect(starts).toHaveLength(3);
  });

  it('stops for good: no retry after stop, and the live listener is ended', () => {
    const { starts, unsubscribe, listen } = fake();
    const stop = keepListening(listen, [100]);
    starts[0]!.error(new Error('x'));
    stop();
    vi.advanceTimersByTime(1000);
    expect(starts).toHaveLength(1);
    expect(unsubscribe).toHaveBeenCalled();
  });
});
