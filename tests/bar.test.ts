// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bar } from '@/lib/bar';
import { DEFAULT_DISPLAY } from '@/lib/settings';

let bar: Bar;
let onYouTube: ReturnType<typeof vi.fn<(on: boolean) => void>>;
let onSignOut: ReturnType<typeof vi.fn<() => void>>;
let seen: string[];
const record = (e: KeyboardEvent) => seen.push(e.key);

function press(target: Element, key: string) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

beforeEach(() => {
  document.body.innerHTML = '<ytd-watch-flexy><div id="below"></div></ytd-watch-flexy>';
  onYouTube = vi.fn<(on: boolean) => void>();
  onSignOut = vi.fn<() => void>();
  bar = new Bar({ onSend: async () => {}, onToggle() {}, onStyle() {}, onDisplay() {}, onYouTube, onSignOut });
  bar.setDisplay(DEFAULT_DISPLAY);
  bar.mount();
  seen = [];
  document.addEventListener('keydown', record);
});

afterEach(() => {
  document.removeEventListener('keydown', record);
  bar.destroy();
});

describe('Bar keyboard', () => {
  it('keeps keys typed in the input away from YouTube', () => {
    press(document.querySelector('.dm-input')!, 'k');
    expect(seen).toEqual([]);
  });

  it('keeps arrow keys on a slider away from YouTube', () => {
    press(document.querySelector('.dm-range')!, 'ArrowRight');
    expect(seen).toEqual([]);
  });

  it('lets YouTube shortcuts through when a button has focus', () => {
    press(document.querySelector('.dm-toggle')!, 'k');
    press(document.querySelector('.dm-send')!, 'f');
    expect(seen).toEqual(['k', 'f']);
  });

  it('stops buttons from taking focus on click', () => {
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    document.querySelector('.dm-toggle')!.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });
});

describe('Bar sending', () => {
  it('puts the text back in the input when sending fails', async () => {
    bar.destroy();
    bar = new Bar({
      onSend: async () => {
        throw new Error('permission-denied');
      },
      onToggle() {},
      onStyle() {},
      onDisplay() {},
      onYouTube() {},
      onSignOut() {},
    });
    bar.setDisplay(DEFAULT_DISPLAY);
    bar.mount();
    const input = document.querySelector<HTMLInputElement>('.dm-input')!;
    input.value = 'hello';
    document.querySelector<HTMLButtonElement>('.dm-send')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(input.value).toBe('hello');
  });
});

describe('Bar count', () => {
  it('shows the number of danmu in the toggle pill, next to the icon', () => {
    bar.setCount(267);
    expect(document.querySelector('.dm-toggle .dm-toggle-count')!.textContent).toBe('267');
    expect(document.querySelector('.dm-count')).toBeNull();
  });
  it('shortens big counts so they fit the bubble', () => {
    bar.setCount(1234);
    expect(document.querySelector('.dm-toggle-count')!.textContent).toBe('1.2k');
  });
});

describe('Bar in fullscreen', () => {
  it('moves into the player when the player goes fullscreen, and back after', () => {
    const player = document.createElement('div');
    document.body.append(player);
    bar.mount(player);
    expect(player.querySelector('.dm-bar.dm-bar-fs')).not.toBeNull();
    bar.mount();
    expect(document.querySelector('#below .dm-bar')).not.toBeNull();
    expect(document.querySelector('.dm-bar-fs')).toBeNull();
  });
  it('keeps clicks inside the bar from reaching the player (no pause, no fullscreen toggle)', () => {
    const player = document.createElement('div');
    document.body.append(player);
    bar.mount(player);
    const seen: string[] = [];
    for (const type of ['click', 'dblclick', 'mousedown']) player.addEventListener(type, () => seen.push(type));
    const input = document.querySelector('.dm-input')!;
    for (const type of ['click', 'dblclick', 'mousedown']) input.dispatchEvent(new MouseEvent(type, { bubbles: true }));
    expect(seen).toEqual([]);
  });
});

describe('Bar settings button', () => {
  it('uses an SVG gear rather than a text glyph', () => {
    const button = document.querySelector('button[title="Bullet comment settings"]')!;
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.textContent).toBe('');
  });
});

describe('Bar for an English-speaking audience', () => {
  it('shows no Chinese characters anywhere in the bar', () => {
    expect(document.querySelector('.dm-bar')!.textContent).not.toMatch(/[\u4e00-\u9fff]/);
  });

  it('uses an icon for the on/off toggle, slashed when off', () => {
    const toggle = document.querySelector('.dm-toggle')!;
    expect(toggle.querySelector('svg')).not.toBeNull();
    expect(toggle.querySelector('.dm-slash')).not.toBeNull();
  });
});

describe('Bar wording', () => {
  it('says "bullet comment", never "danmu", in anything a viewer can read', () => {
    bar.setCount(267);
    const root = document.querySelector('.dm-bar')!;
    const visible = [
      root.textContent,
      ...[...root.querySelectorAll('[title]')].map((e) => e.getAttribute('title')),
      document.querySelector<HTMLInputElement>('.dm-input')!.placeholder,
    ].join(' | ');
    expect(visible).not.toMatch(/danmu/i);
    expect(document.querySelector<HTMLInputElement>('.dm-input')!.placeholder).toBe('Add a bullet comment…');
    expect(document.querySelector('.dm-toggle')!.getAttribute('title')).toBe('267 bullet comments · click to hide');
  });
});

describe('Bar after user testing (2026-10-27)', () => {
  it('says "Off" and masks the bubble while bullet comments are off, and shows the count again when on', () => {
    bar.setCount(267);
    const toggle = document.querySelector<HTMLButtonElement>('.dm-toggle')!;
    const count = toggle.querySelector('.dm-toggle-count')!;
    const bubble = toggle.querySelector('svg > path')!;
    toggle.click();
    expect(count.textContent).toBe('Off');
    expect(bubble.getAttribute('mask')).toBe('url(#dm-off-mask)');
    expect(toggle.title).toBe('Bullet comments are off · click to show');
    bar.setCount(300);
    expect(count.textContent).toBe('Off');
    toggle.click();
    expect(count.textContent).toBe('300');
    expect(bubble.hasAttribute('mask')).toBe(false);
  });

  it('draws Area as pictures of the player, with no 1/4 … Full text', () => {
    const area = [...document.querySelectorAll('.dm-panel-display .dm-seg-icon')];
    expect(area).toHaveLength(4);
    expect(area.every((b) => b.querySelector('svg') && b.textContent === '')).toBe(true);
    expect(area.map((b) => b.getAttribute('title'))).toEqual([
      'Top quarter of the player',
      'Top half of the player',
      'Top three quarters of the player',
      'Whole player',
    ]);
  });

  it('names the modes Normal / Top / Bottom, each with a picture', () => {
    const modes = [...document.querySelectorAll('.dm-panel-style .dm-seg-stacked')];
    expect(modes.map((b) => b.textContent)).toEqual(['Normal', 'Top', 'Bottom']);
    expect(modes.every((b) => b.querySelector('svg'))).toBe(true);
  });
});


describe('Bar YouTube row', () => {
  const sw = () => document.querySelector<HTMLButtonElement>('.dm-yt [role="switch"]')!;

  it('sits in the gear panel', () => expect(document.querySelector('.dm-panel-display .dm-yt')).not.toBeNull());

  it('says what it does next to a switch that starts off', () => {
    expect(sw().textContent).toContain('Also post to YouTube comments');
    expect(sw().getAttribute('aria-checked')).toBe('false');
  });

  it('reports On when switched on', () => {
    sw().click();
    expect(onYouTube).toHaveBeenCalledWith(true);
  });

  it('reports Off when switched off', () => {
    bar.setYouTube({ on: true, channelTitle: 'Kia Bai', error: null });
    expect(sw().getAttribute('aria-checked')).toBe('true');
    sw().click();
    expect(onYouTube).toHaveBeenCalledWith(false);
  });

  it('shows the channel and Sign out when on', () => {
    bar.setYouTube({ on: true, channelTitle: 'Kia Bai', error: null });
    expect(document.querySelector('.dm-yt-status')!.textContent).toContain('Posting as Kia Bai');
    document.querySelector<HTMLButtonElement>('.dm-yt-signout')!.click();
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('shows the error instead of the channel', () => {
    bar.setYouTube({ on: false, channelTitle: null, error: "Couldn't post to YouTube" });
    expect(document.querySelector('.dm-yt-status')!.textContent).toBe("Couldn't post to YouTube");
  });
});

describe('panel note', () => {
  const note = () => document.querySelector('.dm-panel-display .dm-panel-note')!;

  it('is empty (hidden) until there is something to say', () => expect(note().textContent).toBe(''));

  it('says why YouTube comments are missing, and clears again', () => {
    bar.setNote('YouTube comments are paused until tomorrow');
    expect(note().textContent).toBe('YouTube comments are paused until tomorrow');
    bar.setNote(null);
    expect(note().textContent).toBe('');
  });
});
