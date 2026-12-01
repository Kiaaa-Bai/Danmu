/**
 * The parts of YouTube's page the extension relies on. YouTube renames and moves things without notice,
 * so each lookup has a fallback, and they all live here.
 */

/** YouTube's player element: the box the video, its controls and our overlay live in. */
export function findPlayer(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#movie_player');
}

/** The element the video sits in, so the danmaku layer can go right above it (under the controls). */
export function videoContainerOf(player: HTMLElement): Element | null {
  return player.querySelector('.html5-video-container');
}

/** Height of the player's control bar, or a typical 60 px if YouTube renamed it. */
export function controlsHeight(player: HTMLElement): number {
  return player.querySelector<HTMLElement>('.ytp-chrome-bottom')?.offsetHeight ?? 60;
}

/**
 * Inside the player (fullscreen), clicks must not reach it: a click pauses, a double-click leaves fullscreen.
 * Used by the bar and the update notice.
 */
export function keepClicksFromPlayer(el: HTMLElement): void {
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup'] as const) {
    el.addEventListener(type, (e) => e.stopPropagation());
  }
}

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
