// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { findBelowPlayer, isAdShowing } from '@/lib/page';

afterEach(() => document.body.replaceChildren());

function player(classes = ''): HTMLElement {
  const p = document.createElement('div');
  p.className = classes;
  return p;
}
function video(duration: number): HTMLVideoElement {
  const v = document.createElement('video');
  Object.defineProperty(v, 'duration', { value: duration });
  return v;
}

describe('isAdShowing', () => {
  it("trusts YouTube's ad-showing class", () => expect(isAdShowing(player('ad-showing'), video(600), 0)).toBe(true));
  it('is not an ad when the video is as long as the API says', () =>
    expect(isAdShowing(player(), video(600.4), 600)).toBe(false));
  it('spots an ad by its length if the class is ever renamed', () =>
    expect(isAdShowing(player(), video(15), 600)).toBe(true));
  it('judges nothing by length while the real length is unknown (live streams, comments off)', () =>
    expect(isAdShowing(player(), video(15), 0)).toBe(false));
  it('judges nothing by length before the video has loaded', () =>
    expect(isAdShowing(player(), video(Number.NaN), 600)).toBe(false));
});

describe('findBelowPlayer', () => {
  const add = (html: string) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    return host;
  };

  it("takes today's watch page column", () => {
    add('<ytd-watch-flexy><div id="below" class="flexy"></div></ytd-watch-flexy>');
    expect(findBelowPlayer()?.className).toBe('flexy');
  });
  it('falls back to any #below after a redesign', () => {
    add('<ytd-watch-something-new><div id="below" class="new"></div></ytd-watch-something-new>');
    expect(findBelowPlayer()?.className).toBe('new');
  });
  it('is null when the page has no such spot', () => expect(findBelowPlayer()).toBeNull());
});
