export type SeedDanmu = { t: number; text: string };

/** Longest danmu, in characters: the input's limit, comment danmaku are cut to it, and firestore.rules checks it. */
export const MAX_DANMU_TEXT = 100;

// m:ss or h:mm:ss, not glued to other digits, colons or a decimal point ("16:9", "v1.2:30", "12:345").
const TIMESTAMP = /(?<![\d:.])(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?![\d:])/g;
const EDGE_PUNCTUATION = /^[\s\-–—|:()[\]•·]+|[\s\-–—|:()[\]•·]+$/g;

type Found = { t: number; start: number; end: number };

function findTimestamps(text: string): Found[] {
  const found: Found[] = [];
  for (const m of text.matchAll(TIMESTAMP)) {
    const hours = m[1] === undefined ? 0 : Number(m[1]);
    const minutes = Number(m[2]);
    const seconds = Number(m[3]);
    if (seconds >= 60 || (m[1] !== undefined && minutes >= 60)) continue;
    found.push({ t: hours * 3600 + minutes * 60 + seconds, start: m.index, end: m.index + m[0].length });
  }
  return found;
}

export function parseTimestamps(text: string): number[] {
  return findTimestamps(text).map((f) => f.t);
}

/** 369.4 → "6:09", 3729 → "1:02:09": the form YouTube links in comments. */
export function formatStamp(t: number): string {
  const total = Math.max(0, Math.floor(t));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  const [, d = '0', h = '0', min = '0', s = '0'] = m;
  return Number(d) * 86400 + Number(h) * 3600 + Number(min) * 60 + Number(s);
}

function collapse(text: string): string {
  return text.replace(/[​-‍﻿]/g, '').replace(/\s+/g, ' ').trim();
}

function truncate(text: string): string {
  const chars = Array.from(text);
  return chars.length > MAX_DANMU_TEXT ? chars.slice(0, MAX_DANMU_TEXT - 1).join('') + '…' : text;
}

function removeTimestamps(line: string, found: Found[]): string {
  let out = line;
  for (const f of [...found].reverse()) out = out.slice(0, f.start) + ' ' + out.slice(f.end);
  return collapse(out).replace(EDGE_PUNCTUATION, '');
}

/** The words of a text with every timestamp taken out: "6:09 at 3:00 lol" → "at lol". */
export function withoutTimestamps(text: string): string {
  return removeTimestamps(text, findTimestamps(text));
}

const ONLY_PUNCTUATION = /^[\s\-–—|:()[\]•·]*$/;

/** "3:24 so good" → "so good": the danmu already appears at 3:24. Mid-sentence ones stay ("near the 2:45:00 mark"). */
function remarkText(text: string, stamp: Found): string {
  const atEdge = ONLY_PUNCTUATION.test(text.slice(0, stamp.start)) || ONLY_PUNCTUATION.test(text.slice(stamp.end));
  return atEdge ? removeTimestamps(text, [stamp]) : collapse(text);
}

/**
 * One timestamp: the whole comment becomes one danmu at that time (minus the timestamp at its edge).
 * Several (a chapter list): every line with a timestamp becomes a danmu, timestamp removed.
 */
export function commentToDanmu(text: string, durationSec: number): SeedDanmu[] {
  const all = findTimestamps(text);
  if (all.length === 0) return [];
  const [first] = all;
  if (all.length === 1 && first) {
    const remark = first.t <= durationSec ? remarkText(text, first) : '';
    return remark ? [{ t: first.t, text: truncate(remark) }] : [];
  }
  const out: SeedDanmu[] = [];
  for (const line of text.split(/\r?\n/)) {
    const found = findTimestamps(line);
    const t = found[0]?.t;
    if (t === undefined || t > durationSec) continue;
    const rest = removeTimestamps(line, found);
    if (rest) out.push({ t, text: truncate(rest) });
  }
  return out;
}

export const MAX_SEEDS = 300;

export type Comment = { id: string; text: string };
export type Seed = SeedDanmu & { id: string };

/** Chapter entries from different lists this close together (seconds) count as the same chapter. */
const SAME_CHAPTER = 2;

/**
 * All comment danmu for a video, with stable ids `c_<commentId>_<n>` so the timeline never adds one twice.
 * Single remarks ("at 5:58 he forgot a semicolon") come first; chapter lists repeat each other,
 * so only one chapter per moment is kept.
 */
export function buildSeeds(comments: Comment[], durationSec: number): Seed[] {
  const remarks: Seed[] = [];
  const chapters: Seed[] = [];
  for (const c of comments) {
    const danmu = commentToDanmu(c.text, durationSec).map((d, n) => ({ id: `c_${c.id}_${n}`, ...d }));
    if (danmu.length === 1) remarks.push(...danmu);
    for (const d of danmu.length > 1 ? danmu : []) {
      if (!chapters.some((kept) => Math.abs(kept.t - d.t) <= SAME_CHAPTER)) chapters.push(d);
    }
  }
  return [...remarks, ...chapters].slice(0, MAX_SEEDS);
}
