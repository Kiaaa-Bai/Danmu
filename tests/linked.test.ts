import { describe, expect, it } from 'vitest';
import { commentIdOf, isLinkedComment } from '@/lib/linked';
import type { Danmu } from '@/lib/store';
import { buildSeeds, formatStamp } from '@/lib/timestamps';

const user = (id: string, text: string): Danmu => ({ id, videoId: 'vid12345678', t: 369, text, source: 'user' });
const fromComment = (commentId: string, text: string, n = 0): Danmu => ({
  id: `c_${commentId}_${n}`,
  videoId: 'vid12345678',
  t: 369,
  text,
  source: 'comment',
});

describe('commentIdOf', () => {
  it('parses comment ids that contain _ and -', () => expect(commentIdOf('c_Ugx_a-B9_kz12_0')).toBe('Ugx_a-B9_kz12'));
  it('returns null for danmu sent through the extension', () => expect(commentIdOf('AbC123xyz0AbC123xyz0')).toBeNull());
});

describe('isLinkedComment', () => {
  const posted = new Map([['Ugx_linked01', { t: 369.4, text: 'stuck here too' }]]);

  it('hides only the comment with the linked id', () => {
    expect(isLinkedComment(fromComment('Ugx_linked01', 'stuck here too'), posted)).toBe(true);
    expect(isLinkedComment(fromComment('Ugx_other002', 'stuck here too'), posted)).toBe(false);
  });

  it('never hides bullet comments, even with the same text at the same second', () => {
    expect(isLinkedComment(user('d1', 'stuck here too'), posted)).toBe(false);
    expect(isLinkedComment(user('d2', 'stuck here too'), posted)).toBe(false);
  });

  it('ignores a link whose words or moment do not match (anyone can write a link onto a danmu)', () => {
    const forged = new Map([['Ugx_linked01', { t: 369, text: '.' }]]);
    expect(isLinkedComment(fromComment('Ugx_linked01', 'stuck here too'), forged)).toBe(false);
    const elsewhere = new Map([['Ugx_linked01', { t: 12, text: 'stuck here too' }]]);
    expect(isLinkedComment(fromComment('Ugx_linked01', 'stuck here too'), elsewhere)).toBe(false);
  });

  it('matches a danmu that itself mentions a time ("6:09 at 3:00 lol" becomes the comment danmu "at lol")', () => {
    const withStamp = new Map([['Ugx_linked01', { t: 369.4, text: 'at 3:00 lol' }]]);
    expect(isLinkedComment(fromComment('Ugx_linked01', 'at lol'), withStamp)).toBe(true);
  });

  it.each(['stuck here too', 'at 3:00 lol', '- wow -', 'two  spaces', '弹幕 来了'])(
    'matches what the comment loader makes of the posted comment for "%s"',
    (text) => {
      const [seed] = buildSeeds([{ id: 'Ugx_linked01', text: `${formatStamp(369.4)} ${text}` }], 600);
      const d: Danmu = { ...seed!, videoId: 'vid12345678', source: 'comment' };
      expect(isLinkedComment(d, new Map([['Ugx_linked01', { t: 369.4, text }]]))).toBe(true);
    },
  );
});
