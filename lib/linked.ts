import type { Danmu } from './store';
import { withoutTimestamps } from './timestamps';

/**
 * Comment danmaku have ids `c_<YouTube comment id>_<n>` (see buildSeeds). YouTube ids contain `_` and `-`,
 * so the id is everything between the `c_` prefix and the trailing `_<n>`.
 */
export function commentIdOf(danmuId: string): string | null {
  return /^c_(.+)_\d+$/.exec(danmuId)?.[1] ?? null;
}

/** A bullet comment that was also posted to YouTube: its time and words, keyed by the YouTube comment id. */
export type LinkedDanmu = Pick<Danmu, 't' | 'text'>;

/** Seconds apart a comment and the danmu it copies may be: the comment's "6:09" drops the tenths. */
const SAME_MOMENT = 1.5;

/**
 * A comment danmu that is the YouTube copy of a bullet comment someone posted through the extension: the
 * linked id, at the same moment, with the same words. Anyone can write a link onto a danmu, so the id alone
 * isn't trusted; a false link can then only hide a comment whose words already fly as that danmu.
 * The same words from other people's own comments always stay.
 */
export function isLinkedComment(d: Danmu, linked: ReadonlyMap<string, LinkedDanmu>): boolean {
  if (d.source !== 'comment') return false;
  const id = commentIdOf(d.id);
  const from = id === null ? undefined : linked.get(id);
  return (
    from !== undefined &&
    Math.abs(from.t - d.t) <= SAME_MOMENT &&
    withoutTimestamps(from.text) === withoutTimestamps(d.text)
  );
}
