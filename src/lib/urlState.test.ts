import { describe, expect, it, vi } from 'vitest';
import {
  dispatchProfileTabSync,
  dispatchUnreadCountSync,
  replaceUrlWithoutNavigation,
  subscribeProfileTabSync,
  subscribeUnreadCountSync,
} from './urlState';

describe('urlState helpers', () => {
  it('updates URL via window.history.replaceState preserving state', () => {
    const spy = vi.spyOn(window.history, 'replaceState');
    replaceUrlWithoutNavigation('/profile?tab=schedule');
    expect(spy).toHaveBeenCalledWith(window.history.state, '', '/profile?tab=schedule');
    expect(window.location.pathname + window.location.search).toBe('/profile?tab=schedule');
    spy.mockRestore();
  });

  it('publishes and unsubscribes unread count and profile tab custom events', () => {
    const unreadListener = vi.fn();
    const unsubUnread = subscribeUnreadCountSync(unreadListener);
    dispatchUnreadCountSync(4);
    expect(unreadListener).toHaveBeenCalledWith(4);
    unsubUnread();
    dispatchUnreadCountSync(0);
    expect(unreadListener).toHaveBeenCalledTimes(1);

    const tabListener = vi.fn();
    const unsubTab = subscribeProfileTabSync(tabListener);
    dispatchProfileTabSync('history');
    expect(tabListener).toHaveBeenCalledWith('history');
    unsubTab();
    dispatchProfileTabSync('profile');
    expect(tabListener).toHaveBeenCalledTimes(1);
  });
});
