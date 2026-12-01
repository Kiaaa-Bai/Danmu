import { describe, expect, it } from 'vitest';
import {
  fittedMode,
  laneCount,
  laneItem,
  leastBusyLane,
  mergeLane,
  pickFixedLane,
  pickLane,
  soonestFixedLane,
} from '@/lib/lanes';

const W = 1000;
const D = 8;
const GAP = 20;
const justStarted = laneItem(0, 100, W, D, GAP);

describe('pickLane', () => {
  it('takes the first empty lane', () => expect(pickLane([undefined, undefined], 0, W, 100, D)).toBe(0));
  it('skips a lane whose last item has not fully entered', () =>
    expect(pickLane([justStarted, undefined], 0.1, W, 100, D)).toBe(1));
  it('returns -1 when every lane is busy', () =>
    expect(pickLane([justStarted, justStarted], 0.1, W, 100, D)).toBe(-1));
  it('reuses a lane once the last item is in and cannot be caught', () =>
    expect(pickLane([justStarted], 2, W, 100, D)).toBe(0));
  it('does not reuse a lane if a longer, faster item would catch up', () =>
    expect(pickLane([justStarted], 2, W, 900, D)).toBe(-1));
});

describe('leastBusyLane', () => {
  it('picks the lane that frees up soonest, not a random one', () => {
    const long = laneItem(0, 900, W, D, GAP); // just started, most of it still off the right edge
    const nearlyIn = laneItem(0, 100, W, D, GAP);
    expect(leastBusyLane([long, nearlyIn, long], 0.5, W, 100, D)).toBe(1);
  });
});

describe('mergeLane', () => {
  it('keeps the later of both danmaku, so a forced overlap does not make the lane forget the long one', () => {
    // Promo bug, 2026-12-01: an own danmu forced on top of a long comment overwrote the lane, and the next
    // danmu was then placed against the short own one only, right through the long one.
    const long = laneItem(0, 900, W, D, GAP);
    const own = laneItem(0.3, 100, W, D, GAP);
    const lane = mergeLane(long, own);
    expect(pickLane([own], 1.5, W, 100, D)).toBe(0); // what the old code effectively checked
    expect(pickLane([lane], 1.5, W, 100, D)).toBe(-1);
    expect(pickLane([lane], 5, W, 100, D)).toBe(0); // once the long one is fully in
  });
  it('takes the new item as is in an empty lane', () => expect(mergeLane(undefined, justStarted)).toBe(justStarted));
});

describe('pickFixedLane', () => {
  it('takes the first lane that is free by now', () => expect(pickFixedLane([5, 2, 0], 3)).toBe(1));
  it('returns -1 when every lane is still showing', () => expect(pickFixedLane([5, 6], 3)).toBe(-1));
});

describe('soonestFixedLane', () => {
  it('takes the lane whose danmu goes away first', () => expect(soonestFixedLane([5, 3, 4])).toBe(1));
});

describe('laneCount', () => {
  it('fits lanes into the chosen share of the player', () => {
    expect(laneCount(700, 0.5, 35)).toBe(10);
    expect(laneCount(700, 1, 35)).toBe(20);
    expect(laneCount(700, 0.25, 35)).toBe(5);
  });
  it('always has at least one lane', () => expect(laneCount(20, 0.25, 35)).toBe(1));
});

describe('fittedMode', () => {
  it('keeps a top or bottom danmu that fits the player', () => {
    expect(fittedMode('top', 400, 1000)).toBe('top');
    expect(fittedMode('bottom', 1000, 1000)).toBe('bottom');
  });
  it('scrolls a top or bottom danmu wider than the player, so none of it is cut off', () => {
    expect(fittedMode('top', 1200, 1000)).toBe('scroll');
    expect(fittedMode('bottom', 1001, 1000)).toBe('scroll');
  });
  it('leaves scrolling danmu alone', () => expect(fittedMode('scroll', 5000, 1000)).toBe('scroll'));
});
