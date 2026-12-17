import { vi } from 'vitest';

export interface MockNextRouter {
  push: ReturnType<typeof vi.fn>;
  replace: ReturnType<typeof vi.fn>;
  prefetch: ReturnType<typeof vi.fn>;
  back: ReturnType<typeof vi.fn>;
  forward: ReturnType<typeof vi.fn>;
  refresh: ReturnType<typeof vi.fn>;
}

export function createMockRouter(overrides: Partial<MockNextRouter> = {}): MockNextRouter {
  return {
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    ...overrides,
  };
}

export function createNextNavigationMocks(options?: {
  pathname?: string;
  searchParams?: Record<string, string> | URLSearchParams;
  router?: Partial<MockNextRouter>;
}) {
  const router = createMockRouter(options?.router);
  const pathname = options?.pathname ?? '/';
  const searchParams =
    options?.searchParams instanceof URLSearchParams
      ? options.searchParams
      : new URLSearchParams(options?.searchParams);

  const redirect = vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });

  const notFound = vi.fn((): never => {
    throw new Error('NEXT_NOT_FOUND');
  });

  return {
    router,
    useRouter: vi.fn(() => router),
    usePathname: vi.fn(() => pathname),
    useSearchParams: vi.fn(() => searchParams),
    redirect,
    notFound,
  };
}
