import type { TestingLibraryMatchers } from '@testing-library/jest-dom/matchers';

// `@testing-library/jest-dom/vitest` augments `Assertion<T>` with a single type parameter,
// which no longer matches vitest 5 (`Assertion<R, T>`), so the augmentation is silently dropped.
// Augmenting `Matchers` instead applies the matchers to both `expect(...)` and `expect.<asymmetric>`.
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    extends TestingLibraryMatchers<any, R> {}
}
