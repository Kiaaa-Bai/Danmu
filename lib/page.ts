/**
 * The parts of YouTube's page the extension relies on. YouTube renames and moves things without notice,
 * so each lookup has a fallback, and they all live here.
 */

/** The video in the address bar, on a watch page. */
export function currentVideoId(): string | null {
  return location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
}

/** Where the bar goes: the column under the player. Tried in order; the last one is any `#below`. */
const BELOW_PLAYER = ['ytd-watch-flexy #below', 'ytd-watch-grid #below', '#below'];

export function findBelowPlayer(): HTMLElement | null {
  for (const selector of BELOW_PLAYER) {
    const found = document.querySelector<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}

/** Seconds an ad's length may differ from the video's before the length alone counts as an ad. */
const LENGTH_SLACK = 3;

/**
 * Whether an ad is playing in the player. YouTube marks the player with `ad-showing`; if that class is ever
 * renamed, an ad still gives itself away by its length: shorter than the video's real length from the API
 * (`realDuration`, 0 when unknown, e.g. live streams).
 */
export function isAdShowing(player: HTMLElement, video: HTMLVideoElement, realDuration: number): boolean {
  if (player.classList.contains('ad-showing')) return true;
  const d = video.duration;
  return realDuration > 0 && Number.isFinite(d) && d > 0 && d < realDuration - LENGTH_SLACK;
}
