/** What the content script and the background script say to each other. Types and copy only. */
import { t, type MessageKey } from './i18n';

export type PostFailure = 'commentsDisabled' | 'quotaExceeded' | 'signedOut' | 'noChannel' | 'failed';

export type BgRequest = { type: 'signIn' } | { type: 'signOut' } | { type: 'post'; videoId: string; text: string };

export type SignInResult =
  | { ok: true; channelTitle: string }
  | { ok: false; reason: 'cancelled' | 'noChannel' | 'quotaExceeded' | 'failed' };

/** `off`: the switch is off in storage (turned off in another tab), so nothing was posted. */
export type PostResult = { ok: true; commentId: string } | { ok: false; reason: PostFailure | 'off' };

/** The gear panel's YouTube row: switch, signed-in channel, last problem. */
export type YouTubeState = { on: boolean; channelTitle: string | null; error: string | null };

const FAILURE_KEYS = {
  commentsDisabled: 'failCommentsDisabled',
  quotaExceeded: 'failQuotaExceeded',
  signedOut: 'failSignedOut',
  noChannel: 'failNoChannel',
  failed: 'failFailed',
} as const satisfies Record<PostFailure, MessageKey>;

/** The line under the YouTube switch for a failed post or sign-in, in Chrome's language. */
export function failureText(reason: PostFailure): string {
  return t(FAILURE_KEYS[reason]);
}
