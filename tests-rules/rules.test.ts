import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const VIDEO = 'vid12345678';
const tag = (uid: string, id: string) => createHash('sha256').update(`${uid}/${id}`).digest('hex');
const fields = () => ({ videoId: VIDEO, t: 12.3, text: 'hi', source: 'user', color: '#FFFFFF', mode: 'scroll', createdAt: serverTimestamp() });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What 0.2.4 sends: the danmu and the sender's stamp in one write. */
function send(db: Firestore, uid: string, id: string, over: Record<string, unknown> = {}) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), { last: id, lastSent: serverTimestamp() });
  batch.set(doc(db, 'danmu', id), { ...fields(), owner: tag(uid, id), ...over });
  return batch.commit();
}

// The deployed rules (strict since 2026-12-03: every danmu signed). The transitional cases stay as `strict` checks.
for (const [file, strict] of [['firestore.rules', true]] as const) {
  describe(file, () => {
    let env: RulesTestEnvironment;
    // The test contexts hand out the compat Firestore type; at run time it works with the modular functions.
    const fs = (ctx: { firestore(): unknown }) => ctx.firestore() as unknown as Firestore;
    const as = (uid: string) => fs(env.authenticatedContext(uid));
    const nobody = () => fs(env.unauthenticatedContext());

    beforeAll(async () => {
      env = await initializeTestEnvironment({
        projectId: strict ? 'demo-danmu-strict' : 'demo-danmu',
        firestore: { rules: readFileSync(join(__dirname, '..', file), 'utf8') },
      });
    });
    beforeEach(() => env.clearFirestore());
    afterAll(() => env.cleanup());

    it('lets a signed-in sender send a tagged danmu with their stamp', () => assertSucceeds(send(as('alice'), 'alice', 'd1')));

    it('refuses a danmu without the stamp in the same write', async () => {
      const db = as('alice');
      await assertFails(setDoc(doc(db, 'danmu', 'd1'), { ...fields(), owner: tag('alice', 'd1') }));
    });

    it("refuses someone else's owner tag", () => assertFails(send(as('mallory'), 'mallory', 'd1', { owner: tag('alice', 'd1') })));

    it('refuses two danmaku in one write', async () => {
      const db = as('alice');
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', 'alice'), { last: 'd1', lastSent: serverTimestamp() });
      batch.set(doc(db, 'danmu', 'd1'), { ...fields(), owner: tag('alice', 'd1') });
      batch.set(doc(db, 'danmu', 'd2'), { ...fields(), owner: tag('alice', 'd2') });
      await assertFails(batch.commit());
    });

    it('allows one danmu a second per sender', async () => {
      const db = as('alice');
      await assertSucceeds(send(db, 'alice', 'd1'));
      await assertFails(send(db, 'alice', 'd2'));
      await sleep(1100);
      await assertSucceeds(send(db, 'alice', 'd3'));
    });

    it("refuses writing another sender's stamp, and keeps stamps private", async () => {
      await assertFails(send(as('mallory'), 'alice', 'd1', { owner: tag('mallory', 'd1') }));
      await assertSucceeds(send(as('alice'), 'alice', 'd1'));
      await assertFails(getDoc(doc(as('mallory'), 'users', 'alice')));
      await assertSucceeds(getDoc(doc(as('alice'), 'users', 'alice')));
    });

    it('still checks the danmu itself (length, colour, video id)', async () => {
      await assertFails(send(as('alice'), 'alice', 'd1', { text: 'x'.repeat(101) }));
      await assertFails(send(as('alice'), 'alice', 'd2', { color: 'red' }));
      await assertFails(send(as('alice'), 'alice', 'd3', { videoId: 'short' }));
    });

    it('lets anyone read danmaku', async () => {
      await send(as('alice'), 'alice', 'd1');
      await assertSucceeds(getDoc(doc(nobody(), 'danmu', 'd1')));
    });

    it('lets only the sender link a danmu to its YouTube comment, once', async () => {
      await send(as('alice'), 'alice', 'd1');
      await assertFails(updateDoc(doc(as('mallory'), 'danmu', 'd1'), { ytCommentId: 'Ugx_forged001' }));
      await assertFails(updateDoc(doc(nobody(), 'danmu', 'd1'), { ytCommentId: 'Ugx_forged001' }));
      await assertSucceeds(updateDoc(doc(as('alice'), 'danmu', 'd1'), { ytCommentId: 'Ugx_real0001' }));
      await assertFails(updateDoc(doc(as('alice'), 'danmu', 'd1'), { ytCommentId: 'Ugx_again001' }));
    });

    it('never deletes', async () => {
      await send(as('alice'), 'alice', 'd1');
      const { deleteDoc } = await import('firebase/firestore');
      await assertFails(deleteDoc(doc(as('alice'), 'danmu', 'd1')));
    });

    it(strict ? 'refuses unsigned danmaku from old versions' : 'still takes unsigned danmaku from 0.2.3', async () => {
      const write = setDoc(doc(nobody(), 'danmu', 'old1'), fields());
      await (strict ? assertFails(write) : assertSucceeds(write));
    });

    it(strict ? 'lets nobody link an old untagged danmu' : 'lets anyone link an old untagged danmu, as before', async () => {
      await env.withSecurityRulesDisabled((ctx) => setDoc(doc(fs(ctx), 'danmu', 'old1'), { ...fields(), createdAt: new Date() }));
      const write = updateDoc(doc(nobody(), 'danmu', 'old1'), { ytCommentId: 'Ugx_real0001' });
      await (strict ? assertFails(write) : assertSucceeds(write));
    });

    it('owner tag matches what the extension computes (lower-case hex sha256)', () =>
      expect(tag('alice', 'd1')).toMatch(/^[0-9a-f]{64}$/));
  });
}
