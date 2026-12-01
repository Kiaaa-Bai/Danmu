import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { userId } from './backend';
import { db } from './firebase';
import { keepListening } from './keep-listening';
import type { Mode } from './settings';

export type Danmu = {
  id: string;
  videoId: string;
  t: number;
  text: string;
  source: 'user' | 'comment';
  color?: string; // #RRGGBB; white when missing
  mode?: Mode; // scrolling when missing
  ytCommentId?: string; // the YouTube comment this danmu was also posted as
};

/**
 * Live listener for one video's danmaku. `initial` is true for the first batch only. Modified docs come
 * through too, because `ytCommentId` is added after the YouTube post; callers ignore ids they already have.
 * After an error it listens again by itself (the new listener's first batch repeats what is known).
 */
export function subscribeDanmu(videoId: string, onAdded: (items: Danmu[], initial: boolean) => void): () => void {
  let initial = true;
  return keepListening(({ ok, error }) =>
    onSnapshot(
      query(collection(db, 'danmu'), where('videoId', '==', videoId)),
      (snap) => {
        ok();
        const added = snap
          .docChanges()
          .filter((c) => c.type !== 'removed')
          .map((c) => {
            const d = c.doc.data();
            return {
              id: c.doc.id,
              videoId: d.videoId,
              t: d.t,
              text: d.text,
              source: d.source,
              color: d.color,
              mode: d.mode,
              ytCommentId: d.ytCommentId,
            } as Danmu;
          });
        onAdded(added, initial);
        initial = false;
      },
      error,
    ),
  );
}

/** A Firestore id made on the client, so a sent danmu can be shown before the write lands. */
export function newDanmuId(): string {
  return doc(collection(db, 'danmu')).id;
}

/**
 * Who sent a danmu, as only the sender can prove it: sha256 of "<anonymous uid>/<danmu id>". Different for
 * every danmu, so the public collection can't be used to follow one person across videos.
 */
export async function ownerTag(uid: string, danmuId: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${uid}/${danmuId}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Writes a danmu as this browser's anonymous user. The same write moves `users/<uid>` (last danmu, time), which
 * is how firestore.rules allows one danmu per write and at most one a second per person.
 */
export async function sendDanmu(d: Omit<Danmu, 'source'>): Promise<void> {
  const fields = {
    videoId: d.videoId,
    t: Math.round(d.t * 10) / 10,
    text: d.text,
    source: 'user',
    color: d.color ?? '#FFFFFF',
    mode: d.mode ?? 'scroll',
    createdAt: serverTimestamp(),
  };
  const uid = await userId().catch((err: unknown) => {
    console.warn('[danmu] anonymous sign-in failed', err);
    return null;
  });
  // Unsigned, the old way: accepted only until firestore.strict.rules is deployed.
  if (!uid) return setDoc(doc(db, 'danmu', d.id), fields);
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), { last: d.id, lastSent: serverTimestamp() });
  batch.set(doc(db, 'danmu', d.id), { ...fields, owner: await ownerTag(uid, d.id) });
  await batch.commit();
}

/** Records which YouTube comment a danmu was posted as, so viewers don't see that comment a second time. */
export async function setCommentLink(danmuId: string, ytCommentId: string): Promise<void> {
  await updateDoc(doc(db, 'danmu', danmuId), { ytCommentId });
}
