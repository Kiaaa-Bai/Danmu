/** Playback jumps bigger than this (or any jump backwards) count as a seek. */
export const SEEK_JUMP = 1.5;

/** After a reset, items this far behind `now` still show, so one sitting exactly at `now` isn't skipped. */
export const RESET_LOOKBACK = 0.25;

/** Items sorted by time, and a cursor that hands out the ones playback has just passed. */
export class Timeline<T extends { id: string; t: number }> {
  private items: T[] = [];
  private ids = new Set<string>();
  private prev = 0;

  get size(): number {
    return this.items.length;
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  /** Adds the items not seen before and returns them. A whole batch is merged in one pass (a video can have thousands). */
  add(items: T[]): T[] {
    const fresh: T[] = [];
    for (const x of items) {
      if (this.ids.has(x.id)) continue;
      this.ids.add(x.id);
      fresh.push(x);
    }
    if (fresh.length === 0) return fresh;
    const incoming = [...fresh].sort((a, b) => a.t - b.t);
    const merged: T[] = [];
    let i = 0;
    for (const x of incoming) {
      // Items already here at the same time stay first, as before.
      while (i < this.items.length && this.items[i]!.t <= x.t) merged.push(this.items[i++]!);
      merged.push(x);
    }
    while (i < this.items.length) merged.push(this.items[i++]!);
    this.items = merged;
    return fresh;
  }

  /** Forgets one item, e.g. an own danmu whose write was rejected. */
  remove(id: string): void {
    if (!this.ids.delete(id)) return;
    this.items.splice(
      this.items.findIndex((x) => x.id === id),
      1,
    );
  }

  /** Forgets every item that matches, e.g. comment danmaku that turned out to be copies. Returns how many. */
  removeWhere(pred: (x: T) => boolean): number {
    const before = this.items.length;
    this.items = this.items.filter((x) => {
      if (!pred(x)) return true;
      this.ids.delete(x.id);
      return false;
    });
    return before - this.items.length;
  }

  reset(now: number): void {
    this.prev = now - RESET_LOOKBACK;
  }

  tick(now: number): T[] {
    if (now < this.prev || now - this.prev > SEEK_JUMP) {
      this.prev = now;
      return [];
    }
    const out = this.items.slice(this.firstAfter(this.prev), this.firstAfter(now));
    this.prev = now;
    return out;
  }

  /** Items with from < t <= to, in time order. */
  between(from: number, to: number): T[] {
    return this.items.slice(this.firstAfter(from), this.firstAfter(to));
  }

  /** Index of the first item with t > time. */
  private firstAfter(time: number): number {
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.items[mid]!.t <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}
