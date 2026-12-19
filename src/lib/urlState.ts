export const UNREAD_COUNT_SYNC_EVENT = 'parttime:unread-count';
export const PROFILE_TAB_SYNC_EVENT = 'parttime:profile-tab';

export function replaceUrlWithoutNavigation(nextUrl: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.history.replaceState(window.history.state, '', nextUrl);
}

export function dispatchUnreadCountSync(unreadTotal: number): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<number>(UNREAD_COUNT_SYNC_EVENT, {
      detail: Math.max(0, Math.trunc(unreadTotal)),
    })
  );
}

export function subscribeUnreadCountSync(listener: (unreadTotal: number) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const handler = (event: Event) => {
    const custom = event as CustomEvent<number>;
    if (typeof custom.detail === 'number' && Number.isFinite(custom.detail)) {
      listener(custom.detail);
    }
  };
  window.addEventListener(UNREAD_COUNT_SYNC_EVENT, handler);
  return () => {
    window.removeEventListener(UNREAD_COUNT_SYNC_EVENT, handler);
  };
}

export function dispatchProfileTabSync(tab: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(new CustomEvent<string>(PROFILE_TAB_SYNC_EVENT, { detail: tab }));
}

export function subscribeProfileTabSync(listener: (tab: string) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const handler = (event: Event) => {
    const custom = event as CustomEvent<string>;
    if (typeof custom.detail === 'string') {
      listener(custom.detail);
    }
  };
  window.addEventListener(PROFILE_TAB_SYNC_EVENT, handler);
  return () => {
    window.removeEventListener(PROFILE_TAB_SYNC_EVENT, handler);
  };
}
