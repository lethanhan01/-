import { act, screen, userEvent } from '@test-utils';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MantineProvider, type MantineColorSchemeManager } from '@mantine/core';
import { cssVariablesResolver, theme } from '@/theme';
import { ColorSchemeToggle } from './ColorSchemeToggle';

const STORAGE_KEY = 'mantine-color-scheme-value';

function createSsrColorSchemeManager(): MantineColorSchemeManager {
  return {
    get: (defaultValue) => defaultValue,
    set: () => {},
    subscribe: () => {},
    unsubscribe: () => {},
    clear: () => {},
  };
}

function mockPrefersColorSchemeDark(matchesDark: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === '(prefers-color-scheme: dark)' ? matchesDark : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe('ColorSchemeToggle', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-mantine-color-scheme');
    mockPrefersColorSchemeDark(false);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-mantine-color-scheme');
    mockPrefersColorSchemeDark(false);
  });

  async function hydrateToggle() {
    const serverHtml = renderToString(
      <MantineProvider
        theme={theme}
        cssVariablesResolver={cssVariablesResolver}
        defaultColorScheme="auto"
        colorSchemeManager={createSsrColorSchemeManager()}
      >
        <ColorSchemeToggle />
      </MantineProvider>
    );

    container = document.createElement('div');
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    const onRecoverableError = vi.fn();

    await act(async () => {
      root = hydrateRoot(
        container!,
        <MantineProvider
          theme={theme}
          cssVariablesResolver={cssVariablesResolver}
          defaultColorScheme="auto"
        >
          <ColorSchemeToggle />
        </MantineProvider>,
        { onRecoverableError }
      );
    });

    return { container, onRecoverableError };
  }

  it('hydrates without mismatch when localStorage stores dark color scheme', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(STORAGE_KEY, 'dark');

    const { container: host, onRecoverableError } = await hydrateToggle();

    expect(onRecoverableError).not.toHaveBeenCalled();

    const button = screen.getByRole('button', { name: 'Đổi chế độ màu sáng tối' });
    const sunIcon = host.querySelector('.tabler-icon-sun');
    const moonIcon = host.querySelector('.tabler-icon-moon');
    expect(sunIcon).toBeInTheDocument();
    expect(moonIcon).toBeInTheDocument();
    expect(sunIcon).toHaveAttribute('aria-hidden', 'true');
    expect(moonIcon).toHaveAttribute('aria-hidden', 'true');

    await user.hover(button);
    expect(await screen.findByText('Chuyển giao diện sáng')).toBeInTheDocument();
  });

  it('hydrates without mismatch and resolves dark tooltip when colorScheme is auto and OS prefers dark', async () => {
    const user = userEvent.setup();
    mockPrefersColorSchemeDark(true);

    const { onRecoverableError } = await hydrateToggle();

    expect(onRecoverableError).not.toHaveBeenCalled();

    const button = screen.getByRole('button', { name: 'Đổi chế độ màu sáng tối' });
    await user.hover(button);
    expect(await screen.findByText('Chuyển giao diện sáng')).toBeInTheDocument();

    await user.click(button);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('light');
    expect(document.documentElement.getAttribute('data-mantine-color-scheme')).toBe('light');
  });

  it('hydrates without mismatch and resolves light tooltip when localStorage is light while OS prefers dark', async () => {
    const user = userEvent.setup();
    mockPrefersColorSchemeDark(true);
    window.localStorage.setItem(STORAGE_KEY, 'light');

    const { onRecoverableError } = await hydrateToggle();

    expect(onRecoverableError).not.toHaveBeenCalled();

    const button = screen.getByRole('button', { name: 'Đổi chế độ màu sáng tối' });
    await user.hover(button);
    expect(await screen.findByText('Chuyển giao diện tối')).toBeInTheDocument();

    await user.click(button);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.getAttribute('data-mantine-color-scheme')).toBe('dark');
  });
});
