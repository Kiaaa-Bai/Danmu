import { browserLocalPersistence, indexedDBLocalPersistence, initializeAuth, signInAnonymously } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebase';

/**
 * Each browser gets an anonymous Firebase account, without asking the person anything: the Firestore rules
 * use it to limit how fast one person can send and to let only the sender link a danmu to its YouTube copy,
 * and the comments function only answers signed-in extensions. Kept in youtube.com's storage (a content
 * script has no other), so the same account comes back on the next visit.
 */
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });

let signingIn: Promise<string> | null = null;

/** This browser's anonymous user id, signing in the first time. */
export function userId(): Promise<string> {
  signingIn ??= (async () => {
    await auth.authStateReady();
    if (auth.currentUser) return auth.currentUser.uid;
    return (await signInAnonymously(auth)).user.uid;
  })().catch((err: unknown) => {
    signingIn = null; // try again next time
    throw err;
  });
  return signingIn;
}

export type CommentsAnswer = { durationSec: number; comments: { id: string; text: string }[] };

const commentsFunction = httpsCallable<{ videoId: string }, CommentsAnswer>(getFunctions(app, 'us-central1'), 'comments');

/** A video's timestamped YouTube comments and real length, from the `comments` Cloud Function. */
export async function callComments(videoId: string): Promise<CommentsAnswer> {
  await userId();
  return (await commentsFunction({ videoId })).data;
}
