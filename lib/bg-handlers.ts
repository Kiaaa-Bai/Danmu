import type { PostFailure, PostResult, SignInResult } from './messages';
import { failureFor } from './youtube-api';
import { signInToken, validToken, type TokenDeps } from './youtube-auth';

export type BgDeps = {
  tokens: TokenDeps;
  /** The id of the channel the person signed in as (public, so kept across browser restarts). */
  channel: { load(): Promise<string | null>; save(id: string | null): Promise<void> };
  /** The switch as stored. Checked on every post, so a tab that missed "Off" still can't post. */
  postingOn(): Promise<boolean>;
  postComment(token: string, videoId: string, text: string): Promise<string>;
  fetchChannel(token: string): Promise<{ id: string; title: string } | null>;
  revoke(token: string): Promise<void>;
};

/** What the background script does for the content script: sign in, post, sign out. */
export function createHandlers(deps: BgDeps) {
  const forget = async () => {
    await deps.tokens.save(null);
  };

  /** A YouTube call failed: the reason the panel shows. A rejected token is forgotten. */
  async function failure(err: unknown): Promise<PostFailure> {
    const reason = failureFor(err);
    if (reason === 'signedOut') await forget();
    if (reason === 'failed') console.warn('[danmu] YouTube call failed', err);
    return reason;
  }

  async function signIn(): Promise<SignInResult> {
    const t = await signInToken(deps.tokens);
    if (!t) return { ok: false, reason: 'cancelled' };
    let ch: { id: string; title: string } | null;
    try {
      ch = await deps.fetchChannel(t.token);
    } catch (err) {
      return { ok: false, reason: (await failure(err)) === 'quotaExceeded' ? 'quotaExceeded' : 'failed' };
    }
    if (!ch) {
      await forget();
      return { ok: false, reason: 'noChannel' };
    }
    await deps.tokens.save({ ...t, channelId: ch.id });
    await deps.channel.save(ch.id);
    return { ok: true, channelTitle: ch.title };
  }

  async function post(videoId: string, text: string): Promise<PostResult> {
    if (!(await deps.postingOn())) return { ok: false, reason: 'off' };
    const t = await validToken(deps.tokens);
    if (!t) return { ok: false, reason: 'signedOut' };
    const expected = await deps.channel.load();
    if (!expected || t.channelId !== expected) {
      // A silent renewal can come back as whichever Google account the browser prefers. Post only as the
      // channel the person picked; anything else counts as signed out. Until the check passes the token
      // stays unchecked, so a check that failed runs again on the next post.
      let ch: { id: string; title: string } | null;
      try {
        ch = await deps.fetchChannel(t.token);
      } catch (err) {
        return { ok: false, reason: await failure(err) };
      }
      if (!ch || ch.id !== expected) {
        await forget();
        return { ok: false, reason: 'signedOut' };
      }
      await deps.tokens.save({ ...t, channelId: ch.id });
    }
    try {
      return { ok: true, commentId: await deps.postComment(t.token, videoId, text) };
    } catch (err) {
      return { ok: false, reason: await failure(err) };
    }
  }

  async function signOut(): Promise<void> {
    const t = await deps.tokens.load();
    if (t) await deps.revoke(t.token).catch(() => undefined);
    await forget();
    await deps.channel.save(null);
  }

  return { signIn, post, signOut };
}
