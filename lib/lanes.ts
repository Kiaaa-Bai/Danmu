import type { Mode } from './settings';

/**
 * What a scrolling lane still holds, in media seconds: when its last danmu is fully in (plus a gap), and when
 * the last of it leaves the left edge. After a forced overlap both are the later of the two danmaku.
 */
export type LaneItem = { enteredAt: number; goneAt: number };

/** The lane state left by a danmu `width` px wide that enters at `start` and crosses in `duration`. */
export function laneItem(start: number, width: number, playerWidth: number, duration: number, gap: number): LaneItem {
  const speed = (playerWidth + width) / duration;
  return { enteredAt: start + (width + gap) / speed, goneAt: start + duration };
}

/** Both danmaku in one lane (a forced overlap): the lane is free only once both would let a new one in. */
export function mergeLane(prev: LaneItem | undefined, next: LaneItem): LaneItem {
  if (!prev) return next;
  return { enteredAt: Math.max(prev.enteredAt, next.enteredAt), goneAt: Math.max(prev.goneAt, next.goneAt) };
}

/**
 * Seconds until a new danmu could enter this lane without touching what is in it: the lane's last danmu
 * has to be fully in, and the new one, which is faster if it is longer, must not catch it before it leaves.
 */
function waitFor(prev: LaneItem | undefined, now: number, playerWidth: number, width: number, duration: number): number {
  if (!prev) return 0;
  const reachesLeftAt = now + (playerWidth * duration) / (playerWidth + width);
  return Math.max(0, prev.enteredAt - now, prev.goneAt - reachesLeftAt);
}

/** First lane where a new danmu fits now, or -1 when none does. */
export function pickLane(
  lanes: (LaneItem | undefined)[],
  now: number,
  playerWidth: number,
  width: number,
  duration: number,
): number {
  return lanes.findIndex((prev) => waitFor(prev, now, playerWidth, width, duration) === 0);
}

/** When every lane is busy and the danmu must show anyway: the lane that frees up soonest, so it overlaps least. */
export function leastBusyLane(
  lanes: (LaneItem | undefined)[],
  now: number,
  playerWidth: number,
  width: number,
  duration: number,
): number {
  let best = 0;
  let bestWait = Infinity;
  for (let i = 0; i < lanes.length; i++) {
    const wait = waitFor(lanes[i], now, playerWidth, width, duration);
    if (wait < bestWait) {
      best = i;
      bestWait = wait;
    }
  }
  return best;
}

/** Fixed (top/bottom) lanes hold one danmu until a media time. First lane free by `now`, or -1. */
export function pickFixedLane(busyUntil: number[], now: number): number {
  return busyUntil.findIndex((until) => until <= now);
}

/** The fixed lane whose danmu goes away first. */
export function soonestFixedLane(busyUntil: number[]): number {
  return busyUntil.indexOf(Math.min(...busyUntil));
}

/** How many lanes of `laneHeight` fit in `area` (0.25 … 1) of the player. At least one. */
export function laneCount(playerHeight: number, area: number, laneHeight: number): number {
  return Math.max(1, Math.floor((playerHeight * area) / laneHeight));
}

/** A top/bottom danmu wider than the player would be cut off at both ends, so it scrolls instead. */
export function fittedMode(mode: Mode, width: number, playerWidth: number): Mode {
  return mode !== 'scroll' && width > playerWidth ? 'scroll' : mode;
}
