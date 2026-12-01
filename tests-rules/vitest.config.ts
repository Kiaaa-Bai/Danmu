import { defineConfig } from 'vitest/config';

/** Firestore rules against the local emulator: `pnpm test:rules` (starts and stops the emulator itself). */
export default defineConfig({
  test: { include: ['tests-rules/**/*.test.ts'], environment: 'node', testTimeout: 20_000, fileParallelism: false },
});
