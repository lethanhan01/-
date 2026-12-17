import fs from 'node:fs';
import path from 'node:path';
import { render } from '@test-utils';
import { describe, expect, it } from 'vitest';
import AppGroupLoading from './loading';

describe('AppGroupLoading (src/app/(app)/loading.tsx)', () => {
  it('renders loading skeletons cleanly', () => {
    const { container } = render(<AppGroupLoading />);
    expect(container.querySelectorAll('.mantine-Skeleton-root').length).toBeGreaterThanOrEqual(5);
  });

  it('stays a Server Component without dot-notation Mantine compound components', () => {
    const source = fs.readFileSync(path.resolve(import.meta.dirname, 'loading.tsx'), 'utf8');
    expect(source).not.toMatch(/^\s*['"]use client['"]/m);
    expect(source).not.toMatch(/<[A-Z][A-Za-z0-9]*\.[A-Z][A-Za-z0-9]*\b/);
  });
});
